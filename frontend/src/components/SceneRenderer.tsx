"use client";

import React from "react";
import type { PageDef, PageElement } from "@/lib/types";

interface Props {
  page: PageDef;
  playState: Record<string, unknown>;
  busy: boolean;
  onExecuteAction: (actionId: string) => void;
  onNavigate: (targetPageId: string) => void;
}

function isElementVisible(el: PageElement, state: Record<string, unknown>): boolean {
  const cond = el.visibleWhenState || {};
  for (const [k, expected] of Object.entries(cond)) {
    if (state[k] !== expected) return false;
  }
  return true;
}

export function SceneRenderer({
  page,
  playState,
  busy,
  onExecuteAction,
  onNavigate,
}: Props) {
  const supperPlaced = Boolean(playState["supper_placed"]);
  const supperItem = String(playState["supper_item"] || "热腾腾的夜宵");

  const visibleElements = page.elements.filter((el) => isElementVisible(el, playState));
  const hotspots = visibleElements.filter((el) => el.kind === "hotspot" && el.rect);
  const quickButtons = visibleElements.filter(
    (el) => el.kind === "action_button" || (el.kind === "nav_entry" && el.placement !== "header")
  );
  const badges = visibleElements.filter((el) => el.kind === "status_badge");

  return (
    <div className="flex flex-1 flex-col justify-between bg-gradient-to-b from-amber-950/30 via-stone-950 to-stone-950 p-3 text-stone-100">
      {/* Scene Canvas */}
      <div className="space-y-2.5">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-amber-500/25 bg-stone-900 shadow-inner">
          {/* Illustrated Shared Living Room SVG */}
          <svg
            viewBox="0 0 400 300"
            className="h-full w-full select-none"
            aria-label="合租客厅场景"
          >
            <defs>
              <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1e1b2e" />
                <stop offset="100%" stopColor="#2c2438" />
              </linearGradient>
              <radialGradient id="lampGlow" cx="20%" cy="28%" r="45%">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="streamGlow" cx="85%" cy="62%" r="28%">
                <stop offset="0%" stopColor="#fb7185" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Wall & Floor */}
            <rect width="400" height="205" fill="url(#wallGrad)" />
            <rect y="205" width="400" height="95" fill="#231c18" />
            <line x1="0" y1="205" x2="400" y2="205" stroke="#44352c" strokeWidth="2" />

            {/* Warm lamp glow */}
            <rect width="400" height="300" fill="url(#lampGlow)" />
            <rect width="400" height="300" fill="url(#streamGlow)" />

            {/* Night Window */}
            <rect x="135" y="28" width="110" height="72" rx="6" fill="#0f172a" stroke="#475569" strokeWidth="3" />
            <line x1="190" y1="28" x2="190" y2="100" stroke="#475569" strokeWidth="2" />
            <circle cx="162" cy="48" r="7" fill="#fef08a" opacity="0.85" />
            <circle cx="218" cy="42" r="1.5" fill="#e2e8f0" />
            <circle cx="228" cy="60" r="1.2" fill="#e2e8f0" />

            {/* Floor Lamp */}
            <line x1="48" y1="90" x2="48" y2="210" stroke="#78716c" strokeWidth="3" />
            <ellipse cx="48" cy="212" rx="16" ry="4" fill="#57534e" />
            <polygon points="32,90 64,90 56,64 40,64" fill="#fcd34d" opacity="0.9" />

            {/* Sofa */}
            <rect x="24" y="138" width="96" height="58" rx="10" fill="#4c3f54" stroke="#6b5b76" strokeWidth="2" />
            <rect x="20" y="160" width="16" height="42" rx="6" fill="#5b4b65" />
            <rect x="108" y="160" width="16" height="42" rx="6" fill="#5b4b65" />
            <rect x="34" y="170" width="76" height="28" rx="6" fill="#63536e" />

            {/* Streamer Bedroom Door (Right) */}
            <rect x="292" y="64" width="78" height="141" rx="4" fill="#2e2638" stroke="#524663" strokeWidth="2" />
            <circle cx="304" cy="138" r="3.5" fill="#d4d4d8" />
            {/* Light under the door crack */}
            <rect x="294" y="202" width="74" height="5" rx="2" fill="#fb7185" opacity="0.75" />
            <text x="331" y="102" textAnchor="middle" fill="#fda4af" fontSize="10" fontWeight="600">
              主卧 · 直播门
            </text>

            {/* Center Dining / Coffee Table (aligned to x:34%, y:54%, w:32%, h:22%) */}
            <rect x="136" y="164" width="128" height="18" rx="5" fill="#7c4a2d" stroke="#a1623b" strokeWidth="2" />
            <rect x="148" y="182" width="8" height="44" rx="2" fill="#5c341d" />
            <rect x="244" y="182" width="8" height="44" rx="2" fill="#5c341d" />
            <text x="200" y="176" textAnchor="middle" fill="#fde68a" fontSize="9" opacity="0.7">
              合租餐桌
            </text>

            {/* Dynamic Supper Bowl when supper_placed == true */}
            {supperPlaced && (
              <g>
                <ellipse cx="200" cy="162" rx="20" ry="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
                <path d="M180 162 Q200 176 220 162 Z" fill="#e2e8f0" />
                <ellipse cx="200" cy="161" rx="16" ry="4" fill="#fbbf24" opacity="0.85" />
                {/* Steam */}
                <path d="M192 152 Q188 144 194 137" fill="none" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
                <path d="M202 150 Q207 142 201 134" fill="none" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
                <path d="M210 152 Q214 145 208 138" fill="none" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
              </g>
            )}
          </svg>

          {/* Data-driven Hotspots overlaid by percentage coordinates */}
          {hotspots.map((hs) => {
            const r = hs.rect!;
            return (
              <button
                key={hs.id}
                type="button"
                disabled={busy || !hs.actionId}
                onClick={() => hs.actionId && onExecuteAction(hs.actionId)}
                style={{
                  left: `${r.x}%`,
                  top: `${r.y}%`,
                  width: `${r.w}%`,
                  height: `${r.h}%`,
                }}
                className="group absolute flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-300 bg-amber-400/20 text-center shadow-[0_0_20px_rgba(251,191,36,0.35)] backdrop-blur-[1px] transition hover:bg-amber-400/35 active:scale-95"
              >
                <span className="animate-pulse rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-stone-950 shadow">
                  {hs.label}
                </span>
              </button>
            );
          })}

          {/* Scene caption pill */}
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 rounded-lg bg-black/55 px-2.5 py-1 text-[11px] text-amber-100/90 backdrop-blur-sm">
            {supperPlaced
              ? `餐桌上放着${supperItem}，热气腾腾的香味正飘向主卧门缝。`
              : page.sceneSpec?.caption || "深夜的客厅暖灯亮着，餐桌目前还空着。"}
          </div>
        </div>

        {/* Status Badges */}
        {badges.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {badges.map((b) => (
              <div
                key={b.id}
                className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1.5 text-xs text-emerald-200"
              >
                ✓ {b.label}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Action / Nav Quick Bar */}
      <div className="mt-3 space-y-2">
        {quickButtons.length > 0 ? (
          <div className="flex flex-col gap-2">
            {quickButtons.map((el) => (
              <button
                key={el.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (el.kind === "nav_entry" && el.targetPageId) {
                    onNavigate(el.targetPageId);
                  } else if (el.kind === "action_button" && el.actionId) {
                    onExecuteAction(el.actionId);
                  }
                }}
                className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50"
              >
                {el.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-stone-800 bg-stone-900/70 px-3 py-2 text-center text-[11px] text-stone-400">
            {hotspots.length > 0
              ? "提示：直接点击上方客厅画布中闪烁的桌面热区完成交互"
              : "当前客厅已无可操作交互项，可返回私信查看室友反应"}
          </div>
        )}
      </div>
    </div>
  );
}
