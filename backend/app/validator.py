from __future__ import annotations

import copy
from typing import Any

from .schemas import (
    DiffItem,
    EditOperation,
    ValidationErrorItem,
    ValidationResult,
    WorkContent,
)


def apply_operations_to_content(
    base_content: WorkContent, operations: list[EditOperation]
) -> tuple[WorkContent, list[DiffItem], list[ValidationErrorItem]]:
    """
    在内存副本上应用一组 EditOperation，同时生成人类可读 DiffPreview 和结构级前置错误。
    不会修改传入的 base_content。
    """
    next_data = copy.deepcopy(base_content)
    diffs: list[DiffItem] = []
    pre_errors: list[ValidationErrorItem] = []

    for idx, op in enumerate(operations):
        prefix = f"operations[{idx}]"
        if op.op == "upsert_action":
            if op.action is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="MISSING_PAYLOAD",
                        path=f"{prefix}.action",
                        message="upsert_action 缺少 action 对象",
                    )
                )
                continue
            existed = next_data.actions.get(op.action.id)
            next_data.actions[op.action.id] = op.action
            diffs.append(
                DiffItem(
                    targetType="action",
                    targetId=op.action.id,
                    changeType="modified" if existed else "added",
                    summary=f"{'更新' if existed else '新增'}动作「{op.action.name}」({op.action.id})",
                    before=existed.model_dump() if existed else None,
                    after=op.action.model_dump(),
                )
            )

        elif op.op == "delete_action":
            aid = op.actionId or ""
            existed = next_data.actions.pop(aid, None)
            if existed is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="ACTION_NOT_FOUND",
                        path=f"{prefix}.actionId",
                        message=f"待删除的动作 '{aid}' 不存在",
                    )
                )
            else:
                diffs.append(
                    DiffItem(
                        targetType="action",
                        targetId=aid,
                        changeType="deleted",
                        summary=f"删除动作「{existed.name}」({aid})",
                        before=existed.model_dump(),
                        after=None,
                    )
                )

        elif op.op == "upsert_page":
            if op.page is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="MISSING_PAYLOAD",
                        path=f"{prefix}.page",
                        message="upsert_page 缺少 page 对象",
                    )
                )
                continue
            existed = next_data.pages.get(op.page.id)
            next_data.pages[op.page.id] = op.page
            diffs.append(
                DiffItem(
                    targetType="page",
                    targetId=op.page.id,
                    changeType="modified" if existed else "added",
                    summary=f"{'更新' if existed else '新增'}页面「{op.page.title}」({op.page.id}, 布局={op.page.layoutType})",
                    before=existed.model_dump() if existed else None,
                    after=op.page.model_dump(),
                )
            )

        elif op.op == "patch_page_elements":
            pid = op.pageId or ""
            page = next_data.pages.get(pid)
            if page is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="PAGE_NOT_FOUND",
                        path=f"{prefix}.pageId",
                        message=f"页面 '{pid}' 不存在，无法局部更新元素",
                    )
                )
                continue
            if op.elements is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="MISSING_PAYLOAD",
                        path=f"{prefix}.elements",
                        message="patch_page_elements 缺少 elements 列表",
                    )
                )
                continue
            before_els = [e.model_dump() for e in page.elements]
            page.elements = op.elements
            diffs.append(
                DiffItem(
                    targetType="page",
                    targetId=pid,
                    changeType="modified",
                    summary=f"局部调整页面「{page.title}」({pid}) 的交互元素（共 {len(op.elements)} 项）",
                    before=before_els,
                    after=[e.model_dump() for e in op.elements],
                )
            )

        elif op.op == "delete_page":
            pid = op.pageId or ""
            existed = next_data.pages.pop(pid, None)
            if existed is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="PAGE_NOT_FOUND",
                        path=f"{prefix}.pageId",
                        message=f"待删除的页面 '{pid}' 不存在",
                    )
                )
            else:
                diffs.append(
                    DiffItem(
                        targetType="page",
                        targetId=pid,
                        changeType="deleted",
                        summary=f"删除页面「{existed.title}」({pid})",
                        before=existed.model_dump(),
                        after=None,
                    )
                )

        elif op.op == "upsert_worldbook_entry":
            if op.entry is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="MISSING_PAYLOAD",
                        path=f"{prefix}.entry",
                        message="upsert_worldbook_entry 缺少 entry 对象",
                    )
                )
                continue
            existing_idx = next(
                (i for i, item in enumerate(next_data.worldbook) if item.id == op.entry.id),
                None,
            )
            if existing_idx is not None:
                before_item = next_data.worldbook[existing_idx]
                next_data.worldbook[existing_idx] = op.entry
                diffs.append(
                    DiffItem(
                        targetType="worldbook",
                        targetId=op.entry.id,
                        changeType="modified",
                        summary=f"修改世界书条目「{op.entry.title}」({op.entry.id})",
                        before=before_item.model_dump(),
                        after=op.entry.model_dump(),
                    )
                )
            else:
                next_data.worldbook.append(op.entry)
                diffs.append(
                    DiffItem(
                        targetType="worldbook",
                        targetId=op.entry.id,
                        changeType="added",
                        summary=f"新增世界书条目「{op.entry.title}」({op.entry.id})",
                        before=None,
                        after=op.entry.model_dump(),
                    )
                )

        elif op.op == "delete_worldbook_entry":
            eid = op.entryId or ""
            existing_idx = next(
                (i for i, item in enumerate(next_data.worldbook) if item.id == eid),
                None,
            )
            if existing_idx is None:
                pre_errors.append(
                    ValidationErrorItem(
                        code="WORLDBOOK_NOT_FOUND",
                        path=f"{prefix}.entryId",
                        message=f"世界书条目 '{eid}' 不存在",
                    )
                )
            else:
                removed = next_data.worldbook.pop(existing_idx)
                diffs.append(
                    DiffItem(
                        targetType="worldbook",
                        targetId=eid,
                        changeType="deleted",
                        summary=f"删除世界书条目「{removed.title}」({eid})",
                        before=removed.model_dump(),
                        after=None,
                    )
                )

        elif op.op == "update_character":
            patch = op.patch or {}
            before_char = next_data.character.model_dump()
            merged = {**before_char, **patch}
            next_data.character = next_data.character.model_validate(merged)
            diffs.append(
                DiffItem(
                    targetType="character",
                    targetId="character",
                    changeType="modified",
                    summary=f"更新角色设定字段：{', '.join(patch.keys())}",
                    before=before_char,
                    after=next_data.character.model_dump(),
                )
            )

        elif op.op == "update_opening":
            patch = op.patch or {}
            before_open = next_data.opening.model_dump()
            merged = {**before_open, **patch}
            next_data.opening = next_data.opening.model_validate(merged)
            diffs.append(
                DiffItem(
                    targetType="opening",
                    targetId="opening",
                    changeType="modified",
                    summary=f"更新开场与初始状态：{', '.join(patch.keys())}",
                    before=before_open,
                    after=next_data.opening.model_dump(),
                )
            )

    return next_data, diffs, pre_errors


