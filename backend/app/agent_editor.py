from __future__ import annotations

import json
import sqlite3
from typing import Any
from uuid import uuid4

from .config import settings
from .db import dumps_json, utc_now_iso
from .llm_client import LLMConfigError, RuntimeLLMConfig, call_chat_completion
from .schemas import (
    ActionDef,
    EditOperation,
    EditProposal,
    ElementRect,
    PageDef,
    PageElement,
    PageTheme,
    SceneSpec,
    SceneZone,
    ValidationResult,
    WorkContent,
    WorkRecord,
    WorldbookEntry,
)
from .validator import apply_operations_to_content, validate_work_content


EDITOR_SYSTEM_PROMPT = """你是「Agentic 作品编辑器」的资深编辑 Agent。
你的职责是根据创作者的自然语言指令，通过调用工具来检查当前互动作品，并提交结构化的局部修改提案（EditProposal）。

重要工程约束：
1. 你必须先调用 `inspect_work_index` 查看当前作品已有的页面、动作、元素和世界书条目，避免重复新建或引用不存在的 ID。
2. 当用户要求「把某操作从按钮移到热区 / 调整交互入口」时，必须**复用已有 actionId**，仅使用 `patch_page_elements` 更新该页面的 `elements`，不要重复创建新动作。
3. 所有页面交互元素（`action_button` / `hotspot`）必须引用真实存在的 `actionId`（或在本提案里通过 `upsert_action` 一并创建）；所有 `nav_entry` 必须引用真实存在的 `targetPageId`。
4. 如果是 `hotspot`（热区），必须提供合理的百分比坐标 `rect: {x, y, w, h}`（0-100），例如客厅桌面位于画面中下方，可用 `x: 34, y: 54, w: 32, h: 20`。
5. 如果是世界书修改，使用 `upsert_worldbook_entry`，明确定义触发条件（`keywords`、`matchMode`、`requiredState` 等）和注入内容（`content`）。
6. 最终必须调用 `submit_edit_proposal` 提交清晰、最小变更范围的 `operations`。不要只用纯文本回答。"""


EDITOR_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "inspect_work_index",
            "description": "查看当前作品草稿的完整或分模块结构（页面、动作、世界书、角色与开场），用于精确定位修改对象并复用已有 ID。",
            "parameters": {
                "type": "object",
                "properties": {
                    "section": {
                        "type": "string",
                        "enum": ["all", "pages", "actions", "worldbook", "character", "opening"],
                        "description": "要检查的模块",
                    }
                },
                "required": ["section"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "submit_edit_proposal",
            "description": "提交结构化的作品编辑提案，供系统校验后展示 Diff 给创作者确认。",
            "parameters": {
                "type": "object",
                "properties": {
                    "summary": {
                        "type": "string",
                        "description": "一句话概括本次修改内容",
                    },
                    "reasoning": {
                        "type": "string",
                        "description": "定位了哪些现有对象、复用了哪些 ID、修改边界说明",
                    },
                    "operations": {
                        "type": "array",
                        "description": "原子修改操作列表",
                        "items": {
                            "type": "object",
                            "properties": {
                                "op": {
                                    "type": "string",
                                    "enum": [
                                        "upsert_page",
                                        "patch_page_elements",
                                        "delete_page",
                                        "upsert_action",
                                        "delete_action",
                                        "upsert_worldbook_entry",
                                        "delete_worldbook_entry",
                                        "update_character",
                                        "update_opening",
                                    ],
                                },
                                "page": {"type": "object"},
                                "pageId": {"type": "string"},
                                "elements": {"type": "array", "items": {"type": "object"}},
                                "action": {"type": "object"},
                                "actionId": {"type": "string"},
                                "entry": {"type": "object"},
                                "entryId": {"type": "string"},
                                "patch": {"type": "object"},
                            },
                            "required": ["op"],
                        },
                    },
                },
                "required": ["summary", "reasoning", "operations"],
            },
        },
    },
]


def _inspect_section(content: WorkContent, section: str) -> dict[str, Any]:
    if section == "pages":
        return {"pages": {k: v.model_dump() for k, v in content.pages.items()}}
    if section == "actions":
        return {"actions": {k: v.model_dump() for k, v in content.actions.items()}}
    if section == "worldbook":
        return {"worldbook": [w.model_dump() for w in content.worldbook]}
    if section == "character":
        return {"character": content.character.model_dump()}
    if section == "opening":
        return {"opening": content.opening.model_dump()}
    return content.model_dump()


