export type DomainId = 'workspace' | 'system' | 'sites';

export type ChatWorkspaceView = 'document' | 'automation' | 'customize';

export interface PageVersion {
  version: number;
  title: string;
  content: string;
  note?: string;
  createdAt: number;
}

export interface WorkspacePage {
  id: string;
  projectId: string | null;
  title: string;
  content: string;
  pinned: boolean;
  versions: PageVersion[];
  createdAt: number;
  updatedAt: number;
}

export type ProviderId = 'gemini' | 'bridge' | 'ollama';

export type GeminiModelId = 'gemini-2.5-flash' | 'gemini-2.5-pro' | 'gemini-3.5-flash-lite';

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

export interface ArtifactItem {
  id: string;
  sessionId: string;
  messageId: string;
  title: string;
  kind: 'html' | 'markdown' | 'code';
  language: string;
  versions: ArtifactVersion[];
  currentVersion: number;
  updatedAt: number;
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

export interface AppSettings {
  id: 'primary';
  theme: 'dark' | 'light';
  activeProvider: ProviderId;
  defaultModel: GeminiModelId;
  geminiApiKey: string;
  bridgeBaseUrl: string;
  bridgeToken: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  enableAgentTools: boolean;
  liveVoiceName: string;
}

export interface SessionGroupBuckets {
  pinned: Session[];
  today: Session[];
  yesterday: Session[];
  earlier: Session[];
}
