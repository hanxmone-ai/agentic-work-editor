import type {
  ContextSnapshot,
  ConversationMessage,
  EditProposal,
  LLMStatus,
  PlaySession,
  SnapshotRecord,
  WorkContent,
  WorkRecord,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") || "http://127.0.0.1:8000";

export interface SessionLLMHeaders {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  llm?: SessionLLMHeaders
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (llm?.apiKey) headers["X-LLM-Api-Key"] = llm.apiKey;
  if (llm?.baseUrl) headers["X-LLM-Base-Url"] = llm.baseUrl;
  if (llm?.model) headers["X-LLM-Model"] = llm.model;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    const detail = (parsed as { detail?: unknown } | null)?.detail ?? parsed;
    const msg =
      typeof detail === "string"
        ? detail
        : (detail as { message?: string } | null)?.message ||
          `请求失败 (${res.status})`;
    throw new ApiError(res.status, msg, detail);
  }
  return parsed as T;
}

export const api = {
  getLlmStatus: (llm?: SessionLLMHeaders) =>
    request<LLMStatus>("/api/llm/status", {}, llm),
  setLlmConfig: (body: { apiKey: string; baseUrl?: string; model?: string }) =>
    request<LLMStatus>("/api/llm/config", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listWorks: () => request<WorkRecord[]>("/api/works"),
  createWork: (title: string, template: "blank" | "streamer") =>
    request<WorkRecord>("/api/works", {
      method: "POST",
      body: JSON.stringify({ title, template }),
    }),
  getWork: (workId: string) => request<WorkRecord>(`/api/works/${workId}`),
  updateWorkDraft: (workId: string, expectedRevision: number, content: WorkContent) =>
    request<WorkRecord>(`/api/works/${workId}`, {
      method: "PUT",
      body: JSON.stringify({ expectedRevision, content }),
    }),

  listSnapshots: (workId: string) =>
    request<SnapshotRecord[]>(`/api/works/${workId}/snapshots`),
  publishSnapshot: (workId: string, label: string) =>
    request<SnapshotRecord>(`/api/works/${workId}/snapshots`, {
      method: "POST",
      body: JSON.stringify({ label }),
    }),
  loadSnapshotToDraft: (workId: string, snapId: string) =>
    request<WorkRecord>(`/api/works/${workId}/snapshots/${snapId}/load-to-draft`, {
      method: "POST",
    }),

  listProposals: (workId: string) =>
    request<EditProposal[]>(`/api/works/${workId}/proposals`),
  createProposal: (workId: string, instruction: string, llm?: SessionLLMHeaders) =>
    request<EditProposal>(
      `/api/works/${workId}/proposals`,
      {
        method: "POST",
        body: JSON.stringify({ instruction }),
      },
      llm
    ),
  simulateFailureProposal: (workId: string, mode: "invalid_action" | "stale_revision") =>
    request<EditProposal>(`/api/works/${workId}/proposals/simulate-failure`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  applyProposal: (workId: string, propId: string) =>
    request<{ work: WorkRecord; proposal: EditProposal }>(
      `/api/works/${workId}/proposals/${propId}/apply`,
      { method: "POST" }
    ),
  rejectProposal: (workId: string, propId: string) =>
    request<EditProposal>(`/api/works/${workId}/proposals/${propId}/reject`, {
      method: "POST",
    }),

  createSession: (workId: string, snapshotId: string) =>
    request<PlaySession>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ workId, snapshotId }),
    }),
  getSession: (sessionId: string) => request<PlaySession>(`/api/sessions/${sessionId}`),
  navigateSession: (sessionId: string, targetPageId: string) =>
    request<PlaySession>(`/api/sessions/${sessionId}/navigate`, {
      method: "POST",
      body: JSON.stringify({ targetPageId }),
    }),
  executeAction: (sessionId: string, actionId: string) =>
    request<{ session: PlaySession; toast: string }>(
      `/api/sessions/${sessionId}/action`,
      {
        method: "POST",
        body: JSON.stringify({ actionId }),
      }
    ),
  chatTurn: (sessionId: string, message: string, llm?: SessionLLMHeaders) =>
    request<{
      session: PlaySession;
      reply: ConversationMessage;
      context: ContextSnapshot;
    }>(
      `/api/sessions/${sessionId}/chat`,
      {
        method: "POST",
        body: JSON.stringify({ message }),
      },
      llm
    ),
};
