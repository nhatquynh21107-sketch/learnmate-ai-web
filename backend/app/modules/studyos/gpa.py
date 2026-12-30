from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.models import CourseGrade
from app.core.responses import AppError


def convert_ftu2_score(score_10: float) -> tuple[str, float, bool]:
    """FTU2 official grading scale (no B+, C+). Returns (letter, gpa4, passed)."""
    if score_10 >= 8.5:
        return "A", 4.0, True
    if score_10 >= 7.0:
        return "B", 3.0, True
    if score_10 >= 5.5:
        return "C", 2.0, True
    if score_10 >= 4.0:
        return "D", 1.0, True
    return "F", 0.0, False


def ftu2_academic_rank(gpa_4: float) -> str:
    if gpa_4 >= 3.60:
        return "Xuất sắc"
    if gpa_4 >= 3.20:
        return "Giỏi"
    if gpa_4 >= 2.50:
        return "Khá"
    if gpa_4 >= 2.00:
        return "Trung bình"
    if gpa_4 >= 1.00:
        return "Yếu"
    return "Kém"


def validate_weights(w_cc: float, w_gk: float, w_ck: float) -> None:
    total = round(w_cc + w_gk + w_ck, 4)
    if abs(total - 1.0) > 0.001:
        raise AppError(
            "ERR_INVALID_WEIGHTS",
            f"Tổng tỷ trọng điểm thành phần hiện là {total:.2f} (bắt buộc phải bằng đúng 1.0).",
            status_code=422,
        )


def evaluate_grade(rec: CourseGrade) -> dict[str, Any]:
    if rec.special_grade or not rec.counts_toward_gpa:
        return {
            "status": "special",
            "score_10": None,
            "letter": rec.special_grade or "KTG",
            "gpa_4": None,
            "passed": rec.special_grade == "P",
            "flags": [],
        }

    if rec.score_attendance is None or rec.score_midterm is None or rec.score_final is None:
        return {
            "status": "in_progress",
            "score_10": None,
            "letter": None,
            "gpa_4": None,
            "passed": False,
            "flags": [],
        }

    score_10 = round(
        rec.score_attendance * rec.w_attendance
        + rec.score_midterm * rec.w_midterm
        + rec.score_final * rec.w_final,
        1,
    )
    letter, gpa_4, passed = convert_ftu2_score(score_10)
    flags: list[str] = []
    if 8.0 <= score_10 <= 8.4:
        flags.append("NEAR_GRADE_A_RISK")

    return {
        "status": "passed" if passed else "failed",
        "score_10": score_10,
        "letter": letter,
        "gpa_4": gpa_4,
        "passed": passed,
        "flags": flags,
    }


def serialize_grade(rec: CourseGrade, is_superseded: bool = False) -> dict[str, Any]:
    ev = evaluate_grade(rec)
    return {
        "id": rec.id,
        "semester": rec.semester,
        "course_code": rec.course_code,
        "course_name": rec.course_name,
        "credits": rec.credits,
        "counts_toward_gpa": rec.counts_toward_gpa,
        "w_attendance": rec.w_attendance,
        "w_midterm": rec.w_midterm,
        "w_final": rec.w_final,
        "score_attendance": rec.score_attendance,
        "score_midterm": rec.score_midterm,
        "score_final": rec.score_final,
        "special_grade": rec.special_grade,
        "is_superseded": is_superseded,
        **ev,
    }


