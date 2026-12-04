# Agentic 作品编辑器 · 架构说明

## 1. 核心数据模型与职责边界

系统将**创作态（Editor Draft）**、**Agent 编辑链路（Agent Harness）**与**游玩运行时（Player Runtime）**拆分为相互隔离的三层，各自管理明确的数据边界：

| 数据域 | 所属模块 | 存储表 / 对象 | 职责与访问权限 |
|---|---|---|---|
| **作品定义（草稿）** | 作品编辑器 (`WorkDraft`) | `works` (`revision`, `content_json`) | 包含 `character`、`opening`、`actions`、`pages`、`worldbook`。受乐观锁 `revision` 保护，仅在创作者手动保存或批准 Proposal 时递增。 |
| **变更提案** | Agent Harness | `proposals` (`base_revision`, `operations_json`, `validation_json`) | 仅描述“拟进行的原子操作 + Diff + 校验结果”，**永远不直接写库**。 |
| **可玩版本快照** | 版本仓储 | `snapshots` (`version_number`, `label`, `content_json`) | 不可变快照（如 `v1 初始版`、`v2 界面修改版`、`v3 最终版`）。试玩端只读加载；评审者可点击「载入编辑」将其复制回草稿继续编辑。 |
| **会话历史** | 玩家运行时 (`PlaySession`) | `play_sessions.history_json` | 按 `session_id` 独立保存用户消息、角色回复与场景动作事件（`role="event"`）。 |
| **游玩状态** | 玩家运行时 (`PlaySession`) | `play_sessions.play_state_json` & `current_page_id` | 维护当前页面 ID、动作副作用状态（如 `supper_placed: true`、`supper_item`、`roommate_mood`），绝不反向污染作品定义。 |

---

## 2. 一次 AI 修改如何进入试玩（时序图）

```mermaid
sequenceDiagram
    actor Creator as 创作者
    participant UI as Web 编辑器 / 手机视口
    participant Harness as Agent Harness (FastAPI)
    participant LLM as DeepSeek (Tool Calling)
    participant Validator as Schema & 引用校验器
    participant DB as SQLite (Draft / Snapshot / Session)

    Creator->>UI: 输入指令（如“把放下夜宵移到桌面热区”）
    UI->>Harness: POST /api/works/{id}/proposals
    Harness->>LLM: 下发 inspect_work_index & submit_edit_proposal 工具
    LLM->>Harness: 调用 inspect_work_index(pages, actions)
    Harness-->>LLM: 返回已有 actionId="put_down_supper" 与页面结构
    LLM->>Harness: 调用 submit_edit_proposal(patch_page_elements)
    Harness->>Validator: 模拟应用并校验引用完整性 (actionId / targetPageId)
    Validator-->>Harness: 返回 ValidationResult + DiffPreview
    Harness->>DB: 保存 EditProposal (status="pending", baseRevision=rN)
    Harness-->>UI: 展示 Diff、Tool 轨迹与校验结果

    Creator->>UI: 点击「应用到草稿」
    UI->>Harness: POST /api/works/{id}/proposals/{propId}/apply
    Harness->>DB: 检查 baseRevision == works.revision（乐观锁）
    Harness->>DB: 更新 works.content_json, revision = rN+1
    Creator->>UI: 点击「发布可玩版本」→ Snapshot v2/v3
    UI->>DB: POST /api/works/{id}/snapshots (不可变快照)

    Creator->>UI: 在 390px 手机端点击「试玩此版」
    UI->>DB: POST /api/sessions (只读加载 Snapshot)
    Creator->>UI: 私信 → 客厅点击热区 → 执行 action → 回私信发消息
    UI->>Harness: POST /api/sessions/{sid}/chat
    Harness->>Harness: 评估世界书 (HIT/MISS) + 拼装 PlayState + 历史事件
    Harness->>LLM: 请求对话模型
    Harness-->>UI: 返回角色回复 + ContextSnapshot（可验证每条世界书是否进入上下文）
```

---

## 3. 两个关键设计取舍

### 取舍一：动作逻辑 (`ActionDef`) 与页面 UI 元素 (`PageElement`) 解耦
* **方案**：`pages` 中的 `action_button` 与 `hotspot` 不内嵌状态变更逻辑，仅通过 `actionId` 引用顶层 `actions` 字典中的一等公民动作；页面风格通过 `layoutType` (`"chat"` | `"scene"`) 与 `elements` 声明式渲染。
* **收益**：第二轮局部修改“把「放下夜宵」从按钮移到桌面热区”时，Agent 只需调用 `patch_page_elements` 替换单个元素类型和 `rect` 百分比坐标，`actionId="put_down_supper"` 的 `requiresState`、`stateEffects` 和 `eventMessage` 零改动、零重复。
* **代价**：增加了一层跨对象引用关系，因此必须配套 `validator.py` 强制校验引用完整性（禁止悬空 `actionId` 或删除仍在被引用的动作）。

### 取舍二：Agent 生成受检 `EditProposal` + 不可变 `Snapshot` 隔离，而非直接改线上作品
* **方案**：AI 助手只能通过 `submit_edit_proposal` 提交离散 `EditOperation` 列表，先在内存副本校验并生成可读 Diff，再由创作者人工确认；同时草稿的修改不会自动覆盖正在试玩的快照。
* **收益**：彻底规避大模型幻觉（如引用不存在动作、重写丢字段）和“生成提案期间草稿已变”的并发脏写；无论编辑过程失败多少次，已发布的 `v1/v2/v3` 始终稳定可玩，故障也可一键基于最新草稿重算恢复。
* **代价**：多出一次用户确认（Apply）和发布（Snapshot）动作，但换来了可控的创作者掌控感与线上运行时稳定性。

---

## 4. 扩展性说明：以未来新增「主卧直播间 (`stream_room`)」场景为例

假设未来需要新增一个支持直播设备开关、弹幕互动的新场景页面：

1. **作品数据层（无需改库表结构）**：
   * 在 `WorkContent.pages` 新增 `stream_room`（`layoutType: "scene"`, `sceneSpec.sceneKey: "stream_room"`）；
   * 在 `WorkContent.actions` 新增设备交互动作（如 `toggle_ring_light`），修改 `playState`（如 `ring_light_on: true`）；
   * 在 `dm` 或 `living_room` 的 `elements` 增加 `nav_entry` 指向 `targetPageId: "stream_room"`；
   * 如需限定仅在直播间生效的世界书，只需在 `WorldbookEntry` 填上 `requiredPageId: "stream_room"`。
2. **后端校验与运行时（零改动或极小扩展）**：
   * `validator.py`、`agent_editor.py`、`runtime.py` 均基于通用 `PageDef` / `ActionDef` / `WorldbookEntry` 驱动，**不需要新增 API 接口**即可支持新场景导航、动作执行与条件世界书评估。
3. **前端渲染层（仅扩展场景视觉皮肤）**：
   * `SceneRenderer.tsx` 目前针对 `sceneKey="living_room"` 绘制了客厅 SVG 底图。新增场景时，只需在 `SceneRenderer.tsx` 抽出按 `sceneKey` 分发的 `<SceneArtMap>` 注册表并补充 `stream_room` 的 SVG/图片底图即可，热区 `hotspot`、按钮 `action_button` 和状态徽章 `status_badge` 渲染逻辑全部自动复用。
