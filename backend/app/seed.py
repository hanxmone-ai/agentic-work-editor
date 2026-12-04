from __future__ import annotations

import sqlite3
from uuid import uuid4

from .db import dumps_json, utc_now_iso
from .schemas import (
    ActionDef,
    CharacterDef,
    ElementRect,
    OpeningDef,
    PageDef,
    PageElement,
    PageTheme,
    SceneSpec,
    SceneZone,
    WorkContent,
    WorldbookEntry,
)

DEFAULT_WORK_ID = "work_roommate_streamer"


def build_initial_streamer_work() -> WorkContent:
    """v1 初始可玩作品：《我的合租室友是主播》（仅包含私信页与基础世界书）"""
    return WorkContent(
        title="我的合租室友是主播",
        themeSummary="深夜合租日常：隔壁房间正在直播的人气女主播室友林小满，在私信里和你有着不同于直播间的另一面。",
        character=CharacterDef(
            name="林小满",
            handle="@小满今天不熬夜",
            avatarLabel="满",
            persona=(
                "23岁，刚签约不久的深夜游戏/杂谈女主播，性格外冷内热、嘴硬心软。"
                "在直播间里元气满满、很会接梗，私底下其实有些迷糊、容易熬夜饿肚子，"
                "对同住一个屋檐下的合租室友（玩家）信任度很高，常在私信里吐槽直播间奇葩弹幕或偷偷求投喂。"
            ),
            speakingStyle="自然口语化、带一点俏皮吐槽与合租室友间的熟稔感，回复简短有生活气息（2-4句为主），不使用生硬客服腔。",
            roommateRelation="合租半年的室友（主卧住主播，次卧住玩家，共用客厅与餐桌）",
            streamTopic="深夜杂谈 + 恐怖游戏实况",
        ),
        opening=OpeningDef(
            initialPageId="dm",
            initialMessage=(
                "（微信私信震动了一下）\n"
                "林小满：救命，刚下播脖子快断了…外面好黑，你睡了吗？"
                "我刚才隐约听到门口有动静，是不是你点外卖回来了？"
            ),
            initialState={
                "location": "dm",
                "supper_placed": False,
                "supper_item": "",
                "roommate_mood": "hungry",
                "affection": 20,
            },
        ),
        actions={},
        pages={
            "dm": PageDef(
                id="dm",
                title="私信 · 林小满",
                layoutType="chat",
                subtitle="合租室友 · 刚下播",
                theme=PageTheme(
                    variant="dm_midnight",
                    accentColor="#fb7185",
                    headerBadge="在线 · 刚下播",
                ),
                sceneSpec=None,
                elements=[
                    PageElement(
                        id="el_dm_status_mood",
                        kind="status_badge",
                        label="室友状态：刚下播有点饿",
                        placement="quick_bar",
                        visibleWhenState={"supper_placed": False},
                        styleHint="amber",
                    ),
                ],
            )
        },
        worldbook=[
            WorldbookEntry(
                id="wb_house_rules",
                title="合租公约与深夜作息",
                enabled=True,
                keywords=["房租", "水电", "门禁", "作息", "隔音", "邻居"],
                matchMode="any_keyword",
                requiredState={},
                content=(
                    "【合租背景】你们合租在老小区两居室，客厅公用。"
                    "房间隔音一般，晚上十一点后走动和说话会尽量轻声。"
                    "林小满每次下播后都习惯先喝点热汤再回房，但经常忘记自己没买吃的。"
                ),
                priority=10,
            )
        ],
    )


