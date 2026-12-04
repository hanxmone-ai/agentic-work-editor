"use client";

import React, { useState } from "react";
import type { SnapshotRecord, WorkRecord } from "@/lib/types";

export type SelectedNode =
  | { kind: "character" }
  | { kind: "opening" }
  | { kind: "page"; id: string }
  | { kind: "action"; id: string }
  | { kind: "worldbook"; id: string };

interface Props {
  works: WorkRecord[];
  activeWork: WorkRecord;
  snapshots: SnapshotRecord[];
  activeSnapshotId: string;
  selectedNode: SelectedNode;
  onSelectWork: (workId: string) => void;
  onCreateWork: (title: string, template: "blank" | "streamer") => Promise<void>;
  onSelectNode: (node: SelectedNode) => void;
  onPlaySnapshot: (snapId: string) => void;
  onLoadSnapshotToDraft: (snapId: string) => void;
}

export function WorkTreeSidebar({
  works,
  activeWork,
  snapshots,
  activeSnapshotId,
  selectedNode,
  onSelectWork,
  onCreateWork,
  onSelectNode,
  onPlaySnapshot,
  onLoadSnapshotToDraft,
}: Props) {
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [template, setTemplate] = useState<"blank" | "streamer">("streamer");

  const pages = Object.values(activeWork.content.pages);
  const actions = Object.values(activeWork.content.actions);
  const worldbook = activeWork.content.worldbook;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await onCreateWork(newTitle.trim(), template);
    setNewTitle("");
    setCreating(false);
  };

  return (
    <aside className="flex h-full flex-col border-r border-slate-800 bg-slate-950/90 text-slate-200">
      {/* Work Switcher */}
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            作品列表
          </span>
          <button
            onClick={() => setCreating((v) => !v)}
            className="rounded-md bg-indigo-600/20 px-2 py-0.5 text-xs font-medium text-indigo-300 hover:bg-indigo-600/30"
          >
            {creating ? "取消" : "+ 新建作品"}
          </button>
        </div>

        <select
          value={activeWork.id}
          onChange={(e) => onSelectWork(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
        >
          {works.map((w) => (
            <option key={w.id} value={w.id}>
              {w.title} (r{w.revision})
            </option>
          ))}
        </select>

        {creating && (
          <form onSubmit={handleCreate} className="mt-2 space-y-2 rounded-lg border border-slate-800 bg-slate-900 p-2.5">
            <input
              type="text"
              placeholder="输入新作品标题..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as "blank" | "streamer")}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
            >
              <option value="streamer">模板：我的合租室友是主播</option>
              <option value="blank">模板：空白互动作品</option>
            </select>
            <button
              type="submit"
              className="w-full rounded bg-indigo-600 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              创建并初始化 v1
            </button>
          </form>
        )}
      </div>

      {/* Snapshots */}
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            可玩版本快照 ({snapshots.length})
          </span>
          <span className="text-[10px] text-slate-500">不可变</span>
        </div>
        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
          {snapshots.map((snap) => {
            const isPlaying = snap.id === activeSnapshotId;
            return (
              <div
                key={snap.id}
                className={`rounded-lg border p-2 text-xs transition ${
                  isPlaying
                    ? "border-emerald-500/60 bg-emerald-950/30"
                    : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-medium text-slate-100" title={snap.label}>
                    {snap.label}
                  </span>
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                    r{snap.sourceRevision}
                  </span>
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    onClick={() => onPlaySnapshot(snap.id)}
                    className={`flex-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                      isPlaying
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    {isPlaying ? "试玩中" : "试玩此版"}
                  </button>
                  <button
                    onClick={() => onLoadSnapshotToDraft(snap.id)}
                    title="将该版本加载回编辑器草稿继续编辑"
                    className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    载入编辑
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Work Tree */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            基础设定
          </div>
          <div className="space-y-1">
            <button
              onClick={() => onSelectNode({ kind: "character" })}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                selectedNode.kind === "character"
                  ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/50"
                  : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <span>角色：{activeWork.content.character.name}</span>
              <span className="text-[10px] text-slate-500">Persona</span>
            </button>
            <button
              onClick={() => onSelectNode({ kind: "opening" })}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                selectedNode.kind === "opening"
                  ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/50"
                  : "text-slate-300 hover:bg-slate-900"
              }`}
            >
              <span>开场与初始状态</span>
              <span className="text-[10px] text-slate-500">Opening</span>
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>页面与布局 ({pages.length})</span>
          </div>
          <div className="space-y-1">
            {pages.map((p) => {
              const active = selectedNode.kind === "page" && selectedNode.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => onSelectNode({ kind: "page", id: p.id })}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                    active
                      ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/50"
                      : "text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <span className="truncate">{p.title}</span>
                  <span className="ml-1 shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {p.layoutType}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            动作定义 ({actions.length})
          </div>
          {actions.length === 0 ? (
            <p className="px-2 text-[11px] text-slate-500">暂无动作（可通过 AI 添加场景动作）</p>
          ) : (
            <div className="space-y-1">
              {actions.map((a) => {
                const active = selectedNode.kind === "action" && selectedNode.id === a.id;
                return (
                  <button
                    key={a.id}
                    onClick={() => onSelectNode({ kind: "action", id: a.id })}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                      active
                        ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/50"
                        : "text-slate-300 hover:bg-slate-900"
                    }`}
                  >
                    <span className="truncate">{a.name}</span>
                    <span className="ml-1 shrink-0 font-mono text-[10px] text-amber-400">
                      {a.id}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            世界书条目 ({worldbook.length})
          </div>
          <div className="space-y-1">
            {worldbook.map((wb) => {
              const active = selectedNode.kind === "worldbook" && selectedNode.id === wb.id;
              return (
                <button
                  key={wb.id}
                  onClick={() => onSelectNode({ kind: "worldbook", id: wb.id })}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                    active
                      ? "bg-indigo-600/30 text-indigo-200 ring-1 ring-indigo-500/50"
                      : "text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <span className="truncate">{wb.title}</span>
                  <span
                    className={`ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                      wb.enabled
                        ? "bg-emerald-950/60 text-emerald-300"
                        : "bg-slate-800 text-slate-500"
                    }`}
                  >
                    {wb.enabled ? "启用" : "禁用"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
