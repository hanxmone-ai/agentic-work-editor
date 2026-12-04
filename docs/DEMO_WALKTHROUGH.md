# 创作与试玩实录（《我的合租室友是主播》）

本记录完整展示在同一作品《我的合租室友是主播》上，按顺序完成 **初始版试玩 → 第 1 轮游玩界面改造 → 局部交互调整（复用动作）→ 第 2 轮条件世界书改造 → 失败修改拦截与恢复 → 390px 手机端真实模型全流程试玩** 的实际数据与截图。

> 演示视频位于 [output/demo/agentic-editor-demo.mp4](../output/demo/agentic-editor-demo.mp4)，下方按验收链路逐段附完整图文记录与数据库实测轨迹。

---

## 一、初始版（`v1 · 初始版（私信原型）`）

* **作品状态**：草稿 `r1`，包含角色「林小满」、私信页 `dm`（`layoutType: "chat"`）与基础世界书 `wb_house_rules`（合租公约与深夜作息），`actions` 为空。
* **开箱即用**：系统首次启动自动预置 `v1 / v2 / v3` 三个不可变可玩快照，并默认将 `v3` 载入左侧编辑器草稿，评审者既可点击任意版本的 **「试玩此版」**，也可点击 **「载入编辑」** 定位到页面或世界书条目继续修改。

---

## 二、第 1 轮修改：AI 助手新增客厅场景与交互动作（`r1 → r3`，发布 `v2`）

### 1. 生成提案、Schema 自修正与人工确认应用
* **创作者指令**：在私信页 `dm` 增加「去客厅」`nav_entry`，新增独立布局的客厅场景页 `living_room`（`layoutType: "scene"`），内置「放下夜宵」`action_button` 与「回私信」`nav_entry`，并新增动作 `put_down_supper`。
* **Agent Tool Trace（真实执行记录 `prop_24f9d979bd` + `prop_de8d029b1b`）**：
  1. `inspect_work_index(section="all")` 读取当前草稿结构；
  2. `submit_edit_proposal` 首次提交因字段缺失被 Pydantic Schema 拦截，Agent 根据错误反馈自动修正后重新提交并通过校验；
  3. 确认并应用到草稿，生成 Diff：
     * `[added] action put_down_supper`：`stateEffects = {"supper_placed": true, "supper_item": "热腾腾的鲜肉小馄饨", "roommate_mood": "happy_surprised"}`，`eventMessage = "你把热腾腾的鲜肉小馄饨放在客厅桌上，热气慢慢散开。隔壁房间的门缝透出一点光。"`
     * `[added] page living_room (layout=scene)`：包含 `el_lr_supper_button`（`action_button` → `put_down_supper`）与 `el_lr_back_to_dm`（`nav_entry` → `dm`）
     * `[modified] page dm`：追加 `el_dm_nav_living_room`（`nav_entry` → `living_room`）
* **发布快照**：发布 **`v2 · 界面修改版（客厅按钮）`**，在 390px 手机端验证「私信 → 去客厅 → 点击放下夜宵按钮 → `supper_placed` 更新为 `true` 并写入场景事件 → 回私信看到同步结果」。

---

## 三、第 1 轮局部调整：按钮移至桌面热区并复用已有动作（`r3 → r4`）

* **创作者指令**：`局部调整客厅页（living_room）：把「放下夜宵」从按钮改成餐桌上的桌面热区（hotspot，坐标大约 x=34, y=54, w=32, h=22），必须复用已有的动作 ID，不要新建重复动作。`
* **Agent Tool Trace（真实执行记录 `prop_3dc8aa929f`）**：
  1. `inspect_work_index(section="pages")` + `inspect_work_index(section="actions")` 定位到现有 `living_room` 与 `put_down_supper`；
  2. `submit_edit_proposal` 仅提交单条 `patch_page_elements(pageId="living_room")` 操作；
  3. **Diff 与复用核验**：
     * `[modified] page living_room`：将 `el_lr_supper_button` 形态由 `action_button (footer)` 调整为 `hotspot (canvas_overlay, rect={x:34, y:54, w:32, h:22})`；
     * **`actionId` 仍指向 `put_down_supper`**，`WorkContent.actions` 数量保持为 **1**，零重复动作定义。

---

## 四、第 2 轮修改：新增条件触发世界书（`r4 → r5`，发布 `v3`）

