"use client";

import React, { useState } from "react";
import type { EditProposal } from "@/lib/types";

interface Props {
  workRevision: number;
  proposals: EditProposal[];
  busy: boolean;
  actionError: string | null;
  onGenerateProposal: (instruction: string) => Promise<void>;
  onApplyProposal: (propId: string) => Promise<void>;
  onRejectProposal: (propId: string) => Promise<void>;
  onSimulateFailure: (mode: "invalid_action" | "stale_revision") => Promise<void>;
}

const PRESET_INSTRUCTIONS = [
  {
    label: "1. 新增客厅与放下夜宵",
    text: "增加一个可交互的客厅场景页（living_room），里面放一个「放下夜宵」动作按钮和返回私信入口；同时在私信页（dm）顶部增加进入客厅的入口。玩家放下夜宵后更新状态并记录事件。",
  },
  {
    label: "2. 按钮移至桌面热区（复用动作）",
    text: "局部调整客厅页（living_room）：把「放下夜宵」从按钮改成餐桌上的桌面热区（hotspot，坐标大约 x=34, y=54, w=32, h=22），必须复用已有的动作 ID，不要新建重复动作。",
  },
  {
    label: "3. 新增条件世界书条目",
    text: "新增一条独立世界书条目「主播室友与深夜小馄饨的暗号」：要求在客厅放下夜宵后（requiredState: supper_placed=true）且玩家输入命中关键词「夜宵」「馄饨」「客厅」「投喂」之一时触发，注入林小满嘴硬心软、偷拍空碗并约下周水友赛双排的隐藏设定。",
  },
];

