"use client";

import React, { useCallback, useEffect, useState } from "react";
import { api, ApiError, type SessionLLMHeaders } from "@/lib/api";
import type {
  EditProposal,
  LLMStatus,
  PlaySession,
  SnapshotRecord,
  WorkContent,
  WorkRecord,
} from "@/lib/types";
import { AgentAssistantPane } from "@/components/AgentAssistantPane";
import { ContextInspector } from "@/components/ContextInspector";
import { EditorCanvas } from "@/components/EditorCanvas";
import { MobilePlayerFrame } from "@/components/MobilePlayerFrame";
import { ModelSettingsModal } from "@/components/ModelSettingsModal";
import { type SelectedNode, WorkTreeSidebar } from "@/components/WorkTreeSidebar";

export default function StudioPage() {
  const [works, setWorks] = useState<WorkRecord[]>([]);
  const [activeWork, setActiveWork] = useState<WorkRecord | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [proposals, setProposals] = useState<EditProposal[]>([]);
  const [selectedNode, setSelectedNode] = useState<SelectedNode>({
    kind: "page",
    id: "dm",
  });

  const [activeSnapshotId, setActiveSnapshotId] = useState<string>("");
  const [session, setSession] = useState<PlaySession | null>(null);

  const [llmStatus, setLlmStatus] = useState<LLMStatus | null>(null);
  const [llmHeaders, setLlmHeaders] = useState<SessionLLMHeaders>({});
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [playerBusy, setPlayerBusy] = useState(false);
  const [playerToast, setPlayerToast] = useState<string | null>(null);

  // Right pane tab: "agent" | "inspector"
  const [rightTab, setRightTab] = useState<"agent" | "inspector">("agent");
  // Mobile responsive tab: "tree" | "editor" | "player" | "agent" | "inspector"
  const [mobileTab, setMobileTab] = useState<
    "tree" | "editor" | "player" | "agent" | "inspector"
  >("player");

  const [publishingLabel, setPublishingLabel] = useState("");
  const [showPublishBar, setShowPublishBar] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setPlayerToast(msg);
    setTimeout(() => setPlayerToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const startSessionForSnapshot = useCallback(
    async (workId: string, snapId: string) => {
      const created = await api.createSession(workId, snapId);
      setActiveSnapshotId(snapId);
      setSession(created);
    },
    []
  );

  const loadWorkBundle = useCallback(
    async (workId: string, preferredSnapId?: string) => {
      const [w, snaps, props] = await Promise.all([
        api.getWork(workId),
        api.listSnapshots(workId),
        api.listProposals(workId),
      ]);
      setActiveWork(w);
      setSnapshots(snaps);
      setProposals(props);

      const targetSnap =
        (preferredSnapId && snaps.find((s) => s.id === preferredSnapId)) ||
        snaps[snaps.length - 1];
      if (targetSnap) {
        await startSessionForSnapshot(workId, targetSnap.id);
      }
    },
    [startSessionForSnapshot]
  );

  useEffect(() => {
    (async () => {
      try {
        const [allWorks, status] = await Promise.all([
          api.listWorks(),
          api.getLlmStatus(),
        ]);
        setWorks(allWorks);
        setLlmStatus(status);
        if (allWorks.length > 0) {
          await loadWorkBundle(allWorks[0].id);
        }
      } catch (err) {
        setBootError(
          err instanceof Error
            ? `无法连接后端服务 (${err.message})，请确认 FastAPI 已启动在 8000 端口。`
            : "初始化失败"
        );
      }
    })();
  }, [loadWorkBundle]);

  const refreshWorksList = async () => {
    const allWorks = await api.listWorks();
    setWorks(allWorks);
  };

  const handleSelectWork = async (workId: string) => {
    setAgentError(null);
    await loadWorkBundle(workId);
    setSelectedNode({ kind: "page", id: "dm" });
  };

  const handleCreateWork = async (title: string, template: "blank" | "streamer") => {
    const created = await api.createWork(title, template);
    await refreshWorksList();
    await loadWorkBundle(created.id);
    setSelectedNode({ kind: "page", id: "dm" });
  };

  const handleSaveDraft = async (content: WorkContent) => {
    if (!activeWork) return;
    const updated = await api.updateWorkDraft(activeWork.id, activeWork.revision, content);
    setActiveWork(updated);
    await refreshWorksList();
  };

  const handlePublishSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWork) return;
    const label =
      publishingLabel.trim() || `v${snapshots.length + 1} · 迭代版`;
    const snap = await api.publishSnapshot(activeWork.id, label);
    const updatedSnaps = await api.listSnapshots(activeWork.id);
    setSnapshots(updatedSnaps);
    setPublishingLabel("");
    setShowPublishBar(false);
    await startSessionForSnapshot(activeWork.id, snap.id);
    showToast(`已发布可玩版本「${snap.label}」并切换试玩`);
  };

  const handleLoadSnapshotToDraft = async (snapId: string) => {
    if (!activeWork) return;
    const updated = await api.loadSnapshotToDraft(activeWork.id, snapId);
    setActiveWork(updated);
    await refreshWorksList();
    showToast(`已将版本快照载入草稿 r${updated.revision}，可定位到页面或世界书继续编辑`);
  };

  const handleGenerateProposal = async (instruction: string) => {
    if (!activeWork) return;
    setAgentBusy(true);
    setAgentError(null);
    try {
      const prop = await api.createProposal(activeWork.id, instruction, llmHeaders);
      setProposals((prev) => [prop, ...prev]);
      setRightTab("agent");
    } catch (err) {
      setAgentError(
        err instanceof ApiError ? err.message : "生成编辑提案失败"
      );
      if (err instanceof ApiError && err.status === 400) {
        setSettingsOpen(true);
      }
    } finally {
      setAgentBusy(false);
    }
  };

  const handleSimulateFailure = async (mode: "invalid_action" | "stale_revision") => {
    if (!activeWork) return;
    setAgentBusy(true);
    setAgentError(null);
    try {
      const prop = await api.simulateFailureProposal(activeWork.id, mode);
      setProposals((prev) => [prop, ...prev]);
      setRightTab("agent");
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : "模拟失败");
    } finally {
      setAgentBusy(false);
    }
  };

  const handleApplyProposal = async (propId: string) => {
    if (!activeWork) return;
    setAgentBusy(true);
    setAgentError(null);
    try {
      const res = await api.applyProposal(activeWork.id, propId);
      setActiveWork(res.work);
      setProposals((prev) => prev.map((p) => (p.id === propId ? res.proposal : p)));
      await refreshWorksList();
      // Jump editor focus to the first touched page or worldbook entry for convenience
      const firstDiff = res.proposal.diffPreview[0];
      if (firstDiff?.targetType === "page") {
        setSelectedNode({ kind: "page", id: firstDiff.targetId });
      } else if (firstDiff?.targetType === "worldbook") {
        setSelectedNode({ kind: "worldbook", id: firstDiff.targetId });
      }
      showToast(`提案已应用到草稿 r${res.work.revision}，可发布为新版本或继续修改`);
    } catch (err) {
      const updatedProps = await api.listProposals(activeWork.id);
      setProposals(updatedProps);
      setAgentError(err instanceof Error ? err.message : "应用提案失败");
    } finally {
      setAgentBusy(false);
    }
  };

  const handleRejectProposal = async (propId: string) => {
    if (!activeWork) return;
    const updated = await api.rejectProposal(activeWork.id, propId);
    setProposals((prev) => prev.map((p) => (p.id === propId ? updated : p)));
  };

  const handleNavigate = async (targetPageId: string) => {
    if (!session) return;
    setPlayerBusy(true);
    try {
      const updated = await api.navigateSession(session.id, targetPageId);
      setSession(updated);
    } finally {
      setPlayerBusy(false);
    }
  };

  const handleExecuteAction = async (actionId: string) => {
    if (!session) return;
    setPlayerBusy(true);
    try {
      const res = await api.executeAction(session.id, actionId);
      setSession(res.session);
      showToast(res.toast);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失败");
    } finally {
      setPlayerBusy(false);
    }
  };

  const handleSendMessage = async (msg: string) => {
    if (!session) return;
    setPlayerBusy(true);
    try {
      const res = await api.chatTurn(session.id, msg, llmHeaders);
      setSession(res.session);
      setRightTab("inspector");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "对话请求失败");
      if (err instanceof ApiError && err.status === 400) {
        setSettingsOpen(true);
      }
    } finally {
      setPlayerBusy(false);
    }
  };

  const activeSnapshot =
    snapshots.find((s) => s.id === activeSnapshotId) || snapshots[snapshots.length - 1];

  if (bootError) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-rose-950/20 p-6 text-sm text-rose-200">
          <h1 className="mb-2 text-base font-semibold">服务未就绪</h1>
          <p>{bootError}</p>
        </div>
      </div>
    );
  }

  if (!activeWork || !activeSnapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        正在加载 Agentic 作品编辑器...
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Studio Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-indigo-600 text-xs font-bold text-white shadow">
            AW
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-100">
                Agentic 作品编辑器
              </h1>
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                草稿 r{activeWork.revision}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              当前作品：《{activeWork.title}》 · 编辑草稿与不可变试玩快照严格隔离
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPublishBar((v) => !v)}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow hover:bg-emerald-500"
          >
            + 发布可玩版本
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              llmStatus?.configured
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
                : llmStatus?.allowMock
                  ? "border-amber-500/40 bg-amber-950/30 text-amber-200"
                  : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            {llmStatus?.configured
              ? `DeepSeek 已就绪 (${llmStatus.model})`
              : llmStatus?.allowMock
                ? "离线 Mock 模式（可配 Key）"
                : "未配置 DeepSeek Key"}
          </button>
        </div>
      </header>

      {/* Publish Snapshot Inline Bar */}
      {showPublishBar && (
        <form
          onSubmit={handlePublishSnapshot}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-950/20 px-4 py-2 text-xs"
        >
          <span className="text-emerald-200">
            将当前草稿（r{activeWork.revision}）冻结为不可变试玩快照：
          </span>
          <div className="flex flex-1 max-w-md items-center gap-2">
            <input
              type="text"
              value={publishingLabel}
              onChange={(e) => setPublishingLabel(e.target.value)}
              placeholder={`例如：v${snapshots.length + 1} · 界面修改版 / 最终版`}
              className="flex-1 rounded-lg border border-emerald-500/40 bg-slate-950 px-3 py-1 text-slate-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-500"
            >
              确认发布并试玩
            </button>
          </div>
        </form>
      )}

      {/* Mobile Tab Switcher (for < lg viewports) */}
      <div className="flex border-b border-slate-800 bg-slate-900 lg:hidden">
        {(
          [
            ["player", "手机试玩"],
            ["agent", "AI 助手"],
            ["inspector", "上下文"],
            ["editor", "编辑器"],
            ["tree", "目录/版本"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMobileTab(key)}
            className={`flex-1 py-2 text-xs font-medium ${
              mobileTab === key
                ? "border-b-2 border-indigo-500 text-indigo-300"
                : "text-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main 3-Zone Responsive Layout */}
      <main className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[240px_1fr_420px_380px]">
        {/* 1. Sidebar: Works, Snapshots, Work Tree */}
        <div
          className={`h-full overflow-hidden ${
            mobileTab === "tree" ? "block" : "hidden lg:block"
          }`}
        >
          <WorkTreeSidebar
            works={works}
            activeWork={activeWork}
            snapshots={snapshots}
            activeSnapshotId={activeSnapshot.id}
            selectedNode={selectedNode}
            onSelectWork={handleSelectWork}
            onCreateWork={handleCreateWork}
            onSelectNode={(n) => {
              setSelectedNode(n);
              setMobileTab("editor");
            }}
            onPlaySnapshot={(snapId) => {
              startSessionForSnapshot(activeWork.id, snapId);
              setMobileTab("player");
            }}
            onLoadSnapshotToDraft={handleLoadSnapshotToDraft}
          />
        </div>

        {/* 2. Center: Structured Editor Canvas */}
        <div
          className={`h-full overflow-hidden border-r border-slate-800 ${
            mobileTab === "editor" ? "block" : "hidden lg:block"
          }`}
        >
          <EditorCanvas
            key={`${activeWork.id}-r${activeWork.revision}`}
            work={activeWork}
            selectedNode={selectedNode}
            onSaveDraft={handleSaveDraft}
          />
        </div>

        {/* 3. Center-Right: 390px Mobile Player Frame */}
        <div
          className={`h-full overflow-y-auto border-r border-slate-800 bg-slate-900/40 px-2 ${
            mobileTab === "player" ? "block" : "hidden lg:block"
          }`}
        >
          <MobilePlayerFrame
            snapshot={activeSnapshot}
            session={session}
            busy={playerBusy}
            toast={playerToast}
            onRestartSession={() =>
              startSessionForSnapshot(activeWork.id, activeSnapshot.id)
            }
            onNavigate={handleNavigate}
            onExecuteAction={handleExecuteAction}
            onSendMessage={handleSendMessage}
          />
        </div>

        {/* 4. Right: Agent Harness & Context Inspector Tabs */}
        <div
          className={`flex h-full flex-col overflow-hidden ${
            mobileTab === "agent" || mobileTab === "inspector"
              ? "block"
              : "hidden lg:flex"
          }`}
        >
          <div className="hidden border-b border-slate-800 bg-slate-900/80 lg:flex">
            <button
              type="button"
              onClick={() => setRightTab("agent")}
              className={`flex-1 py-2.5 text-xs font-medium transition ${
                rightTab === "agent"
                  ? "border-b-2 border-indigo-500 text-indigo-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              AI 编辑助手 ({proposals.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab("inspector")}
              className={`flex-1 py-2.5 text-xs font-medium transition ${
                rightTab === "inspector"
                  ? "border-b-2 border-emerald-500 text-emerald-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              上下文检查器
            </button>
          </div>

          <div className="flex-1 overflow-hidden">
            {(mobileTab === "inspector" ||
              (mobileTab !== "agent" && rightTab === "inspector")) ? (
              <ContextInspector session={session} />
            ) : (
              <AgentAssistantPane
                workRevision={activeWork.revision}
                proposals={proposals}
                busy={agentBusy}
                actionError={agentError}
                onGenerateProposal={handleGenerateProposal}
                onApplyProposal={handleApplyProposal}
                onRejectProposal={handleRejectProposal}
                onSimulateFailure={handleSimulateFailure}
              />
            )}
          </div>
        </div>
      </main>

      <ModelSettingsModal
        open={settingsOpen}
        status={llmStatus}
        sessionHeaders={llmHeaders}
        onClose={() => setSettingsOpen(false)}
        onSaveSessionHeaders={async (headers) => {
          setLlmHeaders(headers);
          const nextStatus = await api.getLlmStatus(headers);
          setLlmStatus(nextStatus);
        }}
      />
    </div>
  );
}