* **创作者指令**：新增独立世界书条目「主播室友与深夜小馄饨的暗号」，要求在客厅放下夜宵后（`requiredState: {"supper_placed": true}`）且玩家输入命中关键词 `["夜宵", "馄饨", "客厅", "投喂"]` 之一时触发。
* **Agent Tool Trace（真实执行记录 `prop_9fc2397c4a`）**：
  1. `inspect_work_index` 检查 `worldbook` / `pages` / `actions`；
  2. `submit_edit_proposal` 提交 `upsert_worldbook_entry`；
  3. **Diff**：`[added] worldbook wb_midnight_wonton_code`（`matchMode: "any_keyword"`, `requiredState: {"supper_placed": true}`）；
  4. 应用到草稿并发布 **`v3 · 最终版（热区+条件世界书）`**（同时具备界面热区改造与条件世界书）。

---

## 五、失败修改反馈、保护与恢复演练

系统在应用提案前执行 **Schema + 跨对象引用完整性校验** 与 **草稿 `revision` 乐观锁校验**，并保证已发布的 `v1 / v2 / v3` 快照不受任何草稿异常影响：

| 演练场景 | 真实提案记录 | 拦截结果与反馈 | 恢复与隔离验证 |
|---|---|---|---|
| **引用不存在的动作** | `prop_c711995f78`（添加热区绑定 `non_existent_action_999`） | 后端返回 `422 VALIDATION_FAILED`，明确提示 `[INVALID_ACTION_REF]：交互元素引用了不存在的动作 'non_existent_action_999'（可用动作: ['put_down_supper']）`，阻止写入草稿。 | 点击「基于最新草稿重新生成」后，Agent 重新调用 `inspect_work_index` 并生成复用 `put_down_supper` 的合法提案（`prop_4d4d3074ff`，`valid=true`）；`v1/v2/v3` 仍可正常试玩。 |
| **草稿已发生变更（过期版本冲突）** | `prop_f67806f982`（`baseRevision=4`，当前草稿已为 `r5`） | 点击应用时后端返回 `409 REVISION_CONFLICT`：`草稿版本冲突：该提案基于 r4 生成，但当前草稿已演进到 r5。请基于最新草稿重新生成提案。` | 拒绝脏覆盖，刷新并基于最新草稿 `r5` 重算合法提案（`prop_fa224fc64f`，`valid=true`）；历史快照完全隔离不受影响。 |

---

## 六、390px 手机端实测与上下文注入验证（真实模型 `deepseek-flash` / `deepseek-chat`）

### 1. 私信初始界面（390px 视口，入口已就绪）
左侧清晰列出 `v1 / v2 / v3` 三个不可变快照及页面/动作/世界书工作树，中间编辑器可直接定位到 `wb_midnight_wonton_code` 或任意页面继续编辑，手机端底部可见「去客厅 →」入口。

![初始私信页](../output/demo/01-initial-dm.jpg)

### 2. 进入客厅场景（桌面热区可视化）
点击「去客厅 →」切换到独立 `scene` 布局的客厅，餐桌位置高亮显示 `hotspot` 热区「放下夜宵」，右侧实时 `PlayState` 显示 `page=living_room`、`supper_placed: false`。

![客厅场景与桌面热区](../output/demo/02-living-room.jpg)

### 3. 在客厅执行桌面热区动作（状态与视觉反馈同步）
点击餐桌热区触发 `put_down_supper`：餐桌出现冒热气的小馄饨、顶部弹出绿色反馈条，右侧 `PlayState` 即时更新为 `supper_placed: true`、`supper_item: "热腾腾的鲜肉小馄饨"`、`roommate_mood: "happy_surprised"`。

![执行放下夜宵动作](../output/demo/03-supper-action.jpg)

### 4. 返回原私信（会话历史与场景动作同步）
点击「回私信」回到 `dm`：顶部出现状态同步提示条，聊天流内插入 `[场景动作同步 · LIVING_ROOM]` 事件卡片，下一轮对话模型可直接感知客厅动作。

![返回私信看到动作同步](../output/demo/04-return-chat.jpg)

### 5. 条件世界书未命中（`MISS`）验证
发送未包含关键词的消息「今天外面好冷啊，直播累不累？」：右侧 **上下文检查器** 显示世界书追踪 `0/2 命中`，两条世界书均标注 `MISS · 未进入` 并给出未命中原因，同时可展开查看真实发给模型的 `messagesSentToModel`（6 条消息）。

![世界书未命中对照](../output/demo/06-worldbook-miss.jpg)

### 6. 条件世界书命中（`HIT`）验证
在 `supper_placed: true` 状态下发送包含关键词的消息「刚放好夜宵，馄饨还热着，趁热吃呀。」：右侧 **上下文检查器** 显示 `wb_midnight_wonton_code` 为 **`HIT · 已注入`**（原因：`命中关键词 ['夜宵', '馄饨'] 且状态条件全部满足`），角色回复明显体现「嘴硬心软、端碗缩到沙发角落」的隐藏设定，并可核对完整 System Prompt 与消息序列（8 条消息）。

![世界书命中与上下文注入](../output/demo/05-worldbook-hit.jpg)
