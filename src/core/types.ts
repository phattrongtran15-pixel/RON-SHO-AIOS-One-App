import type { MultiLayerTrace } from './cognitiveLoop';

export type DomainId = 'workspace' | 'system' | 'sites';

export type WorkspaceRole = 'owner' | 'manager' | 'member';

export type ChatWorkspaceView =
  | 'chat'
  | 'companion'
  | 'notes'
  | 'explorer'
  | 'orca_fleet'
  | 'mobile_more'
  | 'document'
  | 'bot_rooms'
  | 'local_agent'
  | 'agents_studio'
  | 'managed_browser'
  | 'artifacts'
  | 'studio'
  | 'office'
  | 'automation'
  | 'customize'
  | 'skills';

export type SystemControlTab =
  | 'specs_tree'
  | 'dashboard'
  | 'checkpoints'
  | 'uat'
  | 'automation'
  | 'customize'
  | 'governance'
  | 'gen_ledger'
  | 'capability_atlas'
  | 'sensory_hub'
  | 'manifest';

export type AiExperienceMode =
  | 'auto'
  | 'ask'
  | 'research'
  | 'create'
  | 'execute'
  | 'review'
  | 'agent'
  | 'ron';

export type SkillGroupId = '01' | '02' | '03' | '04' | '05' | '06' | '07';

export type ExecutionVerificationState =
  | 'PENDING'
  | 'IN_PROCESS'
  | 'DONE'
  | 'VERIFIED'
  | 'HOLD'
  | 'BLOCKED'
  | 'UNKNOWN';

export type ContextItemKind =
  | 'user_instruction'
  | 'active_page'
  | 'historical_memory'
  | 'retrieved_evidence'
  | 'runtime_observation'
  | 'uploaded_file'
  | 'active_skill'
  | 'mission_checkpoint';

export interface MissionStageRecord {
  id: string;
  label: string;
  expectedOutcome: string;
  state: ExecutionVerificationState;
  skillId?: string;
  executor?: string;
  evidence?: string;
  blocker?: string;
  nextAction?: string;
  updatedAt: number;
}

export interface MissionExecutionReceipt {
  id: string;
  action: string;
  executor: string;
  status: 'completed' | 'blocked' | 'denied' | 'error';
  summary: string;
  timestamp: number;
}

export interface CapabilityCandidate {
  id: string;
  trigger: string;
  label: string;
  description: string;
  template: string;
  status: 'CANDIDATE';
  duplicateOf?: string | null;
  sourceWorkId: string;
  savedCommandId?: string;
  createdAt: number;
}

