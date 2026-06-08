"""AI assistant message API."""
from typing import Optional

from fastapi import APIRouter

from theme_alpha.database.db import (
    init_db,
    mark_assistant_message_read,
    query_assistant_messages,
    summarize_assistant_messages,
)
from theme_alpha.engines.assistant import build_assistant_messages, push_unpushed_assistant_messages

router = APIRouter()


@router.get("/summary")
def assistant_summary(
    theme: str = "AI",
    date: Optional[str] = None,
):
    """Return assistant inbox counts for the latest or selected date."""
    init_db()
    return summarize_assistant_messages(theme=theme, date=date)


@router.get("/messages")
def assistant_messages(
    theme: str = "AI",
    date: Optional[str] = None,
    session: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 50,
):
    """Return persisted assistant messages for dashboard and notification clients."""
    init_db()
    df = query_assistant_messages(
        theme=theme,
        date=date,
        session=session,
        status=status,
        limit=limit,
    )
    if df.empty:
        return {"messages": [], "total": 0}
    return {"messages": df.to_dict(orient="records"), "total": len(df)}


@router.post("/messages/{message_id}/read")
def ack_assistant_message(message_id: int):
    """Mark one assistant message as read after the user acknowledges it."""
    init_db()
    return {"ok": mark_assistant_message_read(message_id), "id": message_id}


@router.post("/generate")
def generate_assistant_messages(
    theme: str = "AI",
    date: Optional[str] = None,
    session: str = "all",
):
    """Generate and persist assistant messages for one session or all sessions."""
    messages = build_assistant_messages(theme=theme, date=date, session=session, persist=True)
    return {"messages": messages, "total": len(messages)}


@router.post("/run")
def run_assistant(
    theme: str = "AI",
    date: Optional[str] = None,
    session: str = "auto",
    push: bool = True,
):
    """Generate current assistant messages once and optionally push new reminders."""
    messages = build_assistant_messages(theme=theme, date=date, session=session, persist=True)
    pushed = push_unpushed_assistant_messages(theme=theme, date=date) if push else False
    summary = summarize_assistant_messages(theme=theme, date=date)
    return {"generated": len(messages), "pushed": pushed, "session": session, "summary": summary}
