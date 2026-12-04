"use client";

import React, { useState } from "react";
import type { PlaySession } from "@/lib/types";

interface Props {
  session: PlaySession | null;
}

export function ContextInspector({ session }: Props) {
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);

  if (!session) {
    return (
      <div className="p-4 text-xs text-slate-500">暂无活跃会话</div>
    );
  }

  const ctx = session.lastContext;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-slate-950/70 p-3 text-xs">
      <div className="mb-3 border-b border-slate-800 pb-2">
        <h3 className="text-sm font-semibold text-slate-100">上下文检查器 (Context Inspector)</h3>
        <p className="mt-0.5 text-[11px] text-slate-400">
          确认每轮发给大模型的实际 PlayState、世界书 HIT/MISS 判定及完整消息历史。
        </p>
      </div>

      {/* Live PlayState */}
      <div className="mb-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            实时游玩状态 (PlayState)
          </span>
          <span className="font-mono text-[10px] text-indigo-300">
            page={session.currentPageId}
          </span>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 font-mono text-[11px] text-emerald-300">
          {JSON.stringify(session.playState, null, 2)}
        </pre>
      </div>

      {!ctx ? (
        <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
          在手机端发送至少一条私信消息后，此处将展示当轮模型的世界书命中追踪与真实上下文报文。
        </div>
      ) : (
        <div className="space-y-4">
          {/* Model & Token Usage */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
            <div>
              <span className="text-slate-400">模型：</span>
              <span className="font-mono text-slate-100">{ctx.model}</span>
              {ctx.isMock && (
                <span className="ml-1.5 rounded bg-amber-950 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Mock
                </span>
              )}
            </div>
            {ctx.usage && Object.keys(ctx.usage).length > 0 && (
              <div className="font-mono text-[10px] text-slate-400">
                tokens: {ctx.usage.prompt_tokens ?? 0} in / {ctx.usage.completion_tokens ?? 0} out
              </div>
            )}
          </div>

          {/* Worldbook HIT/MISS Trace */}
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              世界书当轮匹配追踪 ({ctx.injectedWorldbookIds.length}/{ctx.worldbookTrace.length} 命中)
            </div>
            <div className="space-y-1.5">
              {ctx.worldbookTrace.map((t) => (
                <div
                  key={t.entryId}
                  className={`rounded-lg border p-2 ${
                    t.matched
                      ? "border-emerald-500/50 bg-emerald-950/30"
                      : "border-slate-800 bg-slate-900/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-100">{t.title}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        t.matched
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {t.matched ? "HIT · 已注入" : "MISS · 未进入"}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-300">原因：{t.reason}</div>
                  {t.matched && (
                    <div className="mt-1 rounded bg-slate-950/70 px-2 py-1 text-[10px] text-emerald-200">
                      注入内容：{t.contentPreview}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* System Prompt */}
          <div>
            <button
              type="button"
              onClick={() => setShowSystemPrompt((v) => !v)}
              className="mb-1 flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
            >
              <span>当轮 System Prompt（含世界书与 PlayState）</span>
              <span>{showSystemPrompt ? "收起" : "展开"}</span>
            </button>
            {showSystemPrompt && (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900 p-2.5 font-mono text-[10px] text-slate-300">
                {ctx.systemPrompt}
              </pre>
            )}
          </div>

          {/* Messages Sent */}
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              实际发送给模型的消息序列 ({ctx.messagesSentToModel.length} 条)
            </div>
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/70 p-2">
              {ctx.messagesSentToModel.map((m, i) => (
                <div key={i} className="rounded bg-slate-950/80 p-2 text-[11px]">
                  <span className="mr-1.5 font-mono text-[10px] uppercase text-indigo-400">
                    [{m.role}]
                  </span>
                  <span className="whitespace-pre-wrap text-slate-300">
                    {m.role === "system" && m.content.length > 160
                      ? `${m.content.slice(0, 160)}...（完整内容见上方 System Prompt）`
                      : m.content}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