def _mock_proposal_operations(content: WorkContent, instruction: str) -> tuple[str, str, list[EditOperation]]:
    """
    仅当 ALLOW_MOCK_LLM=true 且未配置 API Key 时用于离线单元测试或演示。
    """
    text = instruction.lower()
    if "客厅" in instruction or "living" in text:
        action_id = "put_down_supper"
        supper_action = ActionDef(
            id=action_id,
            name="放下夜宵",
            description="把刚买回来的热夜宵放到客厅餐桌上",
            requiresState={"supper_placed": False},
            stateEffects={
                "supper_placed": True,
                "supper_item": "热腾腾的鲜肉小馄饨",
                "roommate_mood": "happy_surprised",
                "affection": 35,
            },
            eventMessage="你在客厅餐桌上放下了刚带回来的「热腾腾的鲜肉小馄饨」，屋里飘起了香气。",
            feedbackToast="已把夜宵放到客厅餐桌上",
            onceOnly=True,
        )
        living_page = PageDef(
            id="living_room",
            title="合租客厅",
            layoutType="scene",
            subtitle="深夜 · 温暖台灯亮着",
            theme=PageTheme(variant="living_warm", accentColor="#f59e0b", headerBadge="客厅场景"),
            sceneSpec=SceneSpec(
                sceneKey="living_room",
                caption="主卧门缝透出直播间的微弱光亮，客厅餐桌还空着。",
                ambientNote="台灯暖光 · 餐桌可放置物品",
                zones=[
                    SceneZone(id="zone_sofa", label="布艺沙发", kind="sofa", x=8, y=42, w=24, h=28),
                    SceneZone(id="zone_table", label="合租餐桌", kind="table", x=34, y=54, w=32, h=22),
                    SceneZone(id="zone_stream", label="主卧直播门", kind="stream_desk", x=72, y=24, w=22, h=42),
                ],
            ),
            elements=[
                PageElement(
                    id="el_lr_back_dm",
                    kind="nav_entry",
                    label="回到私信",
                    placement="header",
                    targetPageId="dm",
                ),
                PageElement(
                    id="el_lr_put_supper_btn",
                    kind="action_button",
                    label="放下夜宵",
                    placement="quick_bar",
                    actionId=action_id,
                    visibleWhenState={"supper_placed": False},
                    styleHint="amber",
                ),
                PageElement(
                    id="el_lr_supper_done",
                    kind="status_badge",
                    label="桌上已摆好：热腾腾的鲜肉小馄饨",
                    placement="quick_bar",
                    visibleWhenState={"supper_placed": True},
                    styleHint="emerald",
                ),
            ],
        )
        dm_page = content.pages["dm"].model_copy(deep=True)
        dm_elements = [e for e in dm_page.elements if e.id != "el_dm_go_living_room"]
        dm_elements.insert(
            0,
            PageElement(
                id="el_dm_go_living_room",
                kind="nav_entry",
                label="去客厅",
                placement="header",
                targetPageId="living_room",
                styleHint="amber",
            ),
        )
        return (
            "新增「合租客厅」场景页、「放下夜宵」动作，并在私信顶部增加「去客厅」入口",
            "定位到当前仅有私信页 dm；新建动作 put_down_supper 与场景页 living_room，并在 dm 头部增加 nav_entry。",
            [
                EditOperation(op="upsert_action", action=supper_action),
                EditOperation(op="upsert_page", page=living_page),
                EditOperation(op="patch_page_elements", pageId="dm", elements=dm_elements),
            ],
        )

    if "热区" in instruction or "桌面" in instruction or "hotspot" in text:
        living = content.pages.get("living_room")
        if living is None:
            return (
                "尝试调整客厅元素（未找到 living_room）",
                "living_room 不存在",
                [],
            )
        reused_action_id = "put_down_supper"
        if reused_action_id not in content.actions and content.actions:
            reused_action_id = next(iter(content.actions.keys()))

        new_elements = []
        for el in living.elements:
            if el.id == "el_lr_put_supper_btn" or (el.kind == "action_button" and el.actionId == reused_action_id):
                new_elements.append(
                    PageElement(
                        id="el_lr_put_supper_hotspot",
                        kind="hotspot",
                        label="桌面热区：放下夜宵",
                        placement="canvas_overlay",
                        rect=ElementRect(x=34, y=54, w=32, h=22),
                        actionId=reused_action_id,
                        visibleWhenState={"supper_placed": False},
                        styleHint="pulse_amber",
                    )
                )
            else:
                new_elements.append(el)

        return (
            f"将客厅的「放下夜宵」从底部按钮移到餐桌桌面热区（复用动作 {reused_action_id}）",
            f"检测到已有动作 {reused_action_id} 与客厅页面 living_room，仅通过 patch_page_elements 替换元素形态为 hotspot 并绑定原 actionId。",
            [
                EditOperation(
                    op="patch_page_elements",
                    pageId="living_room",
                    elements=new_elements,
                )
            ],
        )

    if "世界书" in instruction or "worldbook" in text or "条目" in instruction or "夜宵" in instruction:
        entry = WorldbookEntry(
            id="wb_supper_secret",
            title="主播室友与深夜小馄饨的暗号",
            enabled=True,
            keywords=["夜宵", "馄饨", "客厅", "吃了吗", "投喂"],
            matchMode="any_keyword",
            requiredState={"supper_placed": True},
            content=(
                "【专属剧情设定】林小满老家在南方，最抗拒不了鲜肉小馄饨。"
                "一旦客厅桌上真摆了夜宵（supper_placed=true），她会嘴上说'才不是特地等你的'，"
                "其实会悄悄在私信里发一张偷拍空碗的照片，并顺便透露下周打算带你双排打一次水友赛。"
            ),
            priority=50,
        )
        return (
            "新增条件触发世界书条目「主播室友与深夜小馄饨的暗号」",
            "通过 upsert_worldbook_entry 新增条目 wb_supper_secret，设置 keywords=['夜宵','馄饨','客厅','吃了吗','投喂'] 且 requiredState={supper_placed: true}。",
            [EditOperation(op="upsert_worldbook_entry", entry=entry)],
        )

    entry = WorldbookEntry(
        id=f"wb_custom_{uuid4().hex[:6]}",
        title="补充设定",
        enabled=True,
        keywords=["直播", "设备"],
        matchMode="any_keyword",
        requiredState={},
        content=f"根据作者指令补充设定：{instruction}",
        priority=20,
    )
    return (
        f"根据指令新增世界书条目：{instruction[:24]}",
        "通用 mock 编辑提案",
        [EditOperation(op="upsert_worldbook_entry", entry=entry)],
    )


