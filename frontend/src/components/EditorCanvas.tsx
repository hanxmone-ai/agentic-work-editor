"use client";

import React, { useState } from "react";
import type { WorkContent, WorkRecord } from "@/lib/types";
import type { SelectedNode } from "./WorkTreeSidebar";

interface Props {
  work: WorkRecord;
  selectedNode: SelectedNode;
  onSaveDraft: (content: WorkContent) => Promise<void>;
}

export function EditorCanvas({ work, selectedNode, onSaveDraft }: Props) {
  const [draft, setDraft] = useState<WorkContent>(work.content);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const commitDraft = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await onSaveDraft(draft);
      setDirty(false);
      setSaveMsg("已保存为新草稿 revision");
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const renderNodeEditor = () => {
    if (selectedNode.kind === "character") {
      const ch = draft.character;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">角色名称</span>
              <input
                value={ch.name}
                onChange={(e) => {
                  setDirty(true);
                  setDraft({ ...draft, character: { ...ch, name: e.target.value } });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">主播账号 / Handle</span>
              <input
                value={ch.handle}
                onChange={(e) => {
                  setDirty(true);
                  setDraft({ ...draft, character: { ...ch, handle: e.target.value } });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">角色人设（Persona）</span>
            <textarea
              rows={4}
              value={ch.persona}
              onChange={(e) => {
                setDirty(true);
                setDraft({ ...draft, character: { ...ch, persona: e.target.value } });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">说话风格</span>
            <textarea
              rows={2}
              value={ch.speakingStyle}
              onChange={(e) => {
                setDirty(true);
                setDraft({ ...draft, character: { ...ch, speakingStyle: e.target.value } });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">室友关系</span>
            <input
              value={ch.roommateRelation}
              onChange={(e) => {
                setDirty(true);
                setDraft({ ...draft, character: { ...ch, roommateRelation: e.target.value } });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            />
          </label>
        </div>
      );
    }

    if (selectedNode.kind === "opening") {
      const op = draft.opening;
      return (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">初始进入页面 ID</span>
            <select
              value={op.initialPageId}
              onChange={(e) => {
                setDirty(true);
                setDraft({ ...draft, opening: { ...op, initialPageId: e.target.value } });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            >
              {Object.values(draft.pages).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.id})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">开场白</span>
            <textarea
              rows={4}
              value={op.initialMessage}
              onChange={(e) => {
                setDirty(true);
                setDraft({ ...draft, opening: { ...op, initialMessage: e.target.value } });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <div>
            <span className="mb-1 block text-xs text-slate-400">初始 PlayState</span>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-emerald-300">
              {JSON.stringify(op.initialState, null, 2)}
            </pre>
          </div>
        </div>
      );
    }

    if (selectedNode.kind === "page") {
      const page = draft.pages[selectedNode.id];
      if (!page) return <div className="text-sm text-slate-400">页面不存在或已被删除</div>;

      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">页面标题</span>
              <input
                value={page.title}
                onChange={(e) => {
                  setDirty(true);
                  setDraft({
                    ...draft,
                    pages: { ...draft.pages, [page.id]: { ...page, title: e.target.value } },
                  });
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
              />
            </label>
            <div className="space-y-1">
              <span className="text-xs text-slate-400">布局类型 & 主题变体</span>
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm">
                <span className="rounded bg-indigo-950 px-2 py-0.5 font-mono text-xs text-indigo-300">
                  {page.layoutType}
                </span>
                <span className="font-mono text-xs text-slate-400">{page.theme.variant}</span>
              </div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-slate-400">页面副标题</span>
            <input
              value={page.subtitle}
              onChange={(e) => {
                setDirty(true);
                setDraft({
                  ...draft,
                  pages: { ...draft.pages, [page.id]: { ...page, subtitle: e.target.value } },
                });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            />
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                页面交互元素 ({page.elements.length}) — 解耦绑定动作 / 导航
              </span>
            </div>
            <div className="space-y-2">
              {page.elements.map((el) => (
                <div
                  key={el.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          el.kind === "hotspot"
                            ? "bg-amber-950 text-amber-300 ring-1 ring-amber-500/40"
                            : el.kind === "action_button"
                              ? "bg-sky-950 text-sky-300"
                              : el.kind === "nav_entry"
                                ? "bg-indigo-950 text-indigo-300"
                                : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {el.kind}
                      </span>
                      <span className="font-medium text-slate-100">{el.label}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      placement={el.placement}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                    <span>ID: <code className="text-slate-300">{el.id}</code></span>
                    {el.actionId && (
                      <span>
                        绑定动作: <code className="text-amber-300">{el.actionId}</code>
                      </span>
                    )}
                    {el.targetPageId && (
                      <span>
                        目标页面: <code className="text-indigo-300">{el.targetPageId}</code>
                      </span>
                    )}
                    {el.rect && (
                      <span>
                        热区坐标:{" "}
                        <code className="text-emerald-300">
                          x={el.rect.x}% y={el.rect.y}% w={el.rect.w}% h={el.rect.h}%
                        </code>
                      </span>
                    )}
                    {Object.keys(el.visibleWhenState || {}).length > 0 && (
                      <span>
                        显示条件:{" "}
                        <code className="text-slate-300">
                          {JSON.stringify(el.visibleWhenState)}
                        </code>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (selectedNode.kind === "action") {
      const act = draft.actions[selectedNode.id];
      if (!act) return <div className="text-sm text-slate-400">动作不存在</div>;
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            <span>动作是一等公民：页面中的按钮或热区仅通过 actionId 引用本定义，修改 UI 入口无需重写状态副作用。</span>
            <code className="font-mono">{act.id}</code>
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">动作名称</span>
            <input
              value={act.name}
              onChange={(e) => {
                setDirty(true);
                setDraft({
                  ...draft,
                  actions: { ...draft.actions, [act.id]: { ...act, name: e.target.value } },
                });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-400">触发后写入会话历史的事件文案 (eventMessage)</span>
            <textarea
              rows={3}
              value={act.eventMessage}
              onChange={(e) => {
                setDirty(true);
                setDraft({
                  ...draft,
                  actions: { ...draft.actions, [act.id]: { ...act, eventMessage: e.target.value } },
                });
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="mb-1 block text-xs text-slate-400">前置状态要求 (requiresState)</span>
              <pre className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-xs text-slate-300">
                {JSON.stringify(act.requiresState, null, 2)}
              </pre>
            </div>
            <div>
              <span className="mb-1 block text-xs text-slate-400">状态变更效果 (stateEffects)</span>
              <pre className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-xs text-emerald-300">
                {JSON.stringify(act.stateEffects, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      );
    }

    if (selectedNode.kind === "worldbook") {
      const wbIndex = draft.worldbook.findIndex((w) => w.id === selectedNode.id);
      const wb = draft.worldbook[wbIndex];
      if (!wb) return <div className="text-sm text-slate-400">世界书条目不存在</div>;

      const updateWb = (patch: Partial<typeof wb>) => {
        setDirty(true);
        const nextList = [...draft.worldbook];
        nextList[wbIndex] = { ...wb, ...patch };
        setDraft({ ...draft, worldbook: nextList });
      };

      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs text-slate-400">Entry ID: {wb.id}</span>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={wb.enabled}
                onChange={(e) => updateWb({ enabled: e.target.checked })}
                className="rounded border-slate-600"
              />
              启用该条目
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-slate-400">条目标题</span>
            <input
              value={wb.title}
              onChange={(e) => updateWb({ title: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">匹配模式</span>
              <select
                value={wb.matchMode}
                onChange={(e) =>
                  updateWb({ matchMode: e.target.value as "any_keyword" | "all_keywords" | "always" })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
              >
                <option value="any_keyword">命中任意关键词 (any_keyword)</option>
                <option value="all_keywords">命中全部关键词 (all_keywords)</option>
                <option value="always">常驻注入 (always)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-slate-400">触发关键词（逗号分隔）</span>
              <input
                value={wb.keywords.join(", ")}
                onChange={(e) =>
                  updateWb({
                    keywords: e.target.value
                      .split(/[,，]/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
              />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-xs text-slate-400">附加状态前置条件 (requiredState)</span>
            <pre className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-xs text-amber-300">
              {JSON.stringify(wb.requiredState, null, 2)}
            </pre>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-slate-400">命中后注入模型上下文的设定内容</span>
            <textarea
              rows={4}
              value={wb.content}
              onChange={(e) => updateWb({ content: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
            />
          </label>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex h-full flex-col bg-slate-950/60">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">作品结构化编辑器</h2>
          <p className="text-[11px] text-slate-400">
            草稿版本 r{work.revision} · 支持人工微调或由右侧 Agent 生成提案
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saveMsg && <span className="text-xs text-emerald-400">{saveMsg}</span>}
          <button
            disabled={!dirty || saving}
            onClick={commitDraft}
            className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {saving ? "保存中..." : dirty ? "保存草稿" : "已同步"}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">{renderNodeEditor()}</div>
    </div>
  );
}
