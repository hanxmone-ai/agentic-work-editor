# Agentic 作品编辑器（《我的合租室友是主播》）

基于 **Next.js (React + TypeScript + Tailwind CSS)** 与 **Python FastAPI + SQLite** 实现的「创作与游玩一体化」全栈架构原型。

* **线上体验地址（Vercel）**：`https://agentic-work-editor.vercel.app`
* **后端 API（Render）**：`https://agentic-work-editor-api.onrender.com`（Swagger：`/docs`，Free 实例冷启动约 30–50s）

> **说明**：本仓库为技术评估实作 Demo（All rights reserved — assessment deliverable）。

---

## 一、核心架构与目录

* `backend/`：FastAPI 服务端
  * `app/schemas.py`：作品建模（`WorkContent`、`PageDef`、`PageElement`、`ActionDef`、`WorldbookEntry`、`EditProposal`、`PlaySession`）
  * `app/validator.py`：Schema 与跨对象引用完整性校验、乐观锁 `revision` 校验、可读 Diff 生成
  * `app/agent_editor.py`：Editor Agent Harness（Tool Calling：`inspect_work_index` + `submit_edit_proposal`）、失败演练与恢复
  * `app/runtime.py`：Player Runtime（不可变 Snapshot 加载、独立 `PlaySession` 状态与历史、确定性世界书 `HIT/MISS` 追踪、上下文检查器数据组装）
  * `tests/`：核心边界与全流程自动化测试（`pytest`）
* `frontend/`：Next.js 创作工作台 + 390px 手机视口试玩端 + 上下文检查器
* `docs/ARCHITECTURE.md`：架构说明（含 Mermaid 时序图、边界职责表、两个关键设计取舍、扩展新场景指南）
* `docs/DEMO_WALKTHROUGH.md`：分步操作与评审验证记录

---

## 二、环境配置与启动

### 1. 配置模型（DeepSeek）

在项目根目录创建 `.env`（可从 `.env.example` 复制）：

```bash
cp .env.example .env
```

填入你的 DeepSeek Key：

```env
DEEPSEEK_API_KEY=sk-your-deepseek-key
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-chat
ALLOW_MOCK_LLM=false
```

> 若暂不在 `.env` 写入 Key，也可以启动后在页面右上角点击「模型设置」输入临时会话级 Key（仅保存在当前浏览器内存，不落盘）。如仅需离线跑自动化结构测试，可设 `ALLOW_MOCK_LLM=true`。

### 2. 安装依赖并启动

**一键启动（macOS / Linux）：**

```bash
chmod +x scripts/dev.sh
./scripts/dev.sh
```

**或分终端手动启动：**

```bash
# 终端 1：启动后端 (http://127.0.0.1:8000)
cd backend
uv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]"
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 终端 2：启动前端 (http://127.0.0.1:3000)
cd frontend
npm install
npm run dev
```

启动后访问：**`http://127.0.0.1:3000`**（后端 Swagger 文档：`http://127.0.0.1:8000/docs`）。

---

## 三、验证与评审指南

### 1. 运行自动化测试

```bash
cd backend
.venv/bin/pytest -v
```

### 2. 试玩不同版本（初始版 / 界面修改版 / 最终版）

1. 系统首次启动会自动初始化《我的合租室友是主播》的 3 个完整可玩快照，并默认将最终版载入草稿：
   * **`v1 · 初始版（私信原型）`**：仅含私信页与基础世界书；
   * **`v2 · 界面修改版（客厅按钮）`**：含「去客厅」入口、客厅场景与「放下夜宵」按钮（具备完整 `stateEffects` 状态同步）；
   * **`v3 · 最终版（热区+条件世界书）`**：在复用 `put_down_supper` 动作的前提下改为餐桌热区，并叠加条件触发世界书条目。
2. 左侧「可玩版本快照」支持随时点击任意版本的 **「试玩此版」**（在 390px 手机视口独立运行）或 **「载入编辑」**（回填草稿后可在左侧树定位具体页面或世界书条目继续修改）。
3. 如需从 `v1` 从头复现全部 AI 编辑与异常恢复步骤，可点击左上角 **「+ 新建作品」**（选择主播模板）或按 [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md) 逐步演练。
4. 在试玩端发送消息后，可在右侧 **「上下文检查器」** 查看当轮 `PlayState`、世界书逐条 `HIT/MISS` 原因及发给模型的完整消息列表。
