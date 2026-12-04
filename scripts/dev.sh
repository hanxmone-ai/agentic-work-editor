#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  echo "[dev.sh] 未检测到 .env，已复制 .env.example（请填入 DEEPSEEK_API_KEY 或开启 ALLOW_MOCK_LLM=true）"
  cp .env.example .env
fi

cleanup() {
  echo ""
  echo "[dev.sh] 正在停止前后端服务..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[dev.sh] 启动 FastAPI 后端 (http://127.0.0.1:8000)..."
(
  cd "$ROOT_DIR/backend"
  .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
) &
BACKEND_PID=$!

echo "[dev.sh] 启动 Next.js 前端 (http://127.0.0.1:3000)..."
(
  cd "$ROOT_DIR/frontend"
  npm run dev -- --hostname 127.0.0.1 --port 3000
) &
FRONTEND_PID=$!

echo "[dev.sh] 服务运行中：前端 http://127.0.0.1:3000 | 后端文档 http://127.0.0.1:8000/docs"
wait
