from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEST_DB = ROOT / "tests" / "test_studyos.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["GEMINI_API_KEY"] = ""
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def test_studyos_full_upgrade_flow():
    with TestClient(app) as client:
        # 1. Register user + create subject
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "email": "studyos@hcmut.edu.vn",
                "password": "Password123!",
                "full_name": "Sinh viên StudyOS",
            },
        )
        assert reg.status_code in (200, 201), reg.text
        token = reg.json()["data"]["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        subj = client.post(
            "/api/v1/subjects",
            headers=headers,
            json={"name": "Cấu trúc Dữ liệu & Giải thuật", "code": "CO2003", "target_score": 9.0},
        )
        assert subj.status_code in (200, 201), subj.text
        subject_id = subj.json()["data"]["id"]

        # 2. Build Knowledge Graph
        graph = client.post(
            f"/api/v1/studyos/subjects/{subject_id}/graph/build",
            headers=headers,
            json={"rebuild": False},
        )
        assert graph.status_code == 200, graph.text
        nodes = graph.json()["data"]["nodes"]
        assert len(nodes) >= 4
        concept_id = nodes[0]["id"]

        # 3. Generate 3-in-1 Cached Lesson + Grade 4Q Quiz -> updates Mastery EMA & Auto-Journal
        lesson = client.get(f"/api/v1/studyos/concepts/{concept_id}/lesson", headers=headers)
        assert lesson.status_code == 200, lesson.text
        ldata = lesson.json()["data"]
        assert len(ldata["quiz_questions"]) == 4
        assert "flowchart" in ldata["mermaid_diagram"]

        answers = {q["id"]: q["correct_option"] for q in ldata["quiz_questions"]}
        graded = client.post(
            f"/api/v1/studyos/concepts/{concept_id}/lesson/quiz",
            headers=headers,
            json={"answers": answers},
        )
        assert graded.status_code == 200
        assert graded.json()["data"]["score_pct"] == 100.0
        assert graded.json()["data"]["new_mastery_pct"] > 50.0

        # 4. Exam DNA Analyzer
        dna = client.post(
            f"/api/v1/studyos/subjects/{subject_id}/exam-dna/analyze",
            headers=headers,
            json={"source_name": "Đề cuối kỳ 2025", "exam_text": "Cây AVL, Đồ thị BFS/DFS, Quy hoạch động"},
        )
        assert dna.status_code == 200
        assert len(dna.json()["data"]["topic_weights"]) >= 3

        # 5. Flashcards FSRS-6 Generate & Review
        gen_fc = client.post(
            f"/api/v1/studyos/subjects/{subject_id}/flashcards/generate",
            headers=headers,
            json={"count": 4},
        )
        assert gen_fc.status_code == 200
        card_id = gen_fc.json()["data"]["cards"][0]["id"]

        rev = client.post(
            f"/api/v1/studyos/flashcards/{card_id}/review",
            headers=headers,
            json={"rating": 3},
        )
        assert rev.status_code == 200
        assert rev.json()["data"]["reps"] == 1
        assert rev.json()["data"]["stability"] > 1.0

        # 6. Auto-Journal recorded lesson + exam_dna + flashcard automatically
        journals = client.get(f"/api/v1/studyos/subjects/{subject_id}/journals", headers=headers)
        assert journals.status_code == 200
        types = {j["entry_type"] for j in journals.json()["data"]}
        assert "lesson_done" in types
        assert "exam_dna" in types
        assert "flashcard_session" in types

        # 7. Agent Orb Dual-Channel SSE + HITL Proposal Apply
        orb = client.post(
            "/api/v1/studyos/agent-orb/chat",
            headers=headers,
            json={"subject_id": subject_id, "message": "Hãy tạo flashcard FSRS-6 cho các phần tôi còn yếu"},
        )
        assert orb.status_code == 200
        assert "event: step" in orb.text
        assert "event: proposal" in orb.text
        assert "event: done" in orb.text

        applied = client.post(
            "/api/v1/studyos/proposals/apply",
            headers=headers,
            json={"action": "generate_flashcards", "payload": {"subject_id": subject_id, "count": 2}},
        )
        assert applied.status_code == 200
        assert applied.json()["data"]["count"] == 2

        # 8. Duplicate subject check & Delete subject
        dup = client.post(
            "/api/v1/subjects",
            headers=headers,
            json={"name": "Cấu trúc Dữ liệu & Giải thuật"},
        )
        assert dup.status_code == 409

        tmp_subj = client.post("/api/v1/subjects", headers=headers, json={"name": "Môn Tạm Để Xóa"})
        assert tmp_subj.status_code in (200, 201)
        del_resp = client.delete(f"/api/v1/subjects/{tmp_subj.json()['data']['id']}", headers=headers)
        assert del_resp.status_code == 200

        # 9. FTU2 GPA rules (weight sum=1.0, retake max, P exclusion, NEAR_GRADE_A_RISK, What-If)
        bad_w = client.post(
            "/api/v1/studyos/gpa/grades",
            headers=headers,
            json={
                "semester": "2026-2027_HK1",
                "course_code": "BAD101",
                "course_name": "Sai tỷ trọng",
                "credits": 3,
                "w_attendance": 0.2,
                "w_midterm": 0.3,
                "w_final": 0.6,
            },
        )
        assert bad_w.status_code == 422

        seed_g = client.post("/api/v1/studyos/gpa/seed", headers=headers)
        assert seed_g.status_code == 200
        assert seed_g.json()["data"]["created_count"] >= 5

        gpa_sum = client.get("/api/v1/studyos/gpa/summary?target_score=8.5", headers=headers)
        assert gpa_sum.status_code == 200
        gdata = gpa_sum.json()["data"]
        assert gdata["kpis"]["cumulative_gpa_4"] == 4.0  # LAW101 retake 9.0 supersedes 8.2!
        assert gdata["kpis"]["in_progress_count"] == 2
        assert len(gdata["what_if"]) == 2

        # 10. Edit GPA grade inline via PUT
        first_grade = gdata["grades"][0]
        upd_g = client.put(
            f"/api/v1/studyos/gpa/grades/{first_grade['id']}",
            headers=headers,
            json={
                "semester": first_grade["semester"],
                "course_code": first_grade["course_code"],
                "course_name": first_grade["course_name"] + " (Updated)",
                "credits": first_grade["credits"],
                "counts_toward_gpa": first_grade["counts_toward_gpa"],
                "w_attendance": first_grade["w_attendance"],
                "w_midterm": first_grade["w_midterm"],
                "w_final": first_grade["w_final"],
                "score_attendance": 9.5,
                "score_midterm": 9.0,
                "score_final": 9.2,
                "special_grade": None,
            },
        )
        assert upd_g.status_code == 200
        assert "(Updated)" in upd_g.json()["data"]["course_name"]

        # 11. Manual Google-Calendar-style Study Task CRUD
        t_create = client.post(
            f"/api/v1/studyos/subjects/{subject_id}/planner/tasks",
            headers=headers,
            json={
                "title": "Tự ôn Chương 5",
                "task_type": "self_study",
                "scheduled_start": "2026-12-30T19:00:00Z",
                "duration_minutes": 90,
            },
        )
        assert t_create.status_code in (200, 201)
        task_id = t_create.json()["data"]["id"]

        t_upd = client.put(
            f"/api/v1/studyos/planner/tasks/{task_id}",
            headers=headers,
            json={"title": "Tự ôn Chương 5 + Làm 10 câu", "duration_minutes": 120},
        )
        assert t_upd.status_code == 200
        assert t_upd.json()["data"]["duration_minutes"] == 120

        t_del = client.delete(f"/api/v1/studyos/planner/tasks/{task_id}", headers=headers)
        assert t_del.status_code == 200

        # 12. Studio History & GitHub Activity Heatmap
        studio = client.get(f"/api/v1/studyos/subjects/{subject_id}/studio-history", headers=headers)
        assert studio.status_code == 200
        assert studio.json()["data"]["flashcards"]["total"] >= 4

        hm = client.get("/api/v1/studyos/analytics/heatmap?weeks=16", headers=headers)
        assert hm.status_code == 200
        assert len(hm.json()["data"]["days"]) == 112
        assert hm.json()["data"]["total_actions"] > 0
