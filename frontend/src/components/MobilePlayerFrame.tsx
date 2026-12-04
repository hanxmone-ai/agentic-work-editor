"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PageElement, PlaySession, SnapshotRecord } from "@/lib/types";
import { SceneRenderer } from "./SceneRenderer";

interface Props {
  snapshot: SnapshotRecord;
  session: PlaySession | null;
  busy: boolean;
  toast: string | null;
  onRestartSession: () => void;
  onNavigate: (targetPageId: string) => Promise<void>;
  onExecuteAction: (actionId: string) => Promise<void>;
  onSendMessage: (msg: string) => Promise<void>;
}

function isElementVisible(el: PageElement, state: Record<string, unknown>): boolean {
  const cond = el.visibleWhenState || {};
  for (const [k, expected] of Object.entries(cond)) {
    if (state[k] !== expected) return false;
  }
  return true;
}

export function MobilePlayerFrame({
  snapshot,
  session,
  busy,
  toast,
  onRestartSession,
  onNavigate,
  onExecuteAction,
  onSendMessage,
}: Props) {
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.history.length, session?.currentPageId]);

  if (!session) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-xs text-slate-400">
        正在加载版本快照试玩会话...
      </div>
    );
  }

  const currentPage =
    snapshot.content.pages[session.currentPageId] ||
    Object.values(snapshot.content.pages)[0];

  const headerNavs = currentPage.elements.filter(
    (el) =>
      el.kind === "nav_entry" &&
      el.placement === "header" &&
      isElementVisible(el, session.playState)
  );
  const quickBarEls = currentPage.elements.filter(
    (el) =>
      el.placement === "quick_bar" &&
      isElementVisible(el, session.playState)
  );
  const footerNavs = currentPage.elements.filter(
    (el) =>
      el.kind === "nav_entry" &&
      el.placement === "footer" &&
      isElementVisible(el, session.playState)
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const text = input.trim();
    setInput("");
    await onSendMessage(text);
  };

  return (
    <div className="flex flex-col items-center py-2">
      {/* Version & Phone Width Indicator */}
      <div className="mb-2 flex w-[390px] max-w-full items-center justify-between px-1 text-[11px]">
        <span className="rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-0.5 font-medium text-emerald-300">
          试玩：{snapshot.label}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-slate-500">390px 手机视口</span>
          <button
            type="button"
            onClick={onRestartSession}
            className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
          >
            重开会话
          </button>
        </div>
      </div>

      {/* 390px Mobile Bezel */}
      <div className="relative flex h-[670px] w-[390px] max-w-full flex-col overflow-hidden rounded-[28px] border-[3px] border-slate-700 bg-slate-950 shadow-2xl shadow-black/60">
        {/* Status Bar */}
        <div className="flex items-center justify-between bg-slate-950 px-5 pt-2 pb-1 text-[10px] font-medium text-slate-400">
          <span>23:42</span>
          <span className="h-3 w-20 rounded-full bg-slate-900 ring-1 ring-slate-800" />
          <span>5G · 88%</span>
        </div>

        {/* Page Header (distinct style for chat vs scene) */}
        <div
          className={`flex items-center justify-between border-b px-3.5 py-2.5 ${
            currentPage.layoutType === "scene"
              ? "border-amber-500/20 bg-stone-900/95"
              : "border-slate-800 bg-slate-900/95"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                currentPage.layoutType === "scene"
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40"
                  : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40"
              }`}
            >
              {currentPage.layoutType === "scene"
                ? "厅"
                : snapshot.content.character.avatarLabel}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-100">{currentPage.title}</div>
              <div className="text-[10px] text-slate-400">{currentPage.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {headerNavs.map((nav) => (
              <button
                key={nav.id}
                type="button"
                disabled={busy || !nav.targetPageId}
                onClick={() => nav.targetPageId && onNavigate(nav.targetPageId)}
                className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/25 active:scale-95"
              >
                {nav.label} →
              </button>
            ))}
          </div>
        </div>

        {/* Toast Feedback */}
        {toast && (
          <div className="mx-3 mt-2 rounded-lg border border-emerald-500/50 bg-emerald-950/90 px-3 py-1.5 text-center text-[11px] font-medium text-emerald-200 shadow">
            {toast}
          </div>
        )}

        {/* Body */}
        {currentPage.layoutType === "scene" ? (
          <SceneRenderer
            page={currentPage}
            playState={session.playState}
            busy={busy}
            onExecuteAction={onExecuteAction}
            onNavigate={onNavigate}
          />
        ) : (
          <>
            {/* Quick Status / Action Bar in Chat */}
            {quickBarEls.length > 0 && (
              <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-slate-900/50 px-3 py-1.5">
                {quickBarEls.map((el) =>
                  el.kind === "status_badge" ? (
                    <span
                      key={el.id}
                      className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] text-amber-300 ring-1 ring-amber-500/30"
                    >
                      {el.label}
                    </span>
                  ) : (
                    <button
                      key={el.id}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (el.kind === "nav_entry" && el.targetPageId) {
                          onNavigate(el.targetPageId);
                        } else if (el.actionId) {
                          onExecuteAction(el.actionId);
                        }
                      }}
                      className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-medium text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                    >
                      {el.label}
                    </button>
                  )
                )}
              </div>
            )}

            {/* Supper placed ambient bar inside DM when coming back from living room */}
            {Boolean(session.playState["supper_placed"]) && (
              <div className="border-b border-emerald-500/20 bg-emerald-950/30 px-3 py-1.5 text-[10px] text-emerald-300">
                状态同步：客厅餐桌已放下「{String(session.playState["supper_item"] || "夜宵")}」
              </div>
            )}

            {/* Message History */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
              {session.history.map((msg) => {
                if (msg.role === "event") {
                  return (
                    <div
                      key={msg.id}
                      className="mx-auto max-w-[92%] rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-center text-[11px] text-amber-200"
                    >
                      <div className="mb-0.5 text-[9px] uppercase tracking-wider text-amber-400">
                        场景动作同步 · {msg.pageId}
                      </div>
                      {msg.content}
                    </div>
                  );
                }
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[82%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        isUser
                          ? "rounded-br-sm bg-indigo-600 text-white"
                          : "rounded-bl-sm border border-slate-800 bg-slate-900 text-slate-100"
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })}
              {busy && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-400">
                    {snapshot.content.character.name} 正在输入...
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {footerNavs.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-slate-800/80 bg-slate-950 px-3 py-2">
                {footerNavs.map((nav) => (
                  <button
                    key={nav.id}
                    type="button"
                    disabled={busy || !nav.targetPageId}
                    onClick={() => nav.targetPageId && onNavigate(nav.targetPageId)}
                    className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    {nav.label} →
                  </button>
                ))}
              </div>
            )}

            {/* Chat Input */}
            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-slate-800 bg-slate-900/90 p-2.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`给${snapshot.content.character.name}发私信...`}
                className="flex-1 rounded-full border border-slate-700 bg-slate-950 px-3.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="shrink-0 rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500"
              >
                发送
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