export function AgentAssistantPane({
  workRevision,
  proposals,
  busy,
  actionError,
  onGenerateProposal,
  onApplyProposal,
  onRejectProposal,
  onSimulateFailure,
}: Props) {
  const [instruction, setInstruction] = useState("");
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() || busy) return;
    const text = instruction.trim();
    setInstruction("");
    await onGenerateProposal(text);
  };

  return (
    <div className="flex h-full flex-col bg-slate-950/70">
      <div className="border-b border-slate-800 px-4 py-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">AI 编辑助手（Agent Harness）</h2>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
            Draft r{workRevision}
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Agent 只生成受校验的变更提案（EditProposal），由创作者审阅 Diff 后决定应用或拒绝。
        </p>
      </div>

      {/* Preset Chips + Failure Lab */}
      <div className="space-y-2 border-b border-slate-800 bg-slate-900/50 p-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESET_INSTRUCTIONS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setInstruction(preset.text)}
              className="rounded-md border border-indigo-500/30 bg-indigo-950/40 px-2 py-1 text-[11px] text-indigo-200 hover:bg-indigo-900/50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <textarea
            rows={2}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="输入修改指令，例如：把客厅「放下夜宵」从按钮移到桌面热区..."
            className="flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !instruction.trim()}
            className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {busy ? "思考中..." : "生成提案"}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[10px] text-slate-500">边界异常演练（验证失败反馈与恢复）：</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onSimulateFailure("invalid_action")}
              className="rounded border border-rose-500/30 bg-rose-950/30 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-900/40"
            >
              模拟无效 actionId
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSimulateFailure("stale_revision")}
              className="rounded border border-amber-500/30 bg-amber-950/30 px-2 py-0.5 text-[10px] text-amber-300 hover:bg-amber-900/40"
            >
              模拟草稿版本冲突
            </button>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="mx-3 mt-2 rounded-lg border border-rose-500/50 bg-rose-950/40 p-2.5 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      {/* Proposals List */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {proposals.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
            还没有 AI 编辑提案。点击上方快捷步骤或输入指令，体验 Tool Calling 定位 → 校验 → 应用流程。
          </div>
        )}

        {proposals.map((prop) => {
          const isConflict =
            prop.status === "pending" && prop.baseRevision !== workRevision;
          const statusColor =
            prop.status === "applied"
              ? "bg-emerald-950 text-emerald-300 border-emerald-500/40"
              : prop.status === "rejected"
                ? "bg-slate-800 text-slate-400 border-slate-700"
                : prop.status === "failed" || !prop.validation.valid
                  ? "bg-rose-950 text-rose-300 border-rose-500/40"
                  : isConflict
                    ? "bg-amber-950 text-amber-300 border-amber-500/40"
                    : "bg-indigo-950 text-indigo-200 border-indigo-500/40";

          return (
            <div
              key={prop.id}
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-slate-100">{prop.summary}</div>
                <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${statusColor}`}>
                  {prop.status === "applied"
                    ? "已应用"
                    : prop.status === "rejected"
                      ? "已拒绝"
                      : !prop.validation.valid
                        ? "校验拦截"
                        : isConflict
                          ? `版本过期 (r${prop.baseRevision}≠r${workRevision})`
                          : prop.status === "failed"
                            ? "应用失败"
                            : `待确认 (r${prop.baseRevision})`}
                </span>
              </div>

              <div className="mt-1 text-[11px] text-slate-400">指令：{prop.instruction}</div>
              {prop.reasoning && (
                <div className="mt-1 rounded bg-slate-950/70 px-2 py-1.5 text-[11px] text-slate-300">
                  <span className="text-slate-500">Agent 定位说明：</span>
                  {prop.reasoning}
                </div>
              )}

              {/* Tool Trace */}
              {prop.toolTrace.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {prop.toolTrace.map((t, i) => (
                    <span
                      key={i}
                      className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                    >
                      #{String(t.step ?? i + 1)} {String(t.tool)}
                    </span>
                  ))}
                </div>
              )}

              {/* Diff Preview */}
              {prop.diffPreview.length > 0 && (
                <div className="mt-2 space-y-1">
                  {prop.diffPreview.map((d, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-[11px]"
                    >
                      <span className="text-slate-200">
                        <span className="mr-1.5 font-mono text-[10px] uppercase text-indigo-400">
                          [{d.changeType}]
                        </span>
                        {d.summary}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDiffId(
                            expandedDiffId === `${prop.id}-${i}` ? null : `${prop.id}-${i}`
                          )
                        }
                        className="ml-2 shrink-0 text-[10px] text-slate-400 underline hover:text-slate-200"
                      >
                        {expandedDiffId === `${prop.id}-${i}` ? "收起" : "查看 JSON"}
                      </button>
                    </div>
                  ))}
                  {prop.diffPreview.map(
                    (d, i) =>
                      expandedDiffId === `${prop.id}-${i}` && (
                        <div
                          key={`json-${i}`}
                          className="grid grid-cols-2 gap-2 rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px]"
                        >
                          <div>
                            <div className="mb-1 text-rose-400">Before</div>
                            <pre className="max-h-36 overflow-auto text-slate-400">
                              {JSON.stringify(d.before, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-1 text-emerald-400">After</div>
                            <pre className="max-h-36 overflow-auto text-emerald-200">
                              {JSON.stringify(d.after, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )
                  )}
                </div>
              )}

              {/* Validation Errors / Runtime Conflict Detail */}
              {(!prop.validation.valid || prop.errorDetail) && (
                <div className="mt-2 space-y-1 rounded-lg border border-rose-500/40 bg-rose-950/30 p-2 text-[11px] text-rose-200">
                  {prop.validation.errors.map((err, idx) => (
                    <div key={idx}>
                      <span className="font-mono font-semibold">[{err.code}]</span> {err.path}：{err.message}
                    </div>
                  ))}
                  {prop.errorDetail && prop.validation.errors.length === 0 && (
                    <div>{prop.errorDetail}</div>
                  )}
                  <div className="pt-1 text-[10px] text-rose-300/80">
                    安全保护：当前草稿与此前发布的版本快照均未受影响，可继续正常试玩。
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="mt-2.5 flex flex-wrap gap-2">
                {prop.status === "pending" && prop.validation.valid && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onApplyProposal(prop.id)}
                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      应用到草稿
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRejectProposal(prop.id)}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                    >
                      拒绝
                    </button>
                  </>
                )}

                {(!prop.validation.valid || prop.status === "failed" || isConflict) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onGenerateProposal(
                        prop.instruction.startsWith("[异常演练]")
                          ? "基于当前最新草稿修正此前失败的操作，确保所有引用的 actionId 与 targetPageId 真实有效。"
                          : prop.instruction
                      )
                    }
                    className="rounded-md border border-amber-500/50 bg-amber-950/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-900/50"
                  >
                    基于最新草稿重新生成（恢复）
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