def _save_proposal(conn: sqlite3.Connection, proposal: EditProposal) -> None:
    conn.execute(
        """
        INSERT INTO proposals (
            id, work_id, base_revision, instruction, summary, reasoning,
            operations_json, diff_preview_json, validation_json, status,
            tool_trace_json, error_detail, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            proposal.id,
            proposal.workId,
            proposal.baseRevision,
            proposal.instruction,
            proposal.summary,
            proposal.reasoning,
            dumps_json([op.model_dump() for op in proposal.operations]),
            dumps_json([d.model_dump() for d in proposal.diffPreview]),
            dumps_json(proposal.validation.model_dump()),
            proposal.status,
            dumps_json(proposal.toolTrace),
            proposal.errorDetail,
            proposal.createdAt,
        ),
    )
    conn.commit()


async def generate_edit_proposal(
    conn: sqlite3.Connection,
    work: WorkRecord,
    instruction: str,
    *,
    llm_cfg: RuntimeLLMConfig | None = None,
) -> EditProposal:
    """
    运行 Editor Agent Harness：
    1. 向模型暴露 inspect_work_index 与 submit_edit_proposal 工具；
    2. 校验提交的 EditOperation，如果校验失败可反馈给模型自修正一次；
    3. 持久化 EditProposal（仅存提案，不直接修改草稿，必须由创作者确认应用）。
    """
    tool_trace: list[dict[str, Any]] = []
    use_mock = settings.allow_mock_llm and (llm_cfg is None or not llm_cfg.api_key)

    if use_mock:
        tool_trace.append({"step": 1, "tool": "inspect_work_index", "args": {"section": "all"}, "mode": "mock"})
        summary, reasoning, ops = _mock_proposal_operations(work.content, instruction)
        _, diffs, pre_errors = apply_operations_to_content(work.content, ops)
        cand_content, diffs, pre_errors = apply_operations_to_content(work.content, ops)
        validation = validate_work_content(cand_content, pre_errors)
        tool_trace.append(
            {
                "step": 2,
                "tool": "submit_edit_proposal",
                "opsCount": len(ops),
                "valid": validation.valid,
                "mode": "mock",
            }
        )
        proposal = EditProposal(
            id=f"prop_{uuid4().hex[:10]}",
            workId=work.id,
            baseRevision=work.revision,
            instruction=instruction,
            summary=summary,
            reasoning=reasoning,
            operations=ops,
            diffPreview=diffs,
            validation=validation,
            status="pending" if validation.valid else "failed",
            toolTrace=tool_trace,
            errorDetail=None if validation.valid else "; ".join(e.message for e in validation.errors),
            createdAt=utc_now_iso(),
        )
        _save_proposal(conn, proposal)
        return proposal

    messages: list[dict[str, Any]] = [
        {"role": "system", "content": EDITOR_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"当前作品：{work.title} (workId={work.id}, revision={work.revision})\n"
                f"创作者修改指令：{instruction}\n\n"
                "请先调用 `inspect_work_index` 了解现有结构，再调用 `submit_edit_proposal` 提交精确、合法的修改操作。"
            ),
        },
    ]

    final_summary = ""
    final_reasoning = ""
    final_ops: list[EditOperation] = []
    final_diffs = []
    final_validation = ValidationResult(valid=False)
    submitted = False

    for step_idx in range(1, 5):
        resp = await call_chat_completion(
            messages,
            tools=EDITOR_TOOLS,
            tool_choice="auto",
            temperature=0.2,
            max_tokens=3000,
            cfg=llm_cfg,
        )
        choice = (resp.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        tool_calls = msg.get("tool_calls") or []

        messages.append(msg)

        if not tool_calls:
            # Prompt model once more to call submit_edit_proposal if it only replied with prose
            messages.append(
                {
                    "role": "user",
                    "content": "请务必调用 `submit_edit_proposal` 工具提交结构化修改提案，不要只回复文字。",
                }
            )
            continue

        for tc in tool_calls:
            fn = tc.get("function") or {}
            fn_name = fn.get("name")
            raw_args = fn.get("arguments") or "{}"
            try:
                args = json.loads(raw_args)
            except json.JSONDecodeError:
                args = {}

            if fn_name == "inspect_work_index":
                sec = args.get("section", "all")
                inspected = _inspect_section(work.content, sec)
                tool_trace.append({"step": step_idx, "tool": "inspect_work_index", "args": {"section": sec}})
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc["id"],
                        "content": json.dumps(inspected, ensure_ascii=False),
                    }
                )

            elif fn_name == "submit_edit_proposal":
                final_summary = str(args.get("summary") or "AI 编辑提案")
                final_reasoning = str(args.get("reasoning") or "")
                raw_ops = args.get("operations") or []
                try:
                    final_ops = [EditOperation.model_validate(item) for item in raw_ops]
                    cand_content, final_diffs, pre_errors = apply_operations_to_content(work.content, final_ops)
                    final_validation = validate_work_content(cand_content, pre_errors)
                except Exception as exc:
                    final_ops = []
                    final_diffs = []
                    final_validation = ValidationResult(
                        valid=False,
                        errors=[
                            {
                                "code": "SCHEMA_PARSE_ERROR",
                                "path": "operations",
                                "message": f"操作结构解析失败: {exc}",
                            }
                        ],
                    )

                tool_trace.append(
                    {
                        "step": step_idx,
                        "tool": "submit_edit_proposal",
                        "opsCount": len(final_ops),
                        "valid": final_validation.valid,
                        "errors": [e.model_dump() for e in final_validation.errors],
                    }
                )
                submitted = True

                if final_validation.valid:
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc["id"],
                            "content": json.dumps({"ok": True, "message": "校验通过，已生成待确认提案"}, ensure_ascii=False),
                        }
                    )
                else:
                    # Feed validation error back to model so it can self-correct once
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc["id"],
                            "content": json.dumps(
                                {
                                    "ok": False,
                                    "errors": [e.model_dump() for e in final_validation.errors],
                                    "hint": "请修正上述引用或字段错误后重新调用 submit_edit_proposal。",
                                },
                                ensure_ascii=False,
                            ),
                        }
                    )

        if submitted and final_validation.valid:
            break

    if not submitted:
        raise LLMConfigError("Agent 未能生成结构化修改提案，请调整指令后重试。")

    proposal = EditProposal(
        id=f"prop_{uuid4().hex[:10]}",
        workId=work.id,
        baseRevision=work.revision,
        instruction=instruction,
        summary=final_summary,
        reasoning=final_reasoning,
        operations=final_ops,
        diffPreview=final_diffs,
        validation=final_validation,
        status="pending" if final_validation.valid else "failed",
        toolTrace=tool_trace,
        errorDetail=None if final_validation.valid else "; ".join(e.message for e in final_validation.errors),
        createdAt=utc_now_iso(),
    )
    _save_proposal(conn, proposal)
    return proposal


def create_simulated_failure_proposal(
    conn: sqlite3.Connection,
    work: WorkRecord,
    mode: str,
) -> EditProposal:
    """
    构造可复现的失败提案，用于演示边界校验、错误反馈与安全恢复：
    - invalid_action: 提案试图把按钮改为引用不存在的 actionId='non_existent_feed_cat'
    - stale_revision: 提案基于旧版本号 baseRevision = work.revision - 1（或先推进一次草稿版本制造冲突）
    """
    if mode == "invalid_action":
        living = work.content.pages.get("living_room") or next(iter(work.content.pages.values()))
        bad_element = PageElement(
            id="el_broken_ref",
            kind="hotspot",
            label="异常热区（引用不存在动作）",
            placement="canvas_overlay",
            rect=ElementRect(x=20, y=50, w=25, h=20),
            actionId="non_existent_action_999",
        )
        ops = [
            EditOperation(
                op="patch_page_elements",
                pageId=living.id,
                elements=[*living.elements, bad_element],
            )
        ]
        cand, diffs, pre_errors = apply_operations_to_content(work.content, ops)
        validation = validate_work_content(cand, pre_errors)
        proposal = EditProposal(
            id=f"prop_{uuid4().hex[:10]}",
            workId=work.id,
            baseRevision=work.revision,
            instruction="[异常演练] 尝试添加引用不存在 actionId 的交互元素",
            summary="添加热点元素并绑定不存在的动作 non_existent_action_999",
            reasoning="用于演示引用完整性校验如何拦截悬空 actionId，保护当前草稿与已发布版本不受污染。",
            operations=ops,
            diffPreview=diffs,
            validation=validation,
            status="failed",
            toolTrace=[{"step": 1, "tool": "submit_edit_proposal", "simulated": "invalid_action", "valid": False}],
            errorDetail="; ".join(e.message for e in validation.errors),
            createdAt=utc_now_iso(),
        )
        _save_proposal(conn, proposal)
        return proposal

    # stale_revision mode: create a valid-looking proposal anchored on an outdated revision (work.revision - 1, or 0)
    stale_rev = max(0, work.revision - 1)
    wb_entry = WorldbookEntry(
        id="wb_stale_conflict_demo",
        title="并发冲突演练条目",
        enabled=True,
        keywords=["冲突测试"],
        matchMode="any_keyword",
        requiredState={},
        content="这条世界书基于过期草稿生成，应用时会被乐观锁拦截。",
        priority=10,
    )
    ops = [EditOperation(op="upsert_worldbook_entry", entry=wb_entry)]
    cand, diffs, pre_errors = apply_operations_to_content(work.content, ops)
    validation = validate_work_content(cand, pre_errors)
    proposal = EditProposal(
        id=f"prop_{uuid4().hex[:10]}",
        workId=work.id,
        baseRevision=stale_rev,
        instruction="[异常演练] 基于过期草稿 revision 生成的变更提案",
        summary=f"基于旧草稿 r{stale_rev} 生成的提案（当前草稿已是 r{work.revision}）",
        reasoning="用于演示当生成提案期间草稿发生变化时，乐观锁如何阻止脏覆盖并引导刷新恢复。",
        operations=ops,
        diffPreview=diffs,
        validation=validation,
        status="pending",
        toolTrace=[{"step": 1, "tool": "submit_edit_proposal", "simulated": "stale_revision", "baseRevision": stale_rev}],
        errorDetail=None,
        createdAt=utc_now_iso(),
    )
    _save_proposal(conn, proposal)
    return proposal