def validate_work_content(
    content: WorkContent, extra_errors: list[ValidationErrorItem] | None = None
) -> ValidationResult:
    """
    校验作品 Schema 的引用完整性、交互热区合法性与世界书条件完备性。
    """
    errors: list[ValidationErrorItem] = list(extra_errors or [])
    warnings: list[str] = []

    # 1. initialPageId 必须存在
    if content.opening.initialPageId not in content.pages:
        errors.append(
            ValidationErrorItem(
                code="INVALID_INITIAL_PAGE",
                path="opening.initialPageId",
                message=f"初始页面 '{content.opening.initialPageId}' 不存在于 pages 中（当前页面: {list(content.pages.keys())}）",
            )
        )

    # 2. 检查每个页面元素的引用完整性
    for pid, page in content.pages.items():
        seen_el_ids: set[str] = set()
        for idx, el in enumerate(page.elements):
            el_path = f"pages.{pid}.elements[{idx}]"
            if el.id in seen_el_ids:
                errors.append(
                    ValidationErrorItem(
                        code="DUPLICATE_ELEMENT_ID",
                        path=f"{el_path}.id",
                        message=f"页面 '{pid}' 内存在重复元素 ID '{el.id}'",
                    )
                )
            seen_el_ids.add(el.id)

            if el.kind == "nav_entry":
                if not el.targetPageId or el.targetPageId not in content.pages:
                    errors.append(
                        ValidationErrorItem(
                            code="INVALID_TARGET_PAGE",
                            path=f"{el_path}.targetPageId",
                            message=f"导航入口「{el.label}」引用的目标页面 '{el.targetPageId}' 不存在（可用页面: {list(content.pages.keys())}）",
                        )
                    )

            elif el.kind in ("action_button", "hotspot"):
                if not el.actionId or el.actionId not in content.actions:
                    errors.append(
                        ValidationErrorItem(
                            code="INVALID_ACTION_REF",
                            path=f"{el_path}.actionId",
                            message=f"交互元素「{el.label}」引用了不存在的动作 '{el.actionId}'（可用动作: {list(content.actions.keys())}）",
                        )
                    )
                if el.kind == "hotspot" and el.rect is None:
                    errors.append(
                        ValidationErrorItem(
                            code="MISSING_HOTSPOT_RECT",
                            path=f"{el_path}.rect",
                            message=f"热区元素「{el.label}」必须提供百分比坐标 rect (x, y, w, h)",
                        )
                    )

    # 3. 检查世界书条目条件
    for idx, wb in enumerate(content.worldbook):
        if wb.requiredPageId and wb.requiredPageId not in content.pages:
            errors.append(
                ValidationErrorItem(
                    code="INVALID_WORLDBOOK_PAGE",
                    path=f"worldbook[{idx}].requiredPageId",
                    message=f"世界书「{wb.title}」限定的页面 '{wb.requiredPageId}' 不存在",
                )
            )
        if wb.matchMode != "always" and not wb.keywords and not wb.requiredState:
            warnings.append(
                f"世界书「{wb.title}」({wb.id}) 的触发关键词和状态条件均为空，将永远不会被触发。"
            )

    return ValidationResult(valid=len(errors) == 0, errors=errors, warnings=warnings)
