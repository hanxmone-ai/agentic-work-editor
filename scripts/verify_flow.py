"""
端到端接口验证脚本：验证从 v1 初始版 -> 客厅界面改造 -> 桌面热区复用动作 -> 世界书条件命中 -> 异常校验/恢复的全流程。
默认连接 http://127.0.0.1:8000（可通过 API_BASE 环境变量覆盖）。
"""
from __future__ import annotations

import os
import sys
import httpx

API_BASE = os.environ.get("API_BASE", "http://127.0.0.1:8000").rstrip("/")


def main() -> None:
    client = httpx.Client(base_url=API_BASE, timeout=60.0)
    health = client.get("/api/health").json()
    assert health.get("ok") is True, f"Health check failed: {health}"

    work = client.post(
        "/api/works",
        json={"title": "verify_flow 自动化验证作品", "template": "streamer"},
    ).json()
    work_id = work["id"]
    print(f"[1] 创建测试作品: {work_id} (r{work['revision']})")

    # 1a: 新增客厅
    p1 = client.post(
        f"/api/works/{work_id}/proposals",
        json={"instruction": "增加一个可交互的客厅，有放下夜宵按钮，并在私信页增加去客厅入口"},
    )
    if p1.status_code != 200:
        print(f"生成提案失败 ({p1.status_code}): {p1.text}")
        sys.exit(1)
    prop1 = p1.json()
    assert prop1["validation"]["valid"], prop1
    client.post(f"/api/works/{work_id}/proposals/{prop1['id']}/apply").raise_for_status()
    print("[2] 已应用：新增客厅与放下夜宵按钮")

    # 1b: 按钮移至桌面热区
    prop2 = client.post(
        f"/api/works/{work_id}/proposals",
        json={"instruction": "把放下夜宵从按钮移到桌面热区，复用已有动作"},
    ).json()
    assert prop2["validation"]["valid"], prop2
    applied2 = client.post(f"/api/works/{work_id}/proposals/{prop2['id']}/apply").json()
    assert len(applied2["work"]["content"]["actions"]) == 1, "应当复用原有动作而非新建"
    snap_v2 = client.post(
        f"/api/works/{work_id}/snapshots",
        json={"label": "v2 · 界面修改版"},
    ).json()
    print(f"[3] 已发布界面修改版: {snap_v2['id']}")

    # 2: 世界书
    prop3 = client.post(
        f"/api/works/{work_id}/proposals",
        json={"instruction": "新增世界书条目：放下夜宵后且输入提到夜宵或馄饨时触发"},
    ).json()
    assert prop3["validation"]["valid"], prop3
    client.post(f"/api/works/{work_id}/proposals/{prop3['id']}/apply").raise_for_status()
    snap_v3 = client.post(
        f"/api/works/{work_id}/snapshots",
        json={"label": "v3 · 最终版"},
    ).json()
    print(f"[4] 已发布最终版: {snap_v3['id']}")

    # 失败演练
    bad = client.post(
        f"/api/works/{work_id}/proposals/simulate-failure",
        json={"mode": "invalid_action"},
    ).json()
    assert bad["validation"]["valid"] is False
    assert client.post(f"/api/works/{work_id}/proposals/{bad['id']}/apply").status_code == 422
    print("[5] 已验证：引用不存在动作被拦截 (422)")

    # 试玩 v3：私信 -> 客厅 -> 放下夜宵 -> 私信 -> 未命中 -> 命中
    sess = client.post("/api/sessions", json={"workId": work_id, "snapshotId": snap_v3["id"]}).json()
    sid = sess["id"]
    client.post(f"/api/sessions/{sid}/navigate", json={"targetPageId": "living_room"}).raise_for_status()
    act = client.post(f"/api/sessions/{sid}/action", json={"actionId": "put_down_supper"}).json()
    assert act["session"]["playState"]["supper_placed"] is True
    client.post(f"/api/sessions/{sid}/navigate", json={"targetPageId": "dm"}).raise_for_status()

    miss = client.post(f"/api/sessions/{sid}/chat", json={"message": "今天外面好冷啊"}).json()
    print(f"[6] 未命中测试：injectedWorldbookIds={miss['context']['injectedWorldbookIds']}")
    hit = client.post(f"/api/sessions/{sid}/chat", json={"message": "我在客厅放了夜宵小馄饨，趁热吃"}).json()
    print(f"[7] 命中测试：injectedWorldbookIds={hit['context']['injectedWorldbookIds']}")
    assert len(hit["context"]["injectedWorldbookIds"]) >= 1
    print("✅ 全链路端到端验证通过！")


if __name__ == "__main__":
    main()
