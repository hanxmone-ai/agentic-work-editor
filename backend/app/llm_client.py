from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

import httpx

from .config import settings


class LLMConfigError(RuntimeError):
    pass


class LLMUpstreamError(RuntimeError):
    pass


@dataclass
class RuntimeLLMConfig:
    api_key: str
    base_url: str
    model: str


# Optional in-memory session override configured from UI settings modal (never persisted to disk)
_runtime_override: RuntimeLLMConfig | None = None


def set_runtime_llm_config(api_key: str, base_url: str | None = None, model: str | None = None) -> None:
    global _runtime_override
    clean_key = api_key.strip()
    if not clean_key:
        _runtime_override = None
        return
    _runtime_override = RuntimeLLMConfig(
        api_key=clean_key,
        base_url=(base_url or settings.deepseek_base_url).strip().rstrip("/"),
        model=(model or settings.deepseek_model).strip(),
    )


def get_effective_llm_config(
    header_api_key: str | None = None,
    header_base_url: str | None = None,
    header_model: str | None = None,
) -> RuntimeLLMConfig:
    if header_api_key and header_api_key.strip():
        return RuntimeLLMConfig(
            api_key=header_api_key.strip(),
            base_url=(header_base_url or settings.deepseek_base_url).strip().rstrip("/"),
            model=(header_model or settings.deepseek_model).strip(),
        )
    if _runtime_override is not None:
        return _runtime_override
    return RuntimeLLMConfig(
        api_key=settings.deepseek_api_key.strip(),
        base_url=settings.deepseek_base_url.strip().rstrip("/"),
        model=settings.deepseek_model.strip(),
    )


def get_llm_status(
    header_api_key: str | None = None,
    header_base_url: str | None = None,
    header_model: str | None = None,
) -> dict[str, Any]:
    cfg = get_effective_llm_config(header_api_key, header_base_url, header_model)
    return {
        "configured": bool(cfg.api_key),
        "baseUrl": cfg.base_url,
        "model": cfg.model,
        "allowMock": settings.allow_mock_llm,
        "source": (
            "request_header"
            if (header_api_key and header_api_key.strip())
            else ("ui_session" if _runtime_override is not None else "env")
        ),
    }


async def call_chat_completion(
    messages: list[dict[str, Any]],
    *,
    tools: list[dict[str, Any]] | None = None,
    tool_choice: Any = None,
    temperature: float = 0.7,
    max_tokens: int = 2048,
    cfg: RuntimeLLMConfig | None = None,
) -> dict[str, Any]:
    resolved = cfg or get_effective_llm_config()
    if not resolved.api_key:
        raise LLMConfigError(
            "未配置 DEEPSEEK_API_KEY。请在项目根目录 .env 中设置 DEEPSEEK_API_KEY，或在右上角「模型设置」中填入临时 Key。"
        )

    url = f"{resolved.base_url}/chat/completions"
    payload: dict[str, Any] = {
        "model": resolved.model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if tools:
        payload["tools"] = tools
    if tool_choice is not None:
        payload["tool_choice"] = tool_choice

    headers = {
        "Authorization": f"Bearer {resolved.api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=15.0)) as client:
            resp = await client.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise LLMUpstreamError(f"请求模型接口失败: {exc}") from exc

    if resp.status_code >= 400:
        detail = resp.text[:400]
        raise LLMUpstreamError(f"模型接口返回错误 ({resp.status_code}): {detail}")

    try:
        data = resp.json()
    except json.JSONDecodeError as exc:
        raise LLMUpstreamError(f"模型返回非 JSON 内容: {resp.text[:200]}") from exc

    return data
