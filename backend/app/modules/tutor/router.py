from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import LearningActivity, Subject, TutorConversation, TutorMessage, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.infrastructure.llm import llm_gateway
from app.modules.documents.service import retrieve_chunks

router = APIRouter(tags=["tutor"])


class CreateConversationRequest(BaseModel):
    subject_id: str
    title: str = "Cuộc trò chuyện mới"
    scoped_material_ids: list[str] = Field(default_factory=list)
    scoped_topic_id: str | None = None
    default_mode: str = Field(default="standard", pattern="^(standard|simple|detailed|socratic)$")


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    mode: str | None = Field(default=None, pattern="^(standard|simple|detailed|socratic)$")


@router.post("/tutor/conversations", status_code=201)
def create_conversation(
    body: CreateConversationRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    subj = db.scalar(select(Subject).where(Subject.id == body.subject_id, Subject.user_id == user.id))
    if not subj:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy môn học.", status_code=404)
    conv = TutorConversation(
        user_id=user.id,
        subject_id=body.subject_id,
        title=body.title,
        scoped_material_ids=body.scoped_material_ids,
        scoped_topic_id=body.scoped_topic_id,
        default_mode=body.default_mode,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ok(
        {
            "id": conv.id,
            "subject_id": conv.subject_id,
            "title": conv.title,
            "default_mode": conv.default_mode,
        },
        request.state.request_id,
    )


@router.get("/tutor/conversations")
def list_conversations(
    request: Request,
    subject_id: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(TutorConversation).where(TutorConversation.user_id == user.id)
    if subject_id:
        stmt = stmt.where(TutorConversation.subject_id == subject_id)
    rows = db.scalars(stmt.order_by(TutorConversation.updated_at.desc())).all()
    return ok(
        [
            {"id": c.id, "subject_id": c.subject_id, "title": c.title, "default_mode": c.default_mode}
            for c in rows
        ],
        request.state.request_id,
    )


@router.get("/tutor/conversations/{conv_id}/messages")
def list_messages(
    conv_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.scalar(select(TutorConversation).where(TutorConversation.id == conv_id, TutorConversation.user_id == user.id))
    if not conv:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy cuộc trò chuyện.", status_code=404)
    msgs = db.scalars(
        select(TutorMessage).where(TutorMessage.conversation_id == conv.id).order_by(TutorMessage.created_at.asc())
    ).all()
    return ok(
        [
            {
                "id": m.id,
                "role": m.role,
                "mode": m.mode,
                "content": m.content,
                "insufficient_evidence": m.insufficient_evidence,
                "citations": m.citations,
                "suggested_action": m.suggested_action,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msgs
        ],
        request.state.request_id,
    )


@router.post("/tutor/conversations/{conv_id}/messages")
def send_message(
    conv_id: str,
    body: SendMessageRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.scalar(select(TutorConversation).where(TutorConversation.id == conv_id, TutorConversation.user_id == user.id))
    if not conv:
        raise AppError("ERR_RESOURCE_NOT_FOUND", "Không tìm thấy cuộc trò chuyện.", status_code=404)

    mode = body.mode or conv.default_mode
    user_msg = TutorMessage(
        conversation_id=conv.id,
        user_id=user.id,
        role="user",
        mode=mode,
        content=body.content.strip(),
    )
    db.add(user_msg)
    db.flush()

    retrieved = retrieve_chunks(
        db=db,
        user_id=user.id,
        subject_id=conv.subject_id,
        query=body.content,
        top_k=5,
        material_ids=conv.scoped_material_ids or None,
        topic_id=conv.scoped_topic_id,
        min_score=0.25,
    )
    subj = db.get(Subject, conv.subject_id)
    reply = llm_gateway.answer_tutor(
        body.content,
        mode,
        retrieved,
        subject_name=subj.name if subj else "",
    )
    insufficient = bool(reply.get("insufficient_evidence")) or len(retrieved) == 0
    answer_source = "general_ai" if insufficient else "document"

    retrieved_by_id = {c["id"]: c for c in retrieved}
    citations = []
    if not insufficient:
        cited_ids = reply.get("cited_chunk_ids") or [c["id"] for c in retrieved[:2]]
        for cid in cited_ids:
            if cid in retrieved_by_id:
                c = retrieved_by_id[cid]
                citations.append({
                    "material_id": c["material_id"],
                    "file_name": c["file_name"],
                    "chunk_id": c["id"],
                    "page_number": c["page_start"],
                    "excerpt": c["content"][:220],
                })
        if not citations and retrieved:
            c = retrieved[0]
            citations.append({
                "material_id": c["material_id"],
                "file_name": c["file_name"],
                "chunk_id": c["id"],
                "page_number": c["page_start"],
                "excerpt": c["content"][:220],
            })

    suggested_action = None
    if not insufficient and retrieved and retrieved[0].get("topic_id"):
        suggested_action = {
            "type": "start_mini_test",
            "topic_id": retrieved[0]["topic_id"],
            "label": "Làm bài kiểm tra nhanh 5 câu về phần này",
        }

    ai_msg = TutorMessage(
        conversation_id=conv.id,
        user_id=user.id,
        role="assistant",
        mode=mode,
        content=str(reply.get("answer") or ""),
        insufficient_evidence=insufficient,
        citations=citations,
        suggested_action=suggested_action,
    )
    db.add(ai_msg)
    db.add(
        LearningActivity(
            user_id=user.id,
            subject_id=conv.subject_id,
            activity_type="tutor_session",
            reference_id=conv.id,
            payload={"insufficient_evidence": insufficient, "mode": mode},
        )
    )
    db.commit()
    db.refresh(ai_msg)

    return ok(
        {
            "id": ai_msg.id,
            "role": "assistant",
            "mode": mode,
            "content": ai_msg.content,
            "insufficient_evidence": ai_msg.insufficient_evidence,
            "answer_source": answer_source,
            "citations": ai_msg.citations,
            "suggested_action": ai_msg.suggested_action,
            "created_at": ai_msg.created_at.isoformat() if ai_msg.created_at else None,
        },
        request.state.request_id,
    )
