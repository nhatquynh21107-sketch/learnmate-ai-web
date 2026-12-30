from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import CourseGrade, Flashcard, LearningJournal, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.studyos.gpa import (
    compute_gpa_dashboard,
    seed_sample_ftu2_grades,
    serialize_grade,
    validate_weights,
)
from app.modules.studyos.service import (
    _require_subject,
    _serialize_flashcard,
    analyze_exam_dna,
    apply_hitl_proposal,
    build_knowledge_graph,
    generate_flashcards_for_subject,
    get_or_generate_lesson,
    list_exam_dna,
    list_flashcards,
    record_journal,
    review_flashcard,
    serialize_graph,
    stream_agent_orb,
    submit_lesson_quiz,
)

router = APIRouter(prefix="/studyos", tags=["studyos"])


class GraphBuildRequest(BaseModel):
    rebuild: bool = False


class QuizSubmitRequest(BaseModel):
    answers: dict[str, str]


class ExamDnaRequest(BaseModel):
    source_name: str = Field(default="Đề thi & Tài liệu môn học", max_length=255)
    exam_text: str = Field(default="", max_length=20000)


class FlashcardCreateRequest(BaseModel):
    front: str = Field(min_length=2, max_length=1000)
    back: str = Field(min_length=2, max_length=2000)
    concept_id: str | None = None


class FlashcardGenerateRequest(BaseModel):
    count: int = Field(default=5, ge=1, le=12)


class FlashcardReviewRequest(BaseModel):
    rating: int = Field(ge=1, le=4)


class JournalCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    summary: str = Field(min_length=2, max_length=2000)


class AgentOrbRequest(BaseModel):
    subject_id: str
    message: str = Field(min_length=1, max_length=4000)
    model_name: str | None = None


class ProposalApplyRequest(BaseModel):
    action: str
    payload: dict


# ---------- KNOWLEDGE GRAPH & 3-IN-1 LESSONS ----------