def build_ui_modified_streamer_work() -> WorkContent:
    """v2 界面修改版（客厅按钮版）：新增客厅场景、去客厅入口与完整状态同步动作 put_down_supper"""
    content = build_initial_streamer_work()
    content.actions["put_down_supper"] = ActionDef(
        id="put_down_supper",
        name="放下夜宵",
        description="把刚带回来的热夜宵放到客厅餐桌上，同步更新游玩状态并写入场景事件。",
        requiresState={},
        stateEffects={
            "supper_placed": True,
            "supper_item": "热腾腾的鲜肉小馄饨",
            "roommate_mood": "happy_surprised",
        },
        eventMessage="你把热腾腾的鲜肉小馄饨放在客厅桌上，热气慢慢散开。隔壁房间的门缝透出一点光。",
        feedbackToast="操作完成",
        onceOnly=False,
    )
    content.pages["dm"].elements.append(
        PageElement(
            id="el_dm_nav_living_room",
            kind="nav_entry",
            label="去客厅",
            placement="footer",
            targetPageId="living_room",
            styleHint="amber",
        )
    )
    content.pages["living_room"] = PageDef(
        id="living_room",
        title="客厅 · 深夜",
        layoutType="scene",
        subtitle="共用客厅 · 只开着一盏小灯",
        theme=PageTheme(
            variant="living_warm",
            accentColor="#f59e0b",
            headerBadge="客厅场景",
        ),
        sceneSpec=SceneSpec(
            sceneKey="living_room",
            caption="深夜的客厅暖灯亮着，餐桌目前还空着。",
            ambientNote="台灯暖光 · 主卧门缝透出微弱亮光",
            zones=[
                SceneZone(id="zone_sofa", label="布艺沙发", kind="sofa", x=8, y=42, w=24, h=28),
                SceneZone(id="zone_table", label="合租餐桌", kind="table", x=34, y=54, w=32, h=22),
                SceneZone(id="zone_stream", label="主卧直播门", kind="stream_desk", x=72, y=24, w=22, h=42),
            ],
        ),
        elements=[
            PageElement(
                id="el_lr_supper_button",
                kind="action_button",
                label="放下夜宵",
                placement="footer",
                actionId="put_down_supper",
                visibleWhenState={"supper_placed": False},
                styleHint="amber",
            ),
            PageElement(
                id="el_lr_back_to_dm",
                kind="nav_entry",
                label="回私信",
                placement="footer",
                targetPageId="dm",
            ),
        ],
    )
    return content


def build_final_streamer_work() -> WorkContent:
    """v3 最终版（桌面热区复用动作 + 条件触发世界书）"""
    content = build_ui_modified_streamer_work()
    living_room = content.pages["living_room"]
    living_room.elements = [
        PageElement(
            id="el_lr_supper_button",
            kind="hotspot",
            label="放下夜宵",
            placement="canvas_overlay",
            rect=ElementRect(x=34.0, y=54.0, w=32.0, h=22.0),
            actionId="put_down_supper",
            visibleWhenState={"supper_placed": False},
            styleHint="pulse_amber",
        ),
        PageElement(
            id="el_lr_back_to_dm",
            kind="nav_entry",
            label="回私信",
            placement="footer",
            targetPageId="dm",
        ),
    ]
    content.worldbook.append(
        WorldbookEntry(
            id="wb_midnight_wonton_code",
            title="主播室友与深夜小馄饨的暗号",
            enabled=True,
            keywords=["夜宵", "馄饨", "客厅", "投喂"],
            matchMode="any_keyword",
            requiredState={"supper_placed": True},
            content=(
                "【隐藏设定 · 深夜小馄饨的暗号】林小满嘴上永远不承认自己饿：她会先皱眉说「谁要吃这个啊，我下播前刚吃过」，"
                "然后一边念叨「浪费粮食不好」一边把碗端到沙发角落，背对着你小口小口吃完，连汤都喝干净。\n"
                "【偷拍空碗】吃完后她会假装去洗自己的杯子，趁你不注意用手机拍下那只空碗，配文只写「今日份热量超标（被迫）」，"
                "发在只有几个老粉的小号动态里，从不让你看见。\n"
                "【约双排】收拾完她会把手机往你面前一递，语气很随意：「下周水友赛缺个人，我缺个车头，你反正也没事，到时候陪我双排两把。」"
            ),
            priority=50,
        )
    )
    return content


def ensure_seed_data(conn: sqlite3.Connection) -> None:
    row = conn.execute("SELECT id FROM works WHERE id = ?", (DEFAULT_WORK_ID,)).fetchone()
    if row is not None:
        return

    now = utc_now_iso()
    v1_content = build_initial_streamer_work()
    v2_content = build_ui_modified_streamer_work()
    v3_content = build_final_streamer_work()

    v1_json = dumps_json(v1_content.model_dump())
    v2_json = dumps_json(v2_content.model_dump())
    v3_json = dumps_json(v3_content.model_dump())

    # 默认草稿直接载入最终版（r4），方便评审者打开后立即定位页面或世界书继续编辑
    conn.execute(
        """
        INSERT INTO works (id, title, revision, content_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (DEFAULT_WORK_ID, v3_content.title, 4, v3_json, now, now),
    )

    snapshots = [
        (f"snap_{uuid4().hex[:10]}", DEFAULT_WORK_ID, 1, "v1 · 初始版（私信原型）", 1, v1_json, now),
        (f"snap_{uuid4().hex[:10]}", DEFAULT_WORK_ID, 2, "v2 · 界面修改版（客厅按钮）", 2, v2_json, now),
        (f"snap_{uuid4().hex[:10]}", DEFAULT_WORK_ID, 3, "v3 · 最终版（热区+条件世界书）", 4, v3_json, now),
    ]
    conn.executemany(
        """
        INSERT INTO snapshots (id, work_id, version_number, label, source_revision, content_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        snapshots,
    )
    conn.commit()
