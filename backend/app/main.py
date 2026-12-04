from __future__ import annotations

import json
import sqlite3
from contextlib import asynccontextmanager
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .agent_editor import create_simulated_failure_proposal, generate_edit_proposal
from .db import dumps_json, get_conn, init_db, utc_now_iso
from .llm_client import (
    LLMConfigError,
    LLMUpstreamError,
    get_effective_llm_config,
    get_llm_status,
    set_runtime_llm_config,
)
from .runtime import (
    create_play_session,
    execute_session_action,
    navigate_session_page,
    run_chat_turn,
)
from .schemas import (
    CharacterDef,
    ContextSnapshot,
    ConversationMessage,
    DiffItem,
    EditOperation,
    EditProposal,
    OpeningDef,
    PageDef,
    PageElement,
    PageTheme,
    PlaySession,
    SnapshotRecord,
    ValidationResult,
    WorkContent,
    WorkRecord,
    WorldbookEntry,
)
from .seed import build_initial_streamer_work, ensure_seed_data
from .validator import apply_operations_to_content, validate_work_content


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with get_conn() as conn:
        ensure_seed_data(conn)
    yield


app = FastAPI(title="Agentic Work Editor API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def db_dep():
    with get_conn() as conn:
        yield conn


def _row_to_work(row: sqlite3.Row) -> WorkRecord:
    return WorkRecord(
        id=row["id"],
        title=row["title"],
        revision=row["revision"],
        content=WorkContent.model_validate_json(row["content_json"]),
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


def _row_to_snapshot(row: sqlite3.Row) -> SnapshotRecord:
    return SnapshotRecord(
        id=row["id"],
        workId=row["work_id"],
        versionNumber=row["version_number"],
        label=row["label"],
        sourceRevision=row["source_revision"],
        content=WorkContent.model_validate_json(row["content_json"]),
        createdAt=row["created_at"],
    )


def _row_to_proposal(row: sqlite3.Row) -> EditProposal:
    return EditProposal(
        id=row["id"],
        workId=row["work_id"],
        baseRevision=row["base_revision"],
        instruction=row["instruction"],
        summary=row["summary"],
        reasoning=row["reasoning"],
        operations=[EditOperation.model_validate(x) for x in json.loads(row["operations_json"])],
        diffPreview=[DiffItem.model_validate(x) for x in json.loads(row["diff_preview_json"])],
        validation=ValidationResult.model_validate_json(row["validation_json"]),
        status=row["status"],
        toolTrace=json.loads(row["tool_trace_json"]),
        errorDetail=row["error_detail"],
        createdAt=row["created_at"],
    )


def _row_to_session(row: sqlite3.Row, snap: SnapshotRecord) -> PlaySession:
    last_ctx_raw = row["last_context_json"]
    return PlaySession(
        id=row["id"],
        workId=row["work_id"],
        snapshotId=row["snapshot_id"],
        snapshotLabel=snap.label,
        snapshotVersion=snap.versionNumber,
        currentPageId=row["current_page_id"],
        playState=json.loads(row["play_state_json"]),
        history=[ConversationMessage.model_validate(x) for x in json.loads(row["history_json"])],
        lastContext=ContextSnapshot.model_validate_json(last_ctx_raw) if last_ctx_raw else None,
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


def _get_work_or_404(conn: sqlite3.Connection, work_id: str) -> WorkRecord:
    row = conn.execute("SELECT * FROM works WHERE id = ?", (work_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"作品 '{work_id}' 不存在")
    return _row_to_work(row)


def _get_snapshot_or_404(conn: sqlite3.Connection, snap_id: str) -> SnapshotRecord:
    row = conn.execute("SELECT * FROM snapshots WHERE id = ?", (snap_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"版本快照 '{snap_id}' 不存在")
    return _row_to_snapshot(row)


def _get_proposal_or_404(conn: sqlite3.Connection, prop_id: str) -> EditProposal:
    row = conn.execute("SELECT * FROM proposals WHERE id = ?", (prop_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"编辑提案 '{prop_id}' 不存在")
    return _row_to_proposal(row)


def _get_session_or_404(conn: sqlite3.Connection, sess_id: str) -> tuple[PlaySession, SnapshotRecord]:
    row = conn.execute("SELECT * FROM play_sessions WHERE id = ?", (sess_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"游玩会话 '{sess_id}' 不存在")
    snap = _get_snapshot_or_404(conn, row["snapshot_id"])
    return _row_to_session(row, snap), snap


# ---------------- Health & LLM Config ----------------


@app.get("/api/health")
def health():
    return {"ok": True}


class LLMConfigRequest(BaseModel):
    apiKey: str = ""
    baseUrl: str | None = None
    model: str | None = None


@app.get("/api/llm/status")
def llm_status(
    x_llm_api_key: str | None = Header(default=None),
    x_llm_base_url: str | None = Header(default=None),
    x_llm_model: str | None = Header(default=None),
):
    return get_llm_status(x_llm_api_key, x_llm_base_url, x_llm_model)


@app.post("/api/llm/config")
def update_llm_config(req: LLMConfigRequest):
    set_runtime_llm_config(req.apiKey, req.baseUrl, req.model)
    return get_llm_status()


# ---------------- Works & Draft Editing ----------------


class CreateWorkRequest(BaseModel):
    title: str
    template: str = "blank"  # "blank" | "streamer"


@app.get("/api/works", response_model=list[WorkRecord])
def list_works(conn: sqlite3.Connection = Depends(db_dep)):
    rows = conn.execute("SELECT * FROM works ORDER BY updated_at DESC").fetchall()
    return [_row_to_work(r) for r in rows]


@app.post("/api/works", response_model=WorkRecord)
def create_work(req: CreateWorkRequest, conn: sqlite3.Connection = Depends(db_dep)):
    now = utc_now_iso()
    work_id = f"work_{uuid4().hex[:10]}"
    if req.template == "streamer":
        content = build_initial_streamer_work()
        content.title = req.title.strip() or content.title
    else:
        title = req.title.strip() or "未命名互动作品"
        content = WorkContent(
            title=title,
            themeSummary="自定义新建互动作品",
            character=CharacterDef(
                name="角色A",
                handle="@character_a",
                avatarLabel="A",
                persona="一个充满好奇心的室友",
                speakingStyle="自然口语化",
                roommateRelation="朋友",
            ),
            opening=OpeningDef(
                initialPageId="dm",
                initialMessage="你好，这是新创建的互动作品开场白。",
                initialState={"location": "dm"},
            ),
            actions={},
            pages={
                "dm": PageDef(
                    id="dm",
                    title="私信对话",
                    layoutType="chat",
                    subtitle="初始页面",
                    theme=PageTheme(variant="dm_midnight", accentColor="#38bdf8", headerBadge="在线"),
                    elements=[],
                )
            },
            worldbook=[],
        )

    content_json = dumps_json(content.model_dump())
    conn.execute(
        "INSERT INTO works (id, title, revision, content_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        (work_id, content.title, 1, content_json, now, now),
    )
    conn.execute(
        "INSERT INTO snapshots (id, work_id, version_number, label, source_revision, content_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (f"snap_{uuid4().hex[:10]}", work_id, 1, "v1 · 初始版", 1, content_json, now),
    )
    conn.commit()
    return _get_work_or_404(conn, work_id)


@app.get("/api/works/{work_id}", response_model=WorkRecord)
def get_work(work_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    return _get_work_or_404(conn, work_id)


class UpdateDraftRequest(BaseModel):
    expectedRevision: int
    content: WorkContent


@app.put("/api/works/{work_id}", response_model=WorkRecord)
def update_work_draft(work_id: str, req: UpdateDraftRequest, conn: sqlite3.Connection = Depends(db_dep)):
    work = _get_work_or_404(conn, work_id)
    if req.expectedRevision != work.revision:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "REVISION_CONFLICT",
                "message": f"草稿已被更新（期望 revision={req.expectedRevision}，当前={work.revision}），请刷新后再保存。",
                "currentRevision": work.revision,
            },
        )
    validation = validate_work_content(req.content)
    if not validation.valid:
        raise HTTPException(
            status_code=422,
            detail={"code": "VALIDATION_FAILED", "errors": [e.model_dump() for e in validation.errors]},
        )
    new_rev = work.revision + 1
    now = utc_now_iso()
    conn.execute(
        "UPDATE works SET title = ?, revision = ?, content_json = ?, updated_at = ? WHERE id = ?",
        (req.content.title, new_rev, dumps_json(req.content.model_dump()), now, work_id),
    )
    conn.commit()
    return _get_work_or_404(conn, work_id)


# ---------------- Snapshots (Immutable Playable Versions) ----------------


@app.get("/api/works/{work_id}/snapshots", response_model=list[SnapshotRecord])
def list_snapshots(work_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    _get_work_or_404(conn, work_id)
    rows = conn.execute(
        "SELECT * FROM snapshots WHERE work_id = ? ORDER BY version_number ASC", (work_id,)
    ).fetchall()
    return [_row_to_snapshot(r) for r in rows]


class PublishSnapshotRequest(BaseModel):
    label: str = ""


@app.post("/api/works/{work_id}/snapshots", response_model=SnapshotRecord)
def publish_snapshot(work_id: str, req: PublishSnapshotRequest, conn: sqlite3.Connection = Depends(db_dep)):
    work = _get_work_or_404(conn, work_id)
    validation = validate_work_content(work.content)
    if not validation.valid:
        raise HTTPException(
            status_code=422,
            detail={"code": "VALIDATION_FAILED", "errors": [e.model_dump() for e in validation.errors]},
        )
    row = conn.execute(
        "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM snapshots WHERE work_id = ?", (work_id,)
    ).fetchone()
    next_ver = int(row["max_ver"]) + 1
    label = req.label.strip() or f"v{next_ver} · 迭代版本"
    snap_id = f"snap_{uuid4().hex[:10]}"
    now = utc_now_iso()
    conn.execute(
        """
        INSERT INTO snapshots (id, work_id, version_number, label, source_revision, content_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (snap_id, work_id, next_ver, label, work.revision, dumps_json(work.content.model_dump()), now),
    )
    conn.commit()
    return _get_snapshot_or_404(conn, snap_id)


@app.post("/api/works/{work_id}/snapshots/{snap_id}/load-to-draft", response_model=WorkRecord)
def load_snapshot_to_draft(work_id: str, snap_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    work = _get_work_or_404(conn, work_id)
    snap = _get_snapshot_or_404(conn, snap_id)
    if snap.workId != work_id:
        raise HTTPException(status_code=400, detail="版本快照不属于该作品")
    new_rev = work.revision + 1
    now = utc_now_iso()
    conn.execute(
        "UPDATE works SET title = ?, revision = ?, content_json = ?, updated_at = ? WHERE id = ?",
        (snap.content.title, new_rev, dumps_json(snap.content.model_dump()), now, work_id),
    )
    conn.commit()
    return _get_work_or_404(conn, work_id)


# ---------------- Agent Editing Proposals ----------------


@app.get("/api/works/{work_id}/proposals", response_model=list[EditProposal])
def list_proposals(work_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    _get_work_or_404(conn, work_id)
    rows = conn.execute(
        "SELECT * FROM proposals WHERE work_id = ? ORDER BY created_at DESC", (work_id,)
    ).fetchall()
    return [_row_to_proposal(r) for r in rows]


class CreateProposalRequest(BaseModel):
    instruction: str


@app.post("/api/works/{work_id}/proposals", response_model=EditProposal)
async def create_proposal(
    work_id: str,
    req: CreateProposalRequest,
    conn: sqlite3.Connection = Depends(db_dep),
    x_llm_api_key: str | None = Header(default=None),
    x_llm_base_url: str | None = Header(default=None),
    x_llm_model: str | None = Header(default=None),
):
    work = _get_work_or_404(conn, work_id)
    cfg = get_effective_llm_config(x_llm_api_key, x_llm_base_url, x_llm_model)
    try:
        return await generate_edit_proposal(conn, work, req.instruction, llm_cfg=cfg)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail={"code": "LLM_NOT_CONFIGURED", "message": str(exc)})
    except LLMUpstreamError as exc:
        raise HTTPException(status_code=502, detail={"code": "LLM_UPSTREAM_ERROR", "message": str(exc)})


class SimulateFailureRequest(BaseModel):
    mode: str = "invalid_action"  # "invalid_action" | "stale_revision"


@app.post("/api/works/{work_id}/proposals/simulate-failure", response_model=EditProposal)
def simulate_failure_proposal(
    work_id: str,
    req: SimulateFailureRequest,
    conn: sqlite3.Connection = Depends(db_dep),
):
    work = _get_work_or_404(conn, work_id)
    if req.mode not in ("invalid_action", "stale_revision"):
        raise HTTPException(status_code=400, detail="mode 仅支持 invalid_action 或 stale_revision")
    return create_simulated_failure_proposal(conn, work, req.mode)


class ApplyProposalResponse(BaseModel):
    work: WorkRecord
    proposal: EditProposal


@app.post("/api/works/{work_id}/proposals/{prop_id}/apply", response_model=ApplyProposalResponse)
def apply_proposal(work_id: str, prop_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    work = _get_work_or_404(conn, work_id)
    proposal = _get_proposal_or_404(conn, prop_id)
    if proposal.workId != work_id:
        raise HTTPException(status_code=400, detail="提案不属于当前作品")
    if proposal.status == "applied":
        raise HTTPException(status_code=409, detail={"code": "ALREADY_APPLIED", "message": "该提案已经应用过了"})
    if proposal.status == "rejected":
        raise HTTPException(status_code=409, detail={"code": "ALREADY_REJECTED", "message": "该提案已被拒绝"})

    # 1. 校验规则检查
    if not proposal.validation.valid:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "VALIDATION_FAILED",
                "message": "提案未能通过 Schema 与引用完整性校验，已阻止写入草稿。",
                "errors": [e.model_dump() for e in proposal.validation.errors],
            },
        )

    # 2. 乐观锁 revision 检查
    if proposal.baseRevision != work.revision:
        err_msg = (
            f"草稿版本冲突：该提案基于 r{proposal.baseRevision} 生成，"
            f"但当前草稿已演进到 r{work.revision}。请基于最新草稿重新生成提案。"
        )
        conn.execute(
            "UPDATE proposals SET status = ?, error_detail = ? WHERE id = ?",
            ("failed", err_msg, prop_id),
        )
        conn.commit()
        raise HTTPException(
            status_code=409,
            detail={
                "code": "REVISION_CONFLICT",
                "message": err_msg,
                "baseRevision": proposal.baseRevision,
                "currentRevision": work.revision,
            },
        )

    # 3. 再次在最新草稿上执行并校验
    next_content, _, pre_errors = apply_operations_to_content(work.content, proposal.operations)
    recheck = validate_work_content(next_content, pre_errors)
    if not recheck.valid:
        err_msg = "; ".join(e.message for e in recheck.errors)
        conn.execute(
            "UPDATE proposals SET status = ?, validation_json = ?, error_detail = ? WHERE id = ?",
            ("failed", dumps_json(recheck.model_dump()), err_msg, prop_id),
        )
        conn.commit()
        raise HTTPException(
            status_code=422,
            detail={
                "code": "VALIDATION_FAILED",
                "message": "应用前二次校验失败，已回滚，草稿与已发布版本均未受影响。",
                "errors": [e.model_dump() for e in recheck.errors],
            },
        )

    new_rev = work.revision + 1
    now = utc_now_iso()
    conn.execute(
        "UPDATE works SET title = ?, revision = ?, content_json = ?, updated_at = ? WHERE id = ?",
        (next_content.title, new_rev, dumps_json(next_content.model_dump()), now, work_id),
    )
    conn.execute(
        "UPDATE proposals SET status = ?, error_detail = NULL WHERE id = ?",
        ("applied", prop_id),
    )
    conn.commit()

    return ApplyProposalResponse(
        work=_get_work_or_404(conn, work_id),
        proposal=_get_proposal_or_404(conn, prop_id),
    )


@app.post("/api/works/{work_id}/proposals/{prop_id}/reject", response_model=EditProposal)
def reject_proposal(work_id: str, prop_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    _get_work_or_404(conn, work_id)
    proposal = _get_proposal_or_404(conn, prop_id)
    if proposal.workId != work_id:
        raise HTTPException(status_code=400, detail="提案不属于当前作品")
    conn.execute("UPDATE proposals SET status = ? WHERE id = ?", ("rejected", prop_id))
    conn.commit()
    return _get_proposal_or_404(conn, prop_id)


# ---------------- Player Runtime & Chat Engine ----------------


class CreateSessionRequest(BaseModel):
    workId: str
    snapshotId: str


@app.post("/api/sessions", response_model=PlaySession)
def create_session(req: CreateSessionRequest, conn: sqlite3.Connection = Depends(db_dep)):
    _get_work_or_404(conn, req.workId)
    snap = _get_snapshot_or_404(conn, req.snapshotId)
    if snap.workId != req.workId:
        raise HTTPException(status_code=400, detail="版本快照不属于该作品")
    return create_play_session(conn, snap)


@app.get("/api/sessions/{session_id}", response_model=PlaySession)
def get_session(session_id: str, conn: sqlite3.Connection = Depends(db_dep)):
    session, _ = _get_session_or_404(conn, session_id)
    return session


class NavigateRequest(BaseModel):
    targetPageId: str


@app.post("/api/sessions/{session_id}/navigate", response_model=PlaySession)
def navigate_session(session_id: str, req: NavigateRequest, conn: sqlite3.Connection = Depends(db_dep)):
    session, snap = _get_session_or_404(conn, session_id)
    try:
        return navigate_session_page(conn, session, snap, req.targetPageId)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class ActionRequest(BaseModel):
    actionId: str


class ActionResponse(BaseModel):
    session: PlaySession
    toast: str


@app.post("/api/sessions/{session_id}/action", response_model=ActionResponse)
def perform_action(session_id: str, req: ActionRequest, conn: sqlite3.Connection = Depends(db_dep)):
    session, snap = _get_session_or_404(conn, session_id)
    try:
        updated, toast = execute_session_action(conn, session, snap, req.actionId)
        return ActionResponse(session=updated, toast=toast)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class ChatRequest(BaseModel):
    message: str


class ChatResponse(BaseModel):
    session: PlaySession
    reply: ConversationMessage
    context: ContextSnapshot


@app.post("/api/sessions/{session_id}/chat", response_model=ChatResponse)
async def chat_turn(
    session_id: str,
    req: ChatRequest,
    conn: sqlite3.Connection = Depends(db_dep),
    x_llm_api_key: str | None = Header(default=None),
    x_llm_base_url: str | None = Header(default=None),
    x_llm_model: str | None = Header(default=None),
):
    session, snap = _get_session_or_404(conn, session_id)
    cfg = get_effective_llm_config(x_llm_api_key, x_llm_base_url, x_llm_model)
    try:
        updated, reply, ctx = await run_chat_turn(conn, session, snap, req.message, llm_cfg=cfg)
        return ChatResponse(session=updated, reply=reply, context=ctx)
    except LLMConfigError as exc:
        raise HTTPException(status_code=400, detail={"code": "LLM_NOT_CONFIGURED", "message": str(exc)})
    except LLMUpstreamError as exc:
        raise HTTPException(status_code=502, detail={"code": "LLM_UPSTREAM_ERROR", "message": str(exc)})