def compute_gpa_dashboard(
    db: Session,
    user_id: str,
    target_score_10: float = 8.5,
) -> dict[str, Any]:
    rows = db.scalars(
        select(CourseGrade)
        .where(CourseGrade.user_id == user_id)
        .order_by(CourseGrade.semester.asc(), CourseGrade.created_at.asc())
    ).all()

    # Keep highest score_10 per course_code for cumulative GPA (retakes keep history!)
    best_by_code: dict[str, tuple[CourseGrade, dict[str, Any]]] = {}
    eval_map: dict[str, dict[str, Any]] = {}
    for rec in rows:
        ev = evaluate_grade(rec)
        eval_map[rec.id] = ev
        if rec.counts_toward_gpa and not rec.special_grade and ev["score_10"] is not None:
            prev = best_by_code.get(rec.course_code)
            if not prev or ev["score_10"] > prev[1]["score_10"]:
                best_by_code[rec.course_code] = (rec, ev)

    counted = list(best_by_code.values())
    gpa_registered_credits = sum(r.credits for r, _ in counted)
    earned_credits = sum(r.credits for r, ev in counted if ev["gpa_4"] is not None and ev["gpa_4"] >= 1.0)
    # Also include passed non-GPA courses (e.g. P) in earned credits? FTU2 keeps GPA credits separate; earned_credits = passed GPA credits
    cumulative_gpa_4 = (
        round(sum(ev["gpa_4"] * r.credits for r, ev in counted) / gpa_registered_credits, 2)
        if gpa_registered_credits
        else 0.0
    )
    cumulative_gpa_10 = (
        round(sum(ev["score_10"] * r.credits for r, ev in counted) / gpa_registered_credits, 2)
        if gpa_registered_credits
        else 0.0
    )

    # Letter grade distribution
    letter_dist = {"A": 0, "B": 0, "C": 0, "D": 0, "F": 0}
    for _r, ev in counted:
        if ev["letter"] in letter_dist:
            letter_dist[ev["letter"]] += 1

    # Semester trend (semester GPA vs running cumulative GPA)
    sem_groups: dict[str, list[tuple[CourseGrade, dict[str, Any]]]] = defaultdict(list)
    for rec in rows:
        ev = eval_map[rec.id]
        if rec.counts_toward_gpa and not rec.special_grade and ev["score_10"] is not None:
            sem_groups[rec.semester].append((rec, ev))

    semester_trend: list[dict[str, Any]] = []
    running_best: dict[str, tuple[CourseGrade, dict[str, Any]]] = {}
    for sem in sorted(sem_groups.keys()):
        items = sem_groups[sem]
        sem_credits = sum(r.credits for r, _ in items)
        sem_gpa4 = round(sum(ev["gpa_4"] * r.credits for r, ev in items) / sem_credits, 2) if sem_credits else 0.0
        for r, ev in items:
            prev = running_best.get(r.course_code)
            if not prev or ev["score_10"] > prev[1]["score_10"]:
                running_best[r.course_code] = (r, ev)
        run_credits = sum(r.credits for r, _ in running_best.values())
        run_gpa4 = (
            round(sum(ev["gpa_4"] * r.credits for r, ev in running_best.values()) / run_credits, 2)
            if run_credits
            else 0.0
        )
        semester_trend.append({"semester": sem, "semester_gpa_4": sem_gpa4, "cumulative_gpa_4": run_gpa4})

    # What-If simulator for in-progress courses
    in_progress_rows = [r for r in rows if eval_map[r.id]["status"] == "in_progress"]
    what_if_items: list[dict[str, Any]] = []
    for rec in sorted(in_progress_rows, key=lambda x: x.credits, reverse=True):
        cc = rec.score_attendance or 0.0
        gk = rec.score_midterm or 0.0
        req_final = round((target_score_10 - (cc * rec.w_attendance + gk * rec.w_midterm)) / max(rec.w_final, 0.01), 2)
        impossible = req_final > 10.0
        fallback_b = round((7.0 - (cc * rec.w_attendance + gk * rec.w_midterm)) / max(rec.w_final, 0.01), 2)
        if impossible:
            advice = (
                f"Không thể chạm {target_score_10:.1f} dù cuối kỳ đạt 10.0. "
                f"Gợi ý chuyển mục tiêu sang mức B (7.0) → cần cuối kỳ tối thiểu {max(0.0, fallback_b):.2f}."
            )
            priority = "fallback"
        elif req_final >= 8.5:
            advice = f"Cần tối thiểu {req_final:.2f} điểm cuối kỳ ({rec.credits} tín chỉ) — ưu tiên ôn tập trọng tâm ngay!"
            priority = "high"
        else:
            advice = f"Chỉ cần từ {max(0.0, req_final):.2f} điểm cuối kỳ để giữ vững mục tiêu {target_score_10:.1f}."
            priority = "normal"

        what_if_items.append(
            {
                "id": rec.id,
                "course_code": rec.course_code,
                "course_name": rec.course_name,
                "credits": rec.credits,
                "score_attendance": rec.score_attendance,
                "score_midterm": rec.score_midterm,
                "target_score_10": target_score_10,
                "required_final": req_final,
                "impossible_for_target": impossible,
                "priority": priority,
                "advice": advice,
            }
        )

    serialized_grades = [
        serialize_grade(
            rec,
            is_superseded=(
                rec.course_code in best_by_code
                and best_by_code[rec.course_code][0].id != rec.id
                and eval_map[rec.id]["score_10"] is not None
            ),
        )
        for rec in reversed(rows)
    ]

    near_a_risk_count = sum(1 for g in serialized_grades if "NEAR_GRADE_A_RISK" in g["flags"] and not g["is_superseded"])

    return {
        "kpis": {
            "cumulative_gpa_4": cumulative_gpa_4,
            "academic_rank": ftu2_academic_rank(cumulative_gpa_4),
            "cumulative_gpa_10": cumulative_gpa_10,
            "target_gpa_10": 9.0,
            "earned_credits": earned_credits,
            "gpa_registered_credits": gpa_registered_credits,
            "in_progress_count": len(in_progress_rows),
            "near_a_risk_count": near_a_risk_count,
        },
        "letter_distribution": letter_dist,
        "semester_trend": semester_trend,
        "what_if": what_if_items,
        "grades": serialized_grades,
    }


