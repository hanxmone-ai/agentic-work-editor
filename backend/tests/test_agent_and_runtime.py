from __future__ import annotations

from pathlib import Path
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_default_seed_has_playable_v1_v2_v3_snapshots(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", str(tmp_path / "seed_check.db"))
    monkeypatch.setattr(settings, "allow_mock_llm", True)
    monkeypatch.setattr(settings, "deepseek_api_key", "")

    with TestClient(app) as client:
        works = client.get("/api/works").json()
        assert len(works) == 1
        work = works[0]
        work_id = work["id"]
        assert "living_room" in work["content"]["pages"]
        assert any(w["id"] == "wb_midnight_wonton_code" for w in work["content"]["worldbook"])

        snaps = client.get(f"/api/works/{work_id}/snapshots").json()
        assert [s["versionNumber"] for s in snaps] == [1, 2, 3]
        snap_v1, snap_v2, snap_v3 = snaps

        # v1: only dm page
        assert set(snap_v1["content"]["pages"].keys()) == {"dm"}

        # v2: living_room with action_button AND working stateEffects
        v2_elements = snap_v2["content"]["pages"]["living_room"]["elements"]
        assert any(e["kind"] == "action_button" and e["actionId"] == "put_down_supper" for e in v2_elements)
        sess_v2 = client.post("/api/sessions", json={"workId": work_id, "snapshotId": snap_v2["id"]}).json()
        client.post(f"/api/sessions/{sess_v2['id']}/navigate", json={"targetPageId": "living_room"}).raise_for_status()
        act_v2 = client.post(f"/api/sessions/{sess_v2['id']}/action", json={"actionId": "put_down_supper"}).json()
        assert act_v2["session"]["playState"]["supper_placed"] is True
        assert act_v2["session"]["playState"]["roommate_mood"] == "happy_surprised"

        # v3: living_room with desktop hotspot reusing put_down_supper + conditional worldbook
        v3_elements = snap_v3["content"]["pages"]["living_room"]["elements"]
        assert any(e["kind"] == "hotspot" and e["actionId"] == "put_down_supper" for e in v3_elements)
        assert len(snap_v3["content"]["actions"]) == 1
        sess_v3 = client.post("/api/sessions", json={"workId": work_id, "snapshotId": snap_v3["id"]}).json()
        client.post(f"/api/sessions/{sess_v3['id']}/navigate", json={"targetPageId": "living_room"}).raise_for_status()
        client.post(f"/api/sessions/{sess_v3['id']}/action", json={"actionId": "put_down_supper"}).raise_for_status()
        client.post(f"/api/sessions/{sess_v3['id']}/navigate", json={"targetPageId": "dm"}).raise_for_status()
        hit_v3 = client.post(
            f"/api/sessions/{sess_v3['id']}/chat",
            json={"message": "我在客厅放了夜宵小馄饨"},
        ).json()
        assert "wb_midnight_wonton_code" in hit_v3["context"]["injectedWorldbookIds"]


def test_full_agentic_editing_and_runtime_flow(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", str(tmp_path / "test_editor.db"))
    monkeypatch.setattr(settings, "allow_mock_llm", True)
    monkeypatch.setattr(settings, "deepseek_api_key", "")

    with TestClient(app) as client:
        created = client.post(
            "/api/works",
            json={"title": "从零演进测试作品", "template": "streamer"},
        ).json()
        work_id = created["id"]
        assert created["revision"] == 1

        snaps_v1 = client.get(f"/api/works/{work_id}/snapshots").json()
        assert len(snaps_v1) == 1
        snap_v1_id = snaps_v1[0]["id"]

        # Step 1a: AI adds living_room + put_down_supper + nav entry on dm
        prop1 = client.post(
            f"/api/works/{work_id}/proposals",
            json={"instruction": "增加一个可交互的客厅，有放下夜宵按钮，并在私信页加一个去客厅的入口"},
        ).json()
        assert prop1["validation"]["valid"] is True
        applied1 = client.post(f"/api/works/{work_id}/proposals/{prop1['id']}/apply").json()
        assert applied1["work"]["revision"] == 2
        assert "living_room" in applied1["work"]["content"]["pages"]
        assert "put_down_supper" in applied1["work"]["content"]["actions"]

        # Step 1b: Localized edit - move button to desktop hotspot reusing put_down_supper!
        prop2 = client.post(
            f"/api/works/{work_id}/proposals",
            json={"instruction": "把放下夜宵从按钮移到桌面热区"},
        ).json()
        assert prop2["validation"]["valid"] is True
        applied2 = client.post(f"/api/works/{work_id}/proposals/{prop2['id']}/apply").json()
        assert applied2["work"]["revision"] == 3
        living_els = applied2["work"]["content"]["pages"]["living_room"]["elements"]
        hotspots = [e for e in living_els if e["kind"] == "hotspot"]
        assert len(hotspots) == 1
        assert hotspots[0]["actionId"] == "put_down_supper"
        assert len(applied2["work"]["content"]["actions"]) == 1  # Reused, not duplicated!

        snap_v2 = client.post(
            f"/api/works/{work_id}/snapshots",
            json={"label": "v2 · 界面修改版（客厅热区）"},
        ).json()
        assert snap_v2["versionNumber"] == 2

        # Step 2: AI adds conditional worldbook entry
        prop3 = client.post(
            f"/api/works/{work_id}/proposals",
            json={"instruction": "新增一条关于夜宵小馄饨暗号的世界书条目，设置关键词和状态触发条件"},
        ).json()
        assert prop3["validation"]["valid"] is True
        applied3 = client.post(f"/api/works/{work_id}/proposals/{prop3['id']}/apply").json()
        assert applied3["work"]["revision"] == 4
        assert len(applied3["work"]["content"]["worldbook"]) == 2

        snap_v3 = client.post(
            f"/api/works/{work_id}/snapshots",
            json={"label": "v3 · 最终版（界面+世界书）"},
        ).json()
        assert snap_v3["versionNumber"] == 3

        # Failure mode 1: Invalid action reference
        bad_prop = client.post(
            f"/api/works/{work_id}/proposals/simulate-failure",
            json={"mode": "invalid_action"},
        ).json()
        assert bad_prop["validation"]["valid"] is False
        res_bad = client.post(f"/api/works/{work_id}/proposals/{bad_prop['id']}/apply")
        assert res_bad.status_code == 422

        # Failure mode 2: Stale revision conflict
        stale_prop = client.post(
            f"/api/works/{work_id}/proposals/simulate-failure",
            json={"mode": "stale_revision"},
        ).json()
        res_stale = client.post(f"/api/works/{work_id}/proposals/{stale_prop['id']}/apply")
        assert res_stale.status_code == 409

        # Ensure v1 snapshot is still playable and unaffected!
        sess_v1 = client.post("/api/sessions", json={"workId": work_id, "snapshotId": snap_v1_id}).json()
        assert sess_v1["currentPageId"] == "dm"
        assert "living_room" not in [el.get("targetPageId") for el in snaps_v1[0]["content"]["pages"]["dm"]["elements"]]

        # Play v3 end-to-end: dm -> living_room -> put_down_supper -> dm -> miss input -> hit input
        sess_v3 = client.post("/api/sessions", json={"workId": work_id, "snapshotId": snap_v3["id"]}).json()
        sess_id = sess_v3["id"]

        nav1 = client.post(f"/api/sessions/{sess_id}/navigate", json={"targetPageId": "living_room"}).json()
        assert nav1["currentPageId"] == "living_room"

        act_res = client.post(f"/api/sessions/{sess_id}/action", json={"actionId": "put_down_supper"}).json()
        assert act_res["session"]["playState"]["supper_placed"] is True
        assert any(m["role"] == "event" for m in act_res["session"]["history"])

        nav2 = client.post(f"/api/sessions/{sess_id}/navigate", json={"targetPageId": "dm"}).json()
        assert nav2["currentPageId"] == "dm"

        # MISS input (neither house_rules nor supper_secret keywords)
        turn_miss = client.post(
            f"/api/sessions/{sess_id}/chat",
            json={"message": "今天天气怎么样呀？"},
        ).json()
        assert turn_miss["context"]["injectedWorldbookIds"] == []
        assert all(t["matched"] is False for t in turn_miss["context"]["worldbookTrace"])

        # HIT input (matches wb_supper_secret because supper_placed=True and keyword '夜宵'/'馄饨')
        turn_hit = client.post(
            f"/api/sessions/{sess_id}/chat",
            json={"message": "我去客厅放了夜宵小馄饨，你快去尝尝！"},
        ).json()
        assert "wb_supper_secret" in turn_hit["context"]["injectedWorldbookIds"]
        assert turn_hit["context"]["playStateSnapshot"]["supper_placed"] is True
