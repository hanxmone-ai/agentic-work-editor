from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class ElementRect(BaseModel):
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    w: float = Field(gt=0, le=100)
    h: float = Field(gt=0, le=100)


class PageTheme(BaseModel):
    variant: Literal["dm_midnight", "living_warm", "custom"] = "dm_midnight"
    accentColor: str = "#fb7185"
    headerBadge: str = ""


class SceneZone(BaseModel):
    id: str
    label: str
    kind: Literal["table", "sofa", "stream_desk", "door", "window"] = "table"
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    w: float = Field(gt=0, le=100)
    h: float = Field(gt=0, le=100)


class SceneSpec(BaseModel):
    sceneKey: str = "living_room"
    caption: str = ""
    ambientNote: str = ""
    zones: list[SceneZone] = Field(default_factory=list)


class PageElement(BaseModel):
    id: str
    kind: Literal["nav_entry", "action_button", "hotspot", "status_badge"]
    label: str
    placement: Literal["header", "quick_bar", "canvas_overlay", "footer"] = "quick_bar"
    rect: ElementRect | None = None
    targetPageId: str | None = None
    actionId: str | None = None
    visibleWhenState: dict[str, Any] = Field(default_factory=dict)
    styleHint: str | None = None


class PageDef(BaseModel):
    id: str
    title: str
    layoutType: Literal["chat", "scene"]
    subtitle: str = ""
    theme: PageTheme = Field(default_factory=PageTheme)
    sceneSpec: SceneSpec | None = None
    elements: list[PageElement] = Field(default_factory=list)


class ActionDef(BaseModel):
    id: str
    name: str
    description: str = ""
    requiresState: dict[str, Any] = Field(default_factory=dict)
    stateEffects: dict[str, Any] = Field(default_factory=dict)
    eventMessage: str
    feedbackToast: str = "操作完成"
    onceOnly: bool = False


class WorldbookEntry(BaseModel):
    id: str
    title: str
    enabled: bool = True
    keywords: list[str] = Field(default_factory=list)
    matchMode: Literal["any_keyword", "all_keywords", "always"] = "any_keyword"
    requiredState: dict[str, Any] = Field(default_factory=dict)
    requiredPageId: str | None = None
    content: str
    priority: int = 10


class CharacterDef(BaseModel):
    name: str
    handle: str = "@xiaoman_live"
    avatarLabel: str = "满"
    persona: str
    speakingStyle: str
    roommateRelation: str
    streamTopic: str = ""


class OpeningDef(BaseModel):
    initialPageId: str = "dm"
    initialMessage: str
    initialState: dict[str, Any] = Field(default_factory=dict)


class WorkContent(BaseModel):
    title: str
    themeSummary: str = ""
    character: CharacterDef
    opening: OpeningDef
    actions: dict[str, ActionDef] = Field(default_factory=dict)
    pages: dict[str, PageDef] = Field(default_factory=dict)
    worldbook: list[WorldbookEntry] = Field(default_factory=list)


class WorkRecord(BaseModel):
    id: str
    title: str
    revision: int
    content: WorkContent
    createdAt: str
    updatedAt: str


class SnapshotRecord(BaseModel):
    id: str
    workId: str
    versionNumber: int
    label: str
    sourceRevision: int
    content: WorkContent
    createdAt: str


class EditOperation(BaseModel):
    op: Literal[
        "upsert_page",
        "patch_page_elements",
        "delete_page",
        "upsert_action",
        "delete_action",
        "upsert_worldbook_entry",
        "delete_worldbook_entry",
        "update_character",
        "update_opening",
    ]
    page: PageDef | None = None
    pageId: str | None = None
    elements: list[PageElement] | None = None
    action: ActionDef | None = None
    actionId: str | None = None
    entry: WorldbookEntry | None = None
    entryId: str | None = None
    patch: dict[str, Any] | None = None


class DiffItem(BaseModel):
    targetType: Literal["page", "action", "worldbook", "character", "opening"]
    targetId: str
    changeType: Literal["added", "modified", "deleted"]
    summary: str
    before: Any = None
    after: Any = None


class ValidationErrorItem(BaseModel):
    code: str
    path: str
    message: str


class ValidationResult(BaseModel):
    valid: bool
    errors: list[ValidationErrorItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class EditProposal(BaseModel):
    id: str
    workId: str
    baseRevision: int
    instruction: str
    summary: str
    reasoning: str = ""
    operations: list[EditOperation] = Field(default_factory=list)
    diffPreview: list[DiffItem] = Field(default_factory=list)
    validation: ValidationResult
    status: Literal["pending", "applied", "rejected", "failed"] = "pending"
    toolTrace: list[dict[str, Any]] = Field(default_factory=list)
    errorDetail: str | None = None
    createdAt: str


class ConversationMessage(BaseModel):
    id: str
    role: Literal["user", "assistant", "event"]
    pageId: str
    content: str
    createdAt: str
    meta: dict[str, Any] = Field(default_factory=dict)


class WorldbookMatchTrace(BaseModel):
    entryId: str
    title: str
    enabled: bool
    matched: bool
    reason: str
    priority: int
    contentPreview: str


class ContextSnapshot(BaseModel):
    turnId: str
    model: str
    isMock: bool = False
    systemPrompt: str
    playStateSnapshot: dict[str, Any]
    worldbookTrace: list[WorldbookMatchTrace]
    injectedWorldbookIds: list[str]
    messagesSentToModel: list[dict[str, str]]
    usage: dict[str, int] = Field(default_factory=dict)
    createdAt: str


class PlaySession(BaseModel):
    id: str
    workId: str
    snapshotId: str
    snapshotLabel: str
    snapshotVersion: int
    currentPageId: str
    playState: dict[str, Any]
    history: list[ConversationMessage]
    lastContext: ContextSnapshot | None = None
    createdAt: str
    updatedAt: str