export interface MissionRecord {
  workId: string;
  sessionId: string;
  title: string;
  mode: AiExperienceMode;
  state: ExecutionVerificationState;
  acceptedByHuman: boolean;
  acceptedAt?: number;
  selectedSkillIds: string[];
  stages: MissionStageRecord[];
  activePageId?: string | null;
  linkedPageIds?: string[];
  linkedArtifactIds?: string[];
  linkedSourceNames?: string[];
  executionReceipts?: MissionExecutionReceipt[];
  blocker?: string;
  nextAction?: string;
  capabilityCandidate?: CapabilityCandidate | null;
  handoffNote?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PageVersion {
  version: number;
  title: string;
  content: string;
  note?: string;
  createdAt: number;
}

export interface DocumentInlineComment {
  id: string;
  selectedText: string;
  comment: string;
  resolved: boolean;
  createdAt: number;
}

export interface WorkspacePage {
  id: string;
  projectId: string | null;
  title: string;
  content: string;
  tags?: string[];
  pinned: boolean;
  highPriority?: boolean;
  readOnlyLocked?: boolean;
  visibility?: 'internal' | 'client_shared';
  inlineComments?: DocumentInlineComment[];
  versions: PageVersion[];
  createdAt: number;
  updatedAt: number;
}

export type ProviderId = 'gemini' | 'bridge' | 'ollama';

export type GeminiModelId =
  | 'auto'
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export interface MediaAsset {
  id: string;
  kind: 'image' | 'video' | 'transcript';
  prompt: string;
  model: string;
  aspectRatio?: string | null;
  mimeType?: string | null;
  contentUrl: string;
  createdAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl?: string; // base64 data URL for images
  textContent?: string; // extracted text for text/code/pdf files
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ToolExecutionStep {
  id: string;
  name: string;
  label: string;
  status: 'pending_approval' | 'running' | 'completed' | 'denied' | 'error';
  target: string;
  params: Record<string, unknown>;
  resultSummary?: string;
  timestamp: number;
}

export interface PendingApproval {
  id: string;
  callId?: string;
  toolName: string;
  target: string;
  method: string;
  params: Record<string, unknown>;
  reason: string;
  modelParts?: unknown[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  groundingSources?: GroundingSource[];
  groundingQueries?: string[];
  followUps?: string[];
  toolSteps?: ToolExecutionStep[];
  artifactIds?: string[];
  error?: string;
  modelUsed?: string;
  providerUsed?: ProviderId;
  multiLayerTrace?: MultiLayerTrace;
}

export interface Session {
  id: string;
  title: string;
  projectId: string | null;
  pinned: boolean;
  messages: ChatMessage[];
  draft: string;
  model: string;
  roleId: string | null;
  webSearchEnabled: boolean;
  strictSourcesOnly: boolean;
  activeContextIds: string[];
  experienceMode?: AiExperienceMode;
  activeSkillId?: string | null;
  includeActivePageContext?: boolean;
  multiLayerGp07?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ArtifactVersion {
  version: number;
  content: string;
  createdAt: number;
  note?: string;
}

export type ArtifactCategory =
  | 'document'
  | 'table'
  | 'slide'
  | 'dashboard'
  | 'mini_app'
  | 'code';

export interface ArtifactEvidence {
  prompt?: string;
  queries?: string[];
  sources?: GroundingSource[];
  model?: string;
  notes?: string;
}

export interface ArtifactItem {
  id: string;
  sessionId: string;
  messageId: string;
  projectId?: string | null;
  title: string;
  kind: 'html' | 'markdown' | 'code';
  artifactCategory?: ArtifactCategory;
  language: string;
  versions: ArtifactVersion[];
  currentVersion: number;
  pinned?: boolean;
  evidence?: ArtifactEvidence;
  requiredPermissions?: string[];
  consentedVersion?: number | null;
  parentVersion?: number | null;
  verificationState?: ExecutionVerificationState;
  acceptedByHuman?: boolean;
  reworkRequestedNote?: string;
  workId?: string;
  authorityReceipt?: {
    receiptId: string;
    workId: string;
    artifactId: string;
    versionId: number;
    contentSha256: string;
    builderId: string;
    verifierId: string;
    issuedAt: number;
    signatureHex: string;
    status: 'VERIFIED' | 'HOLD' | 'REJECTED';
    note?: string;
  } | null;
  sourceHashes?: Record<string, string>;
  staleNeedsRecheck?: boolean;
  sourceModel?: string;
  createdAt?: number;
  updatedAt: number;
}

export interface ExecutionCheckpoint {
  id: string;
  targetKind: 'page' | 'artifact';
  targetId: string;
  label: string;
  titleSnapshot: string;
  contentSnapshot: string;
  versionNumber?: number;
  createdAt: number;
}

export interface PlanStepItem {
  id: string;
  title: string;
  detail: string;
  status: 'planned' | 'running' | 'done' | 'rewound';
}

export interface SourceDoc {
  id: string;
  projectId: string | null;
  name: string;
  fileType: string;
  content: string;
  enabled: boolean;
  charCount: number;
  createdAt: number;
}

export interface AiRole {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  isDefault?: boolean;
  multiLayerDefault?: boolean;
  createdAt: number;
}

export interface ContextBlock {
  id: string;
  title: string;
  content: string;
  enabledByDefault: boolean;
  createdAt: number;
}

export interface SlashCommand {
  id: string;
  trigger: string; // e.g. "/brief"
  label: string;
  description: string;
  template: string;
  createdAt: number;
}

export interface PipelineStep {
  id: string;
  name: string;
  roleId: string | null;
  promptTemplate: string; // supports {{input}} and {{prev}}
  enableWebSearch?: boolean;
}

export interface Pipeline {
  id: string;
  name: string;
  description: string;
  steps: PipelineStep[];
  createdAt: number;
  updatedAt: number;
}

export interface PipelineRunStepOutput {
  stepId: string;
  stepName: string;
  output: string;
  durationMs: number;
  error?: string;
}

export interface PipelineRun {
  id: string;
  pipelineId: string;
  pipelineName: string;
  input: string;
  outputs: PipelineRunStepOutput[];
  status: 'completed' | 'failed';
  createdAt: number;
}

export interface TriggerItem {
  id: string;
  name: string;
  method: 'GET' | 'POST';
  url: string;
  targetMode?: 'auto' | 'webhook' | 'bridge_action' | 'ollama_chat';
  headersJson: string;
  bodyJson: string;
  lastStatus?: number;
  lastRunAt?: number;
  lastResponse?: string;
  createdAt: number;
}

export interface AuditLog {
  id: string;
  action: string;
  target: string;
  decision: 'approved' | 'denied' | 'executed' | 'error';
  detail: string;
  timestamp: number;
}

export type SurfaceThemeId = 'system' | 'paper' | 'charcoal' | 'midnight' | 'sepia';
export type AccentPresetId = 'cobalt' | 'emerald' | 'violet' | 'amber' | 'rose' | 'ink';
export type FontSizeScale = 'sm' | 'md' | 'lg';
export type UiDensity = 'compact' | 'comfortable';
export type InterfaceLayoutMode = 'knowledge' | 'system_ops';
export type SendKeyBehavior = 'enter' | 'ctrl_enter';
export type MessageQueueBehavior = 'immediate' | 'queue';
export type PermissionPolicyMode = 'ask' | 'safe' | 'bounded_auto';

export type MotionPreferenceSetting = 'smooth' | 'minimal' | 'off';

export interface BrowserBookmarkItem {
  id: string;
  title: string;
  url: string;
  category: 'dashboard' | 'docs' | 'crm' | 'workspace' | 'custom';
  modeHint: 'sandbox' | 'cdp_session';
  updatedAt: number;
}

export interface AppSettings {
  id: 'primary';
  theme: 'dark' | 'light';
  surfaceTheme?: SurfaceThemeId;
  accentPreset?: AccentPresetId;
  fontSize?: FontSizeScale;
  uiDensity?: UiDensity;
  interfaceLayout?: InterfaceLayoutMode;
  motionPreference?: MotionPreferenceSetting;
  sendKey?: SendKeyBehavior;
  messageQueueMode?: MessageQueueBehavior;
  localPermissionMode?: PermissionPolicyMode;
  remotePermissionMode?: PermissionPolicyMode;
  activeProvider: ProviderId;
  defaultModel: GeminiModelId;
  geminiApiKey: string;
  bridgeBaseUrl: string;
  bridgeToken: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  enableAgentTools: boolean;
  liveVoiceName: string;
  preventSleep?: boolean;
  creditOverageEnabled?: boolean;
  syncedStyleGuide?: string;
  quarterlyGoals?: string[];
}

export interface SessionGroupBuckets {
  pinned: Session[];
  today: Session[];
  yesterday: Session[];
  earlier: Session[];
}