@router.get("/subjects/{subject_id}/graph")
def get_graph(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    data = serialize_graph(db, current_user.id, subject_id)
    return ok(data, request.state.request_id)


@router.post("/subjects/{subject_id}/graph/build")
def trigger_build_graph(
    subject_id: str,
    payload: GraphBuildRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = build_knowledge_graph(db, current_user.id, subject_id, rebuild=payload.rebuild)
    return ok(data, request.state.request_id)


@router.get("/concepts/{concept_id}/lesson")
def get_concept_lesson(
    concept_id: str,
    request: Request,
    force: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = get_or_generate_lesson(db, current_user.id, concept_id, force=force)
    return ok(data, request.state.request_id)


@router.post("/concepts/{concept_id}/lesson/quiz")
def grade_concept_quiz(
    concept_id: str,
    payload: QuizSubmitRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = submit_lesson_quiz(db, current_user.id, concept_id, payload.answers)
    return ok(data, request.state.request_id)


# ---------- EXAM DNA ----------


@router.get("/subjects/{subject_id}/exam-dna")
def get_exam_dna_list(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(list_exam_dna(db, current_user.id, subject_id), request.state.request_id)


@router.post("/subjects/{subject_id}/exam-dna/analyze")
def run_exam_dna(
    subject_id: str,
    payload: ExamDnaRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = analyze_exam_dna(db, current_user.id, subject_id, payload.source_name, payload.exam_text)
    return ok(data, request.state.request_id)


# ---------- FLASHCARDS FSRS-6 ----------


@router.get("/subjects/{subject_id}/flashcards")
def get_subject_flashcards(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(list_flashcards(db, current_user.id, subject_id), request.state.request_id)


@router.post("/subjects/{subject_id}/flashcards")
def create_flashcard(
    subject_id: str,
    payload: FlashcardCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    card = Flashcard(
        user_id=current_user.id,
        subject_id=subject_id,
        concept_id=payload.concept_id,
        front=payload.front.strip(),
        back=payload.back.strip(),
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return ok(_serialize_flashcard(card), request.state.request_id)


@router.post("/subjects/{subject_id}/flashcards/generate")
def generate_subject_flashcards(
    subject_id: str,
    payload: FlashcardGenerateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cards = generate_flashcards_for_subject(db, current_user.id, subject_id, count=payload.count)
    return ok({"cards": cards, "created_count": len(cards)}, request.state.request_id)


@router.post("/flashcards/{card_id}/review")
def submit_flashcard_review(
    card_id: str,
    payload: FlashcardReviewRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(review_flashcard(db, current_user.id, card_id, payload.rating), request.state.request_id)


# ---------- AUTO-JOURNAL ----------


@router.get("/subjects/{subject_id}/journals")
def list_journals(
    subject_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    rows = db.scalars(
        select(LearningJournal)
        .where(LearningJournal.subject_id == subject_id, LearningJournal.user_id == current_user.id)
        .order_by(desc(LearningJournal.created_at))
        .limit(40)
    ).all()
    return ok(
        [
            {
                "id": j.id,
                "entry_type": j.entry_type,
                "title": j.title,
                "summary": j.summary,
                "score_delta": j.score_delta,
                "created_at": j.created_at.isoformat(),
            }
            for j in rows
        ],
        request.state.request_id,
    )


@router.post("/subjects/{subject_id}/journals")
def create_manual_journal(
    subject_id: str,
    payload: JournalCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_subject(db, current_user.id, subject_id)
    entry = record_journal(
        db=db,
        user_id=current_user.id,
        subject_id=subject_id,
        entry_type="manual",
        title=payload.title.strip(),
        summary=payload.summary.strip(),
    )
    return ok(
        {
            "id": entry.id,
            "entry_type": entry.entry_type,
            "title": entry.title,
            "summary": entry.summary,
            "score_delta": entry.score_delta,
            "created_at": entry.created_at.isoformat(),
        },
        request.state.request_id,
    )


# ---------- AGENT ORB SSE + HITL PROPOSALS ----------


@router.post("/agent-orb/chat")
def agent_orb_chat(
    payload: AgentOrbRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return StreamingResponse(
        stream_agent_orb(
            db=db,
            user=current_user,
            subject_id=payload.subject_id,
            message=payload.message.strip(),
            preferred_model=payload.model_name,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/proposals/apply")
def apply_proposal(
    payload: ProposalApplyRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(apply_hitl_proposal(db, current_user.id, payload.action, payload.payload), request.state.request_id)


# ---------- FTU2 GPA TRACKER ----------


class CourseGradeCreate(BaseModel):
    semester: str = Field(min_length=2, max_length=40)
    course_code: str = Field(min_length=2, max_length=40)
    course_name: str = Field(min_length=2, max_length=255)
    credits: int = Field(ge=1, le=12)
    counts_toward_gpa: bool = True
    w_attendance: float = Field(default=0.1, ge=0.0, le=1.0)
    w_midterm: float = Field(default=0.3, ge=0.0, le=1.0)
    w_final: float = Field(default=0.6, ge=0.0, le=1.0)
    score_attendance: float | None = Field(default=None, ge=0.0, le=10.0)
    score_midterm: float | None = Field(default=None, ge=0.0, le=10.0)
    score_final: float | None = Field(default=None, ge=0.0, le=10.0)
    special_grade: str | None = Field(default=None, pattern=r"^(P|I|X|R)$")


@router.get("/gpa/summary")
def get_gpa_summary(
    request: Request,
    target_score: float = 8.5,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(compute_gpa_dashboard(db, current_user.id, target_score_10=target_score), request.state.request_id)


@router.post("/gpa/grades", status_code=201)
def create_course_grade(
    payload: CourseGradeCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    validate_weights(payload.w_attendance, payload.w_midterm, payload.w_final)
    rec = CourseGrade(
        user_id=current_user.id,
        semester=payload.semester.strip(),
        course_code=payload.course_code.strip().upper(),
        course_name=payload.course_name.strip(),
        credits=payload.credits,
        counts_toward_gpa=payload.counts_toward_gpa,
        w_attendance=payload.w_attendance,
        w_midterm=payload.w_midterm,
        w_final=payload.w_final,
        score_attendance=payload.score_attendance,
        score_midterm=payload.score_midterm,
        score_final=payload.score_final,
        special_grade=payload.special_grade,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return ok(serialize_grade(rec), request.state.request_id)


@router.put("/gpa/grades/{grade_id}")
def update_course_grade(
    grade_id: str,
    payload: CourseGradeCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(CourseGrade).where(CourseGrade.id == grade_id, CourseGrade.user_id == current_user.id))
    if not rec:
        raise AppError("ERR_GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm cần sửa.", status_code=404)
    validate_weights(payload.w_attendance, payload.w_midterm, payload.w_final)
    rec.semester = payload.semester.strip()
    rec.course_code = payload.course_code.strip().upper()
    rec.course_name = payload.course_name.strip()
    rec.credits = payload.credits
    rec.counts_toward_gpa = payload.counts_toward_gpa
    rec.w_attendance = payload.w_attendance
    rec.w_midterm = payload.w_midterm
    rec.w_final = payload.w_final
    rec.score_attendance = payload.score_attendance
    rec.score_midterm = payload.score_midterm
    rec.score_final = payload.score_final
    rec.special_grade = payload.special_grade
    db.commit()
    db.refresh(rec)
    return ok(serialize_grade(rec), request.state.request_id)


@router.delete("/gpa/grades/{grade_id}")
def delete_course_grade(
    grade_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(CourseGrade).where(CourseGrade.id == grade_id, CourseGrade.user_id == current_user.id))
    if not rec:
        raise AppError("ERR_GRADE_NOT_FOUND", "Không tìm thấy bản ghi điểm này.", status_code=404)
    db.delete(rec)
    db.commit()
    return ok({"deleted_id": grade_id}, request.state.request_id)


@router.post("/gpa/seed")
def seed_gpa_demo(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    created = seed_sample_ftu2_grades(db, current_user.id)
    return ok({"created_count": created}, request.state.request_id)