def seed_sample_ftu2_grades(db: Session, user_id: str) -> int:
    existing = db.scalar(select(func.count(CourseGrade.id)).where(CourseGrade.user_id == user_id)) or 0
    if existing > 0:
        return 0
    samples = [
        ("2025-2026_HK1", "ECO101", "Kinh tế học Vi mô", 3, True, 0.1, 0.3, 0.6, 9.0, 8.5, 8.8, None),
        ("2025-2026_HK1", "LAW101", "Pháp luật Đại cương", 3, True, 0.1, 0.3, 0.6, 9.0, 7.5, 8.4, None),
        ("2025-2026_HK1", "PE101", "Giáo dục Thể chất 1", 2, False, 0.1, 0.3, 0.6, None, None, None, "P"),
        ("2025-2026_HK2", "ECO102", "Kinh tế học Vĩ mô", 3, True, 0.1, 0.3, 0.6, 9.5, 8.8, 9.0, None),
        ("2025-2026_HK2", "LAW101", "Pháp luật Đại cương (Cải thiện)", 3, True, 0.1, 0.3, 0.6, 9.5, 8.8, 9.0, None),
        ("2026-2027_HK1", "MKT101", "Nguyên lý Marketing", 3, True, 0.1, 0.3, 0.6, 9.0, 8.2, None, None),
        ("2026-2027_HK1", "FIN202", "Tài chính Doanh nghiệp", 4, True, 0.1, 0.3, 0.6, 8.5, 7.0, None, None),
    ]
    for sem, code, name, cr, cnt, w1, w2, w3, cc, gk, ck, sp in samples:
        db.add(
            CourseGrade(
                user_id=user_id,
                semester=sem,
                course_code=code,
                course_name=name,
                credits=cr,
                counts_toward_gpa=cnt,
                w_attendance=w1,
                w_midterm=w2,
                w_final=w3,
                score_attendance=cc,
                score_midterm=gk,
                score_final=ck,
                special_grade=sp,
            )
        )
    db.commit()
    return len(samples)
