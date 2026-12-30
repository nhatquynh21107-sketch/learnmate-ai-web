import hashlib
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import (
    DocumentChunk,
    LearnerMastery,
    LearnerProfile,
    LearningMaterial,
    MaterialSummary,
    Subject,
    Topic,
    User,
    new_uuid,
)
from app.core.responses import AppError, ok
from app.core.security import create_access_token, get_current_user, hash_password, verify_password
from app.infrastructure.llm import llm_gateway
from app.modules.planner.service import propose_study_plan

router = APIRouter(tags=["profiles"])


class RegisterRequest(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    password: str


class SubjectInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    code: str | None = None
    target_score: float | None = Field(default=8.5, ge=0)
    score_scale: float = Field(default=10.0, gt=0)
    exam_date: date | None = None
    goal_note: str | None = None


class OnboardingRequest(BaseModel):
    major: str | None = None
    academic_year: int | None = Field(default=None, ge=1, le=8)
    preferred_language: str = Field(default="vi", pattern="^(vi|en)$")
    daily_study_minutes: int = Field(default=120, ge=30, le=600)
    weekly_availability: dict = Field(default_factory=dict)
    initial_subject: SubjectInput | None = None


class UpdateProfileRequest(BaseModel):
    full_name: str | None = None
    major: str | None = None
    academic_year: int | None = Field(default=None, ge=1, le=8)
    daily_study_minutes: int | None = Field(default=None, ge=30, le=600)
    weekly_availability: dict | None = None


def _compute_missing_fields(profile: LearnerProfile) -> list[str]:
    missing = []
    if not profile.major:
        missing.append("major")
    if not profile.academic_year:
        missing.append("academic_year")
    if not profile.weekly_availability:
        missing.append("weekly_availability")
    return missing


def _serialize_subject(db: Session, user_id: str, s: Subject) -> dict:
    mats = db.scalars(
        select(LearningMaterial).where(LearningMaterial.user_id == user_id, LearningMaterial.subject_id == s.id)
    ).all()
    masteries = db.scalars(
        select(LearnerMastery).where(LearnerMastery.user_id == user_id, LearnerMastery.subject_id == s.id)
    ).all()
    scored = [m.mastery_score for m in masteries if m.mastery_score is not None and m.mastery_status != "insufficient_data"]
    overall = round(sum(scored) / len(scored), 1) if scored else 0.0
    days_left = max(0, (s.exam_date - date.today()).days) if s.exam_date else None
    return {
        "id": s.id,
        "code": s.code,
        "name": s.name,
        "target_score": s.target_score,
        "score_scale": s.score_scale,
        "exam_date": s.exam_date.isoformat() if s.exam_date else None,
        "days_until_exam": days_left,
        "goal_note": s.goal_note,
        "materials_count": len(mats),
        "overall_mastery_pct": overall,
    }


@router.post("/auth/register", status_code=201)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise AppError("ERR_EMAIL_EXISTS", "Email này đã được đăng ký.", status_code=409)

    user = User(email=email, full_name=body.full_name.strip(), password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    db.add(
        LearnerProfile(
            user_id=user.id,
            missing_fields=["major", "academic_year", "weekly_availability"],
        )
    )
    db.commit()
    token = create_access_token(user.id, user.email)
    return ok(
        {
            "access_token": token,
            "token_type": "bearer",
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
        },
        request.state.request_id,
    )


@router.post("/auth/login")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not user.password_hash or not verify_password(body.password, user.password_hash):
        raise AppError("ERR_AUTH_UNAUTHORIZED", "Email hoặc mật khẩu chưa chính xác.", status_code=401)
    token = create_access_token(user.id, user.email)
    return ok(
        {
            "access_token": token,
            "token_type": "bearer",
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
        },
        request.state.request_id,
    )


@router.get("/profile")
def get_profile(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.get(LearnerProfile, user.id)
    if not profile:
        profile = LearnerProfile(user_id=user.id, missing_fields=["major", "academic_year", "weekly_availability"])
        db.add(profile)
        db.commit()
        db.refresh(profile)

    subjects = db.scalars(
        select(Subject).where(Subject.user_id == user.id, Subject.is_archived == False).order_by(Subject.created_at.desc())  # noqa: E712
    ).all()
    return ok(
        {
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
            "profile": {
                "major": profile.major,
                "academic_year": profile.academic_year,
                "preferred_language": profile.preferred_language,
                "daily_study_minutes": profile.daily_study_minutes,
                "weekly_availability": profile.weekly_availability,
                "onboarding_completed": profile.onboarding_completed,
                "missing_fields": profile.missing_fields,
            },
            "subjects": [_serialize_subject(db, user.id, s) for s in subjects],
        },
        request.state.request_id,
    )


@router.put("/profile/onboarding")
def complete_onboarding(
    body: OnboardingRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(LearnerProfile, user.id)
    if not profile:
        profile = LearnerProfile(user_id=user.id)
        db.add(profile)

    profile.major = body.major
    profile.academic_year = body.academic_year
    profile.preferred_language = body.preferred_language
    profile.daily_study_minutes = body.daily_study_minutes
    profile.weekly_availability = body.weekly_availability
    profile.onboarding_completed = True
    profile.missing_fields = _compute_missing_fields(profile)

    created_subject = None
    if body.initial_subject:
        s_in = body.initial_subject
        created_subject = Subject(
            user_id=user.id,
            code=s_in.code,
            name=s_in.name.strip(),
            target_score=s_in.target_score,
            score_scale=s_in.score_scale,
            exam_date=s_in.exam_date,
            goal_note=s_in.goal_note,
        )
        db.add(created_subject)
    db.commit()

    return ok(
        {
            "onboarding_completed": True,
            "missing_fields": profile.missing_fields,
            "initial_subject": _serialize_subject(db, user.id, created_subject) if created_subject else None,
        },
        request.state.request_id,
    )


@router.patch("/profile")
def update_profile(
    body: UpdateProfileRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.get(LearnerProfile, user.id)
    if body.full_name is not None:
        user.full_name = body.full_name.strip()
    if profile:
        if body.major is not None:
            profile.major = body.major
        if body.academic_year is not None:
            profile.academic_year = body.academic_year
        if body.daily_study_minutes is not None:
            profile.daily_study_minutes = body.daily_study_minutes
        if body.weekly_availability is not None:
            profile.weekly_availability = body.weekly_availability
        profile.missing_fields = _compute_missing_fields(profile)
    db.commit()
    return ok({"updated": True}, request.state.request_id)


@router.get("/subjects")
def list_subjects(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    subjects = db.scalars(
        select(Subject).where(Subject.user_id == user.id, Subject.is_archived == False).order_by(Subject.created_at.desc())  # noqa: E712
    ).all()
    return ok([_serialize_subject(db, user.id, s) for s in subjects], request.state.request_id)


@router.post("/subjects", status_code=201)
def create_subject(
    body: SubjectInput,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.target_score is not None and body.target_score > body.score_scale:
        raise AppError("ERR_VALIDATION_FAILED", "Điểm mục tiêu không được vượt quá thang điểm.", status_code=422)
    clean_name = body.name.strip()
    existing_subjects = db.scalars(
        select(Subject).where(Subject.user_id == user.id, Subject.is_archived == False)  # noqa: E712
    ).all()
    if any(s.name.strip().lower() == clean_name.lower() for s in existing_subjects):
        raise AppError(
            "ERR_DUPLICATE_SUBJECT",
            f'Môn học "{clean_name}" đã tồn tại trong hồ sơ của bạn. Vui lòng chọn tên khác.',
            status_code=409,
        )
    subj = Subject(
        user_id=user.id,
        code=body.code,
        name=clean_name,
        target_score=body.target_score,
        score_scale=body.score_scale,
        exam_date=body.exam_date,
        goal_note=body.goal_note,
    )
    db.add(subj)
    db.commit()
    db.refresh(subj)
    return ok(_serialize_subject(db, user.id, subj), request.state.request_id)


@router.delete("/subjects/{subject_id}")
def delete_subject(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học cần xóa.", status_code=404)
    db.delete(subj)
    db.commit()
    return ok({"deleted_id": subject_id}, request.state.request_id)


@router.get("/subjects/{subject_id}/topics")
def list_subject_topics(
    subject_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)
    topics = db.scalars(
        select(Topic).where(Topic.subject_id == subject_id, Topic.user_id == user.id).order_by(Topic.order_index.asc())
    ).all()
    masteries = {
        m.topic_id: m
        for m in db.scalars(
            select(LearnerMastery).where(LearnerMastery.user_id == user.id, LearnerMastery.subject_id == subject_id)
        ).all()
    }
    return ok(
        [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "mastery_score": masteries[t.id].mastery_score if t.id in masteries else None,
                "mastery_status": masteries[t.id].mastery_status if t.id in masteries else "insufficient_data",
                "confidence_level": masteries[t.id].confidence_level if t.id in masteries else "none",
            }
            for t in topics
        ],
        request.state.request_id,
    )


@router.post("/demo/seed", status_code=201)
def seed_demo_portfolio(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Creates realistic sample Vietnamese course portfolios (Economics & Probability) for instant demo."""
    existing = db.scalars(select(Subject).where(Subject.user_id == user.id)).all()
    if existing:
        return ok({"already_seeded": True, "subjects": [_serialize_subject(db, user.id, s) for s in existing]}, request.state.request_id)

    profile = db.get(LearnerProfile, user.id)
    if profile:
        profile.major = "Kinh tế học"
        profile.academic_year = 2
        profile.daily_study_minutes = 150
        profile.weekly_availability = {
            "mon": [{"start": "19:30", "end": "22:00"}],
            "tue": [{"start": "19:30", "end": "22:00"}],
            "wed": [{"start": "19:30", "end": "22:00"}],
            "thu": [{"start": "19:30", "end": "22:00"}],
            "fri": [{"start": "19:30", "end": "21:30"}],
            "sat": [{"start": "08:30", "end": "11:30"}],
            "sun": [{"start": "08:30", "end": "11:30"}],
        }
        profile.onboarding_completed = True
        profile.missing_fields = []

    samples = [
        {
            "code": "ECO201",
            "name": "Kinh tế học vi mô",
            "target_score": 9.5,
            "exam_days": 7,
            "file_name": "Kinh_Te_Vi_Mo_4_Chuong.pdf",
            "chapters": [
                (
                    "Chương 1: Cung và Cầu",
                    4,
                    "Quy luật cầu phát biểu rằng khi giá hàng hóa tăng lên và các yếu tố khác không đổi, lượng cầu sẽ giảm xuống. "
                    "Điểm cân bằng thị trường xảy ra tại mức giá mà lượng cung bằng lượng cầu. Giá trần thấp hơn giá cân bằng gây ra tình trạng thiếu hụt hàng hóa.",
                    88.0, "proficient", "medium", 8, 7, 2,
                ),
                (
                    "Chương 2: Độ co giãn của cầu",
                    14,
                    "Độ co giãn của cầu theo giá đo lường phần trăm thay đổi của lượng cầu khi giá thay đổi 1 phần trăm. "
                    "Khi cầu co giãn mạnh (|Ed| > 1), nếu doanh nghiệp tăng giá bán thì lượng cầu giảm mạnh hơn tỷ lệ tăng giá nên tổng doanh thu TR = P x Q giảm. "
                    "Ngược lại, khi cầu ít co giãn (|Ed| < 1), tăng giá làm tổng doanh thu tăng.",
                    42.0, "needs_focus", "low", 4, 2, 1,
                ),
                (
                    "Chương 3: Hành vi người tiêu dùng",
                    22,
                    "Đường ngân sách thể hiện tất cả các kết hợp hàng hóa mà người tiêu dùng có thể mua với thu nhập và giá cả cho trước. "
                    "Đường bàng quan biểu diễn các giỏ hàng hóa mang lại cùng một mức thỏa dụng. Người tiêu dùng tối đa hóa hữu dụng khi tỷ lệ thay thế biên MRS bằng tỷ số giá hai hàng hóa.",
                    68.0, "developing", "medium", 7, 5, 2,
                ),
                (
                    "Chương 4: Cấu trúc thị trường",
                    31,
                    "Trong thị trường cạnh tranh hoàn hảo, doanh nghiệp là người chấp nhận giá và tối đa hóa lợi nhuận tại mức sản lượng có P = MC. "
                    "Trong thị trường độc quyền, đường doanh thu biên MR nằm dưới đường cầu và doanh nghiệp định giá cao hơn chi phí biên MC.",
                    91.0, "mastered", "high", 12, 11, 3,
                ),
            ],
        },
        {
            "code": "MAT204",
            "name": "Xác suất thống kê",
            "target_score": 8.5,
            "exam_days": 14,
            "file_name": "Xac_Suat_Thong_Ke_Tong_Hop.pdf",
            "chapters": [
                (
                    "Chương 1: Xác suất có điều kiện và Định lý Bayes",
                    5,
                    "Định lý Bayes cho phép cập nhật xác suất hậu nghiệm của một giả thuyết khi có thêm bằng chứng mới. "
                    "Hai biến cố A và B độc lập khi xác suất giao P(A và B) bằng tích P(A) nhân P(B).",
                    78.0, "proficient", "medium", 6, 5, 2,
                ),
                (
                    "Chương 2: Phân phối chuẩn",
                    12,
                    "Biến ngẫu nhiên X tuân theo phân phối chuẩn N(mu, sigma^2) có thể chuẩn hóa về phân phối chuẩn tắc N(0, 1) bằng công thức Z = (X - mu) / sigma. "
                    "Quy tắc 68-95-99.7 mô tả tỷ lệ dữ liệu nằm trong phạm vi 1, 2 và 3 độ lệch chuẩn quanh giá trị trung bình.",
                    46.0, "needs_focus", "low", 4, 2, 1,
                ),
                (
                    "Chương 3: Kiểm định giả thuyết",
                    21,
                    "Sai lầm loại I là bác bỏ giả thuyết không H0 khi H0 thực sự đúng, với xác suất bằng mức ý nghĩa alpha. "
                    "Khi chưa biết phương sai tổng thể và cỡ mẫu nhỏ n < 30, ta sử dụng kiểm định t-Student với n - 1 bậc tự do.",
                    None, "insufficient_data", "none", 0, 0, 0,
                ),
            ],
        },
    ]

    created_subjects = []
    for s in samples:
        subj = Subject(
            user_id=user.id,
            code=s["code"],
            name=s["name"],
            target_score=s["target_score"],
            score_scale=10.0,
            exam_date=date.today() + timedelta(days=s["exam_days"]),
            goal_note=f"Ôn thi cuối kỳ môn {s['name']}",
        )
        db.add(subj)
        db.flush()

        mat_id = new_uuid()
        mat = LearningMaterial(
            id=mat_id,
            user_id=user.id,
            subject_id=subj.id,
            file_name=s["file_name"],
            mime_type="application/pdf",
            file_size_bytes=245_000,
            storage_path=f"{user.id}/{subj.id}/{mat_id}.pdf",
            file_sha256=hashlib.sha256(s["file_name"].encode()).hexdigest(),
            page_count=36,
            processing_status="ready",
            processing_progress=100,
            processed_at=datetime.now(timezone.utc),
        )
        db.add(mat)
        db.flush()

        sections = []
        chunk_texts = [ch[2] for ch in s["chapters"]]
        embeddings = llm_gateway.embed_texts(chunk_texts)

        for idx, ((title, page, text, m_score, m_status, conf, tot_q, cor_q, att_c), emb) in enumerate(
            zip(s["chapters"], embeddings)
        ):
            topic = Topic(
                user_id=user.id,
                subject_id=subj.id,
                title=title,
                description=text[:140],
                order_index=idx,
                source_material_id=mat.id,
            )
            db.add(topic)
            db.flush()

            db.add(
                DocumentChunk(
                    material_id=mat.id,
                    user_id=user.id,
                    subject_id=subj.id,
                    topic_id=topic.id,
                    chunk_index=idx,
                    page_start=page,
                    page_end=page + 1,
                    section_title=title,
                    content=text,
                    token_count=max(20, len(text) // 4),
                    content_hash=hashlib.sha256(text.encode()).hexdigest(),
                    embedding=emb,
                    chunk_meta={"file_name": s["file_name"]},
                )
            )
            db.add(
                LearnerMastery(
                    user_id=user.id,
                    subject_id=subj.id,
                    topic_id=topic.id,
                    mastery_score=m_score,
                    mastery_status=m_status,
                    confidence_level=conf,
                    total_questions=tot_q,
                    correct_questions=cor_q,
                    attempt_count=att_c,
                    last_assessed_at=datetime.now(timezone.utc) if att_c > 0 else None,
                )
            )
            sections.append({"heading": title, "key_points": [text[:200]], "page_numbers": [page]})

        db.add(
            MaterialSummary(
                material_id=mat.id,
                user_id=user.id,
                overview=f"Tóm tắt trọng tâm các chương của môn {s['name']} kèm số trang đối chiếu.",
                structured_sections=sections,
                key_terms=[],
            )
        )
        db.commit()
        propose_study_plan(db, user.id, subj.id, trigger_reason="initial_plan")
        created_subjects.append(subj)

    return ok(
        {"seeded": True, "subjects": [_serialize_subject(db, user.id, s) for s in created_subjects]},
        request.state.request_id,
    )
