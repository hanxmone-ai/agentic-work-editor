export interface ElementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageTheme {
  variant: "dm_midnight" | "living_warm" | "custom";
  accentColor: string;
  headerBadge: string;
}

export interface SceneZone {
  id: string;
  label: string;
  kind: "table" | "sofa" | "stream_desk" | "door" | "window";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneSpec {
  sceneKey: string;
  caption: string;
  ambientNote: string;
  zones: SceneZone[];
}

export interface PageElement {
  id: string;
  kind: "nav_entry" | "action_button" | "hotspot" | "status_badge";
  label: string;
  placement: "header" | "quick_bar" | "canvas_overlay" | "footer";
  rect?: ElementRect | null;
  targetPageId?: string | null;
  actionId?: string | null;
  visibleWhenState: Record<string, unknown>;
  styleHint?: string | null;
}

export interface PageDef {
  id: string;
  title: string;
  layoutType: "chat" | "scene";
  subtitle: string;
  theme: PageTheme;
  sceneSpec?: SceneSpec | null;
  elements: PageElement[];
}

export interface ActionDef {
  id: string;
  name: string;
  description: string;
  requiresState: Record<string, unknown>;
  stateEffects: Record<string, unknown>;
  eventMessage: string;
  feedbackToast: string;
  onceOnly: boolean;
}

export interface WorldbookEntry {
  id: string;
  title: string;
  enabled: boolean;
  keywords: string[];
  matchMode: "any_keyword" | "all_keywords" | "always";
  requiredState: Record<string, unknown>;
  requiredPageId?: string | null;
  content: string;
  priority: number;
}

export interface CharacterDef {
  name: string;
  handle: string;
  avatarLabel: string;
  persona: string;
  speakingStyle: string;
  roommateRelation: string;
  streamTopic: string;
}

export interface OpeningDef {
  initialPageId: string;
  initialMessage: string;
  initialState: Record<string, unknown>;
}

export interface WorkContent {
  title: string;
  themeSummary: string;
  character: CharacterDef;
  opening: OpeningDef;
  actions: Record<string, ActionDef>;
  pages: Record<string, PageDef>;
  worldbook: WorldbookEntry[];
}

export interface WorkRecord {
  id: string;
  title: string;
  revision: number;
  content: WorkContent;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotRecord {
  id: string;
  workId: string;
  versionNumber: number;
  label: string;
  sourceRevision: number;
  content: WorkContent;
  createdAt: string;
}

export interface DiffItem {
  targetType: "page" | "action" | "worldbook" | "character" | "opening";
  targetId: string;
  changeType: "added" | "modified" | "deleted";
  summary: string;
  before?: unknown;
  after?: unknown;
}

export interface ValidationErrorItem {
  code: string;
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationErrorItem[];
  warnings: string[];
}

export interface EditProposal {
  id: string;
  workId: string;
  baseRevision: number;
  instruction: string;
  summary: string;
  reasoning: string;
  operations: Record<string, unknown>[];
  diffPreview: DiffItem[];
  validation: ValidationResult;
  status: "pending" | "applied" | "rejected" | "failed";
  toolTrace: Record<string, unknown>[];
  errorDetail?: string | null;
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant" | "event";
  pageId: string;
  content: string;
  createdAt: string;
  meta: Record<string, unknown>;
}

export interface WorldbookMatchTrace {
  entryId: string;
  title: string;
  enabled: boolean;
  matched: boolean;
  reason: string;
  priority: number;
  contentPreview: string;
}

export interface ContextSnapshot {
  turnId: string;
  model: string;
  isMock: boolean;
  systemPrompt: string;
  playStateSnapshot: Record<string, unknown>;
  worldbookTrace: WorldbookMatchTrace[];
  injectedWorldbookIds: string[];
  messagesSentToModel: { role: string; content: string }[];
  usage: Record<string, number>;
  createdAt: string;
}

export interface PlaySession {
  id: string;
  workId: string;
  snapshotId: string;
  snapshotLabel: string;
  snapshotVersion: number;
  currentPageId: string;
  playState: Record<string, unknown>;
  history: ConversationMessage[];
  lastContext?: ContextSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface LLMStatus {
  configured: boolean;
  baseUrl: string;
  model: string;
  allowMock: boolean;
  source: string;
}
