"use client";

import React, { useState } from "react";
import type { LLMStatus } from "@/lib/types";
import type { SessionLLMHeaders } from "@/lib/api";

interface Props {
  open: boolean;
  status: LLMStatus | null;
  sessionHeaders: SessionLLMHeaders;
  onClose: () => void;
  onSaveSessionHeaders: (headers: SessionLLMHeaders) => Promise<void>;
}

export function ModelSettingsModal({
  open,
  status,
  sessionHeaders,
  onClose,
  onSaveSessionHeaders,
}: Props) {
  const [apiKey, setApiKey] = useState(sessionHeaders.apiKey || "");
  const [baseUrl, setBaseUrl] = useState(
    sessionHeaders.baseUrl || status?.baseUrl || "https://api.deepseek.com/v1"
  );
  const [model, setModel] = useState(
    sessionHeaders.model || status?.model || "deepseek-chat"
  );
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSessionHeaders({
        apiKey: apiKey.trim() || undefined,
        baseUrl: baseUrl.trim() || undefined,
        model: model.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold">DeepSeek / 模型配置</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            关闭
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-400">
          优先读取后端 <code className="text-slate-200">.env</code> 中的{" "}
          <code className="text-slate-200">DEEPSEEK_API_KEY</code>。若尚未在服务端配置，可在此临时填入会话级
          Key（仅存当前浏览器内存与请求头，不落盘）。
        </p>

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-slate-300">API Key（留空则沿用后端 .env）</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-slate-300">Base URL</span>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-slate-300">Model</span>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 font-medium text-white hover:bg-indigo-500"
            >
              {saving ? "保存中..." : "应用配置"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
