from __future__ import annotations

from app.schemas import (
    ActionDef,
    EditOperation,
    ElementRect,
    PageElement,
)
from app.seed import build_initial_streamer_work
from app.validator import apply_operations_to_content, validate_work_content


def test_initial_seed_work_is_valid():
    work = build_initial_streamer_work()
    res = validate_work_content(work)
    assert res.valid is True
    assert res.errors == []
    assert "dm" in work.pages


def test_invalid_action_reference_is_rejected():
    work = build_initial_streamer_work()
    dm = work.pages["dm"]
    broken_el = PageElement(
        id="el_broken",
        kind="hotspot",
        label="坏热区",
        placement="canvas_overlay",
        rect=ElementRect(x=10, y=10, w=20, h=20),
        actionId="does_not_exist",
    )
    cand, diffs, pre_errors = apply_operations_to_content(
        work,
        [EditOperation(op="patch_page_elements", pageId="dm", elements=[*dm.elements, broken_el])],
    )
    res = validate_work_content(cand, pre_errors)
    assert res.valid is False
    assert any(e.code == "INVALID_ACTION_REF" for e in res.errors)
    # Base work remains unchanged
    assert all(e.id != "el_broken" for e in work.pages["dm"].elements)


def test_invalid_nav_target_is_rejected():
    work = build_initial_streamer_work()
    dm = work.pages["dm"]
    broken_nav = PageElement(
        id="el_bad_nav",
        kind="nav_entry",
        label="去不存在房间",
        placement="header",
        targetPageId="missing_room",
    )
    cand, _, pre_errors = apply_operations_to_content(
        work,
        [EditOperation(op="patch_page_elements", pageId="dm", elements=[*dm.elements, broken_nav])],
    )
    res = validate_work_content(cand, pre_errors)
    assert res.valid is False
    assert any(e.code == "INVALID_TARGET_PAGE" for e in res.errors)


def test_cannot_delete_action_still_referenced_by_page():
    work = build_initial_streamer_work()
    act = ActionDef(
        id="put_down_supper",
        name="放下夜宵",
        stateEffects={"supper_placed": True},
        eventMessage="放下了夜宵",
    )
    dm = work.pages["dm"]
    btn = PageElement(
        id="el_supper",
        kind="action_button",
        label="放下夜宵",
        placement="quick_bar",
        actionId="put_down_supper",
    )
    with_action, _, _ = apply_operations_to_content(
        work,
        [
            EditOperation(op="upsert_action", action=act),
            EditOperation(op="patch_page_elements", pageId="dm", elements=[*dm.elements, btn]),
        ],
    )
    assert validate_work_content(with_action).valid is True

    after_del, _, pre_errors = apply_operations_to_content(
        with_action,
        [EditOperation(op="delete_action", actionId="put_down_supper")],
    )
    res = validate_work_content(after_del, pre_errors)
    assert res.valid is False
    assert any(e.code == "INVALID_ACTION_REF" for e in res.errors)
