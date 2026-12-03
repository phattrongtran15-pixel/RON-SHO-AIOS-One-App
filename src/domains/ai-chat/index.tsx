import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  ArrowDown,
  BookOpen,
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  FilePlus2,
  FileText,
  GitBranch,
  Globe,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  PanelRightClose,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Presentation,
  Radio,
  RefreshCw,
  Replace,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  Target,
  Terminal,
  Undo2,
  X,
} from 'lucide-react';
import {
  executeHttpViaProxy,
  isRunningOnStaticHost,
  issueServerApprovalReceipt,
  MissingApiKeyError,
  streamAiResponse,
  WORKSPACE_DOCUMENT_TOOL_NAMES,
} from '../../core/aiGateway';
import {
  createId,
  db,
  logAudit,
  persistSessionDraft,
  persistSessionUpdate,
} from '../../core/db';
import {
  appendContentToPage,
  buildSystemInstruction,
  derivePageTitleFromContent,
  deriveSessionTitle,
  extractArtifactsFromMarkdown,
  findReusableEmptySession,
  formatViTime,
  parseFollowUpsFromReply,
  patchDocumentContent,
  replacePageContent,
  wrapAiGeneratedContent,
} from '../../core/logic';
import { resolveSafeBridgeUrl } from '../../core/securityPolicy';
import {
  detectActionablePlanOrChecklist,
  resolveOneApprovalInBatch,
  resolvePersonalizedGreeting,
  type SessionApprovalBatch,
} from '../../core/shipCheckpoints';
import type {
  AiExperienceMode,
  AiRole,
  AppSettings,
  ArtifactItem,
  Attachment,
  AuditLog,
  CapabilityCandidate,
  ChatMessage,
  ChatWorkspaceView,
  ContextBlock,
  GroundingSource,
  MediaAsset,
  MissionRecord,
  PendingApproval,
  Pipeline,
  PipelineRun,
  Project,
  Session,
  SlashCommand,
  SourceDoc,
  ToolExecutionStep,
  TriggerItem,
  WorkspacePage,
} from '../../core/types';
import {
  acceptMissionByHuman,
  buildMissionHandoffMarkdown,
  buildWorkspaceV3Directive,
  createMissionRecord,
  forkSessionFromMessage,
  linkMissionAsset,
  recordMissionExecution,
  recordMissionReceipt,
  SKILL_CATALOG,
  verifyMissionStage,
} from '../../core/workspaceV3';
import {
  recordExperienceEvent,
  type RecordedActionType,
} from '../../core/teachTask';
import {
  buildAppArchitectureManifest,
  formatManifestForAiContext,
  type AppArchitectureManifest,
} from '../../core/appManifest';
import {
  buildExecutionPlanSteps,
  createExecutionCheckpoint,
  findCheckpointForRewind,
  pushCheckpoint,
} from '../../core/artifactIntelligence';
import type { ExecutionCheckpoint, PlanStepItem } from '../../core/types';
import { ArtifactCanvas } from './ArtifactCanvas';
import { ArtifactSpaceView } from './ArtifactSpaceView';
import { ChatComposer } from './ChatComposer';
import { ContextBasket } from './ContextBasket';
import { DocumentCanvas } from './DocumentCanvas';
import { MarkdownRenderer } from './MarkdownRenderer';
import { MissionExecutionPanel } from './MissionExecutionPanel';
import { NotebookDrawer } from './NotebookDrawer';
import { NotebookThreeColumnView } from './NotebookThreeColumnView';
import { SkillLibraryView } from './SkillLibraryView';
import {
  buildMultiLayerCognitiveInstruction,
  parseMultiLayerResponse,
} from '../../core/cognitiveLoop';
import {
  AGENT_PROMPTS_GALLERY,
  MEETING_TRANSFORMER_TEMPLATES,
} from '../../core/customAgentsSeries';
import {
  buildMasterInstructionsBlock,
  estimateMasterInstructionTokens,
  type MasterInstructionsConfig,
} from '../../core/masterInstructions';
import { parseNaturalScheduleCommand } from '../../core/securityGovernanceV5';
import {
  buildStrictGroundedRequest,
  detectStaleArtifacts,
} from '../../core/v5ConvergenceAuthority';
import { SuperModesBar, type ChatSuperMode } from './SuperModesBar';
import { NotesKnowledgeView } from './NotesKnowledgeView';
import { AiExplorerView } from './AiExplorerView';
import { OrcaFleetCodeRunnerView } from './OrcaFleetCodeRunnerView';
import { FriendlyErrorRetryCard } from './FriendlyErrorRetryCard';
import { ProactiveAutomationPill } from './ProactiveAutomationPill';
import {
  classifyFriendlyApiError,
  loadAutoFallbackConfig,
  saveAutoFallbackConfig,
  type FriendlyApiError,
  type ProactiveAutomationSuggestion,
} from '../../core/smartOperations';

const WorkbenchCustomize = lazy(() =>
  import('./WorkbenchCustomize').then((m) => ({ default: m.WorkbenchCustomize })),
);
const LiveVoiceOverlay = lazy(() =>
  import('./LiveVoiceOverlay').then((m) => ({ default: m.LiveVoiceOverlay })),
);
const StudioMedia = lazy(() =>
  import('./StudioMedia').then((m) => ({ default: m.StudioMedia })),
);
const WorkbenchAutomation = lazy(() =>
  import('./WorkbenchAutomation').then((m) => ({ default: m.WorkbenchAutomation })),
);
const WorkspaceOfficeHub = lazy(() =>
  import('./WorkspaceOfficeHub').then((m) => ({ default: m.WorkspaceOfficeHub })),
);
const ManagedBrowserView = lazy(() =>
  import('./ManagedBrowserView').then((m) => ({ default: m.ManagedBrowserView })),
);

interface WorkspaceDomainProps {
  workspaceView: ChatWorkspaceView;
  pages: WorkspacePage[];
  activePage: WorkspacePage | null;
  pageHistory?: string[];
  previousPage?: { id: string; title: string } | null;
  onNavigatePreviousPage?: () => void;
  activeProject: Project | null;
  sessions: Session[];
  activeSession: Session | null;
  artifacts: ArtifactItem[];
  mediaAssets: MediaAsset[];
  sources: SourceDoc[];
  roles: AiRole[];
  contexts: ContextBlock[];
  commands: SlashCommand[];
  pipelines: Pipeline[];
  pipelineRuns: PipelineRun[];
  triggers: TriggerItem[];
  auditLogs: AuditLog[];
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  bridgeConnected: boolean | null;
  isOnline: boolean;
  authUser?: User | null;
  authSignedIn: boolean;
  authDisplayName?: string | null;
  onRecheckServerStatus?: () => Promise<void> | void;
  onSyncAutomation?: (kind: 'pipeline' | 'trigger', item: Pipeline | TriggerItem) => void;
  onDeleteAutomation?: (itemId: string) => void;
  sidebarOpen: boolean;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onEditorModeChange?: (mode: 'view' | 'split' | 'edit') => void;
  onFilterByTag?: (tag: string) => void;
  onToggleSidebar: () => void;
  onOpenMobileDrawer: () => void;
  copilotModeRequest?: { mode: 'split' | 'expanded' | 'toggle-sheet'; nonce: number } | null;
  liveTriggerNonce?: number;
  pendingPromptRequest?: { prompt: string; nonce: number } | null;
  openTeachNonce?: number;
  openWorkforceNonce?: number;
  onSelectSession: (id: string) => void;
  onCreateOrReuseSession: (projectId: string | null) => Promise<Session>;
  onSyncSession: (session: Session) => void;
  onSaveMediaAsset: (asset: MediaAsset) => Promise<void>;
  onDeleteMediaAsset: (assetId: string) => Promise<void>;
  onOpenDocumentView: () => void;
  onOpenSkillLibrary: () => void;
  onOpenTeachMode?: () => void;
  onOpenAutomation?: () => void;
  onSelectPage?: (pageId: string) => void;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onDeletePage?: (page: WorkspacePage) => void;
  onCreatePage: (
    projectId?: string | null,
    initialTitle?: string,
    initialContent?: string,
  ) => Promise<WorkspacePage>;
  projects?: Project[];
  selectedArtifactId?: string | null;
  onSelectArtifactId?: (id: string | null) => void;
  onOpenArtifacts?: () => void;
  onSyncArtifact?: (art: ArtifactItem) => void;
  onDeleteArtifact?: (artId: string) => void;
  onOpenSettings: () => void;
  masterInstructions?: MasterInstructionsConfig;
  onToggleMasterInstructions?: () => void;
  onOpenPersonalization?: () => void;
  onDispatchPromptToChat?: (prompt: string) => void;
  routeBreadcrumb?: string[];
  onOpenDotHelp?: () => void;
  onOpenOrcaFleet?: () => void;
  onWorkerActivityChange?: (delta: number) => void;
  onNotify: (text: string, undoAction?: () => void) => void;
}

const COPILOT_SUGGESTIONS: Array<{ title: string; detail: string; prompt: string }> = [
  {
    title: 'Phản biện kế hoạch',
    detail: 'Soi lỗ hổng logic & giả định ẩn theo khung GP-07',
    prompt:
      'Áp dụng khung Phản biện GP-07 để chỉ ra 5 lỗ hổng logic, giả định ẩn và rủi ro lớn nhất trong tài liệu đang mở.',
  },
  {
    title: 'Lập lộ trình',
    detail: 'Tạo bảng mốc thời gian & hành động 7–30 ngày',
    prompt:
      'Dựa trên tài liệu đang mở, lập lộ trình hành động chi tiết 7–30 ngày kèm mốc thời gian, đầu ra và tiêu chí hoàn thành.',
  },
  {
    title: 'Tóm tắt báo cáo tuần',
    detail: 'Chắt lọc kết quả chính, điểm nghẽn & ưu tiên',
    prompt:
      'Tóm tắt báo cáo tuần từ tài liệu đang mở thành 3 phần: Kết quả đạt được, Điểm nghẽn cần gỡ, và Ưu tiên tuần tới.',
  },
  {
    title: 'Kiểm tra rủi ro P0',
    detail: 'Rà soát điểm đứt gãy nghiêm trọng trước khi chạy',
    prompt:
      'Kiểm tra toàn bộ rủi ro mức P0 (nghiêm trọng) trong tài liệu hiện tại và đề xuất phương án chặn trước kèm người phụ trách.',
  },
];

const MISSIONS_STORAGE_KEY = 'ron_sho_missions_v3';

function loadStoredMissions(): Record<string, MissionRecord> {
  try {
    const raw = localStorage.getItem(MISSIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, MissionRecord>) : {};
  } catch {
    return {};
  }
}

export const WorkspaceDomain: React.FC<WorkspaceDomainProps> = ({
  workspaceView,
  pages,
  activePage,
  pageHistory = [],
  previousPage = null,
  onNavigatePreviousPage,
  activeProject,
  sessions,
  activeSession,
  artifacts,
  mediaAssets,
  sources,
  roles,
  contexts,
  commands,
  pipelines,
  pipelineRuns,
  triggers,
  auditLogs,
  settings,
  serverGeminiConfigured,
  bridgeConnected,
  isOnline,
  authUser = null,
  authSignedIn,
  authDisplayName = null,
  onRecheckServerStatus,
  onSyncAutomation,
  onDeleteAutomation,
  sidebarOpen,
  focusMode = false,
  onToggleFocusMode,
  onFilterByTag,
  onToggleSidebar,
  onOpenMobileDrawer,
  copilotModeRequest,
  liveTriggerNonce,
  pendingPromptRequest,
  openTeachNonce = 0,
  openWorkforceNonce = 0,
  onSelectSession,
  onCreateOrReuseSession,
  onSyncSession,
  onSaveMediaAsset,
  onDeleteMediaAsset,
  onOpenDocumentView,
  onOpenSkillLibrary,
  onOpenTeachMode,
  onOpenAutomation,
  onEditorModeChange,
  onSelectPage,
  onUpdatePage,
  onDeletePage,
  onCreatePage,
  projects = [],
  selectedArtifactId = null,
  onSelectArtifactId,
  onOpenArtifacts,
  onSyncArtifact,
  onDeleteArtifact,
  onOpenSettings,
  masterInstructions,
  onToggleMasterInstructions,
  onOpenPersonalization,
  onDispatchPromptToChat,
  routeBreadcrumb,
  onOpenDotHelp,
  onOpenOrcaFleet,
  onWorkerActivityChange,
  onNotify,
}) => {
  const [chatSuperMode, setChatSuperMode] = useState<ChatSuperMode>('standard');
  const [focusedCodePath, setFocusedCodePath] = useState<string | null>(null);
  // Co-Pilot layout states (400px default resizable, collapsible, expandable fullscreen)
  const [copilotOpen, setCopilotOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [copilotExpanded, setCopilotExpanded] = useState(false);
  const [copilotFloating, setCopilotFloating] = useState(false);
  const [copilotWidth, setCopilotWidth] = useState(400);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);

  // V5 Fullspace Chat state: /btw side-thread, /goal loop, Auxiliary Pane + Slide Deck, Templates Gallery
  const [btwCard, setBtwCard] = useState<{
    question: string;
    answer: string;
    loading: boolean;
  } | null>(null);
  const [activeGoalLoop, setActiveGoalLoop] = useState<{
    objective: string;
    step: number;
    totalSteps: number;
    completed: boolean;
  } | null>(null);
  const [auxPaneOpen, setAuxPaneOpen] = useState(false);
  const [auxPaneTab, setAuxPaneTab] = useState<'slides' | 'artifacts' | 'terminal'>('slides');
  const [slideIndex, setSlideIndex] = useState(0);
  const [templatesGalleryOpen, setTemplatesGalleryOpen] = useState(false);
  const [galleryFilter, setGalleryFilter] = useState<'meeting' | 'prompts'>('meeting');
  const recentLocalTasks = useLiveQuery(() => db.local_agent_tasks.toArray(), []) ?? [];

  // Composer & Chat states
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingSources, setStreamingSources] = useState<GroundingSource[]>([]);
  const [streamingQueries, setStreamingQueries] = useState<string[]>([]);
  const [approvalBatchBySession, setApprovalBatchBySession] = useState<
    Record<string, SessionApprovalBatch>
  >({});
  const [expandedStepsMsgIds, setExpandedStepsMsgIds] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [recheckingServer, setRecheckingServer] = useState(false);
  const [queuedMessagesBySession, setQueuedMessagesBySession] = useState<
    Record<string, Array<{ id: string; content: string; createdAt: number }>>
  >({});
  const stoppedManuallyRef = useRef(false);
  const prevStreamingRef = useRef(false);

  // Smart Operations V5.4: Incognito Mode (strictly ephemeral) & 503 Friendly Error / Auto-Fallback
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [incognitoMessages, setIncognitoMessages] = useState<ChatMessage[]>([]);
  const [incognitoDraft, setIncognitoDraft] = useState('');
  const [friendlyErrorState, setFriendlyErrorState] = useState<{
    info: FriendlyApiError;
    retrySession: Session;
    retryHistory: ChatMessage[];
    isIncognito: boolean;
  } | null>(null);

  const recentMemoryTerms = useMemo(() => {
    if (incognitoMode) return [];
    const terms: string[] = [];
    if (activeProject?.name) terms.push(activeProject.name);
    for (const a of artifacts.slice(0, 8)) {
      if (a.title) terms.push(a.title);
    }
    for (const p of pages.slice(0, 6)) {
      if (p.title) terms.push(p.title);
    }
    return terms;
  }, [incognitoMode, activeProject?.name, artifacts, pages]);

  const staleArtifactsCount = useMemo(
    () => artifacts.filter((a) => a.staleNeedsRecheck).length,
    [artifacts],
  );

  const wipeIncognitoState = () => {
    setIncognitoMessages([]);
    setIncognitoDraft('');
    setFriendlyErrorState(null);
  };

  const handleToggleIncognito = () => {
    if (incognitoMode) {
      wipeIncognitoState();
      setIncognitoMode(false);
      onNotify('Đã thoát Chế độ Ẩn danh và xóa sạch toàn bộ nội dung tạm thời.');
    } else {
      wipeIncognitoState();
      setIncognitoMode(true);
      onNotify('Đã bật Chế độ Ẩn danh · Không lưu lịch sử, bộ nhớ hay gửi tín hiệu sang Dot.');
    }
  };

  const activeApprovalBatch = activeSession
    ? approvalBatchBySession[activeSession.id] ?? null
    : null;
  const pendingApprovals = activeApprovalBatch?.proposals ?? [];
  const activeQueuedMessages = activeSession
    ? queuedMessagesBySession[activeSession.id] ?? []
    : [];

  // Capability drawers & overlays
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [notebookThreeColOpen, setNotebookThreeColOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [openArtifactId, setOpenArtifactId] = useState<string | null>(null);
  const [artifactWidthPercent, setArtifactWidthPercent] = useState(48);

  const [keySetupPromptOpen, setKeySetupPromptOpen] = useState(false);
  const [missionPanelMode, setMissionPanelMode] = useState<'auto' | 'open' | 'closed'>('auto');
  const [missionsBySession, setMissionsBySession] = useState<Record<string, MissionRecord>>(() =>
    loadStoredMissions(),
  );

  // Plan–Execute–Rewind (B06 + B10) state
  const [planModeEnabled, setPlanModeEnabled] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<{
    prompt: string;
    steps: PlanStepItem[];
  } | null>(null);
  const [checkpoints, setCheckpoints] = useState<ExecutionCheckpoint[]>([]);
  const [expandedMultiLayerMsgIds, setExpandedMultiLayerMsgIds] = useState<Record<string, boolean>>({});

  const activeRoleObj = useMemo(
    () => roles.find((r) => r.id === activeSession?.roleId) ?? roles.find((r) => r.isDefault) ?? null,
    [roles, activeSession?.roleId],
  );
  const multiLayerGp07Enabled =
    activeSession?.multiLayerGp07 ?? Boolean(activeRoleObj?.multiLayerDefault);

  const handleSelectRoleWithMultiLayer = (roleId: string | null) => {
    const picked = roles.find((r) => r.id === roleId);
    void updateActiveSession({
      roleId,
      multiLayerGp07: Boolean(picked?.multiLayerDefault),
    });
  };

  const renderMultiLayerTraceCard = (msg: ChatMessage) => {
    const trace = msg.multiLayerTrace;
    if (!trace || !trace.hasStructuredLayers) return null;
    const isExpanded = Boolean(expandedMultiLayerMsgIds[msg.id]);
    return (
      <div className="rounded-xl border border-amber-500/25 bg-[var(--bg-elevated)]/75 text-xs">
        <button
          type="button"
          data-testid="multilayer-disclosure-btn"
          aria-expanded={isExpanded}
          onClick={() =>
            setExpandedMultiLayerMsgIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
          }
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-400">
            <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
            <span>Xem quá trình phản biện (3 bước · GP-07)</span>
          </span>
          <span className="inline-flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            {trace.confidencePct != null && (
              <span className="font-mono tabular-nums">
                Tin cậy: {trace.confidencePct}% ({trace.confidenceLabel})
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
        {isExpanded && (
          <div
            data-testid="multilayer-disclosure-body"
            className="space-y-3 border-t border-[var(--border-hairline)] px-3.5 py-3 text-[12px]"
          >
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Bước 1 · Nhập vai phân tích &amp; đề xuất
              </div>
              <div className="whitespace-pre-wrap text-[var(--text-secondary)]">
                {trace.layer1Analysis}
              </div>
            </div>
            <div className="border-t border-[var(--border-hairline)] pt-2.5">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-amber-400">
                Bước 2 · Tự phản biện GP-07 (giả định ẩn &amp; rủi ro)
              </div>
              <div className="whitespace-pre-wrap text-[var(--text-secondary)]">
                {trace.layer2Critique}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const handleRewindCheckpoint = async (checkpointId?: string) => {
    const cp = findCheckpointForRewind(checkpoints, checkpointId);
    if (!cp) return;
    if (cp.targetKind === 'page') {
      await onUpdatePage(cp.targetId, {
        title: cp.titleSnapshot,
        content: cp.contentSnapshot,
        updatedAt: Date.now(),
      });
      await logAudit({
        action: 'rewind_checkpoint',
        target: cp.titleSnapshot || cp.targetId,
        decision: 'executed',
        detail: `Rewind 1 chạm về mốc: ${cp.label}`,
      });
      setCheckpoints((prev) => prev.filter((item) => item.id !== cp.id));
      onNotify(`Đã quay lại (Rewind) mốc "${cp.label}".`);
    }
  };

  // Live Teach a Task active recorder session (persisted in IndexedDB)
  const activeLearningSession = useLiveQuery(
    async () => {
      const all = await db.learning_sessions.orderBy('updatedAt').reverse().toArray();
      return all.find((s) => s.status === 'recording' || s.status === 'paused') ?? null;
    },
    [],
  ) ?? null;

  const handleRecordWorkspaceEvent = async (eventInput: {
    actionType: RecordedActionType;
    semanticTarget: string;
    inputRef: string;
    beforeState: string;
    afterState: string;
    expectedEffect: string;
    actualObservedEffect: string;
    evidenceRef: string;
  }) => {
    const all = await db.learning_sessions.orderBy('updatedAt').reverse().toArray();
    const recording = all.find((s) => s.status === 'recording');
    if (!recording) return;
    const updated = recordExperienceEvent(recording, {
      ...eventInput,
      targetContext: 'Document Workspace (RON-SHO One-App)',
      permissionScope: recording.permissionScope,
    });
    await db.learning_sessions.put(updated);
  };

  useEffect(() => {
    try {
      localStorage.setItem(MISSIONS_STORAGE_KEY, JSON.stringify(missionsBySession));
    } catch {
      // ignore quota errors
    }
  }, [missionsBySession]);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const sessionMenuRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const resizingCopilotRef = useRef(false);
  const resizingArtifactRef = useRef(false);
  const handledPromptNonceRef = useRef<number>(0);

  // Sync Co-Pilot display mode when triggered from Sidebar / Mobile Bottom Bar
  useEffect(() => {
    if (!copilotModeRequest) return;
    if (copilotModeRequest.mode === 'expanded') {
      setCopilotOpen(true);
      setCopilotExpanded(true);
    } else if (copilotModeRequest.mode === 'toggle-sheet') {
      setCopilotExpanded(false);
      setCopilotOpen((prev) => !prev);
    } else {
      setCopilotExpanded(false);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setCopilotOpen(false);
      }
    }
  }, [copilotModeRequest]);

  // Auto-dismiss Co-Pilot sheet when resizing from desktop down to mobile (< 768px)
  const wasDesktopRef = useRef<boolean>(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  useEffect(() => {
    const onResize = () => {
      const isDesktop = window.innerWidth >= 768;
      if (wasDesktopRef.current && !isDesktop) {
        setCopilotOpen(false);
        setCopilotExpanded(false);
      }
      wasDesktopRef.current = isDesktop;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Open Live Voice / Meetings overlay when triggered from Sidebar Tier 3 or Ctrl+K
  useEffect(() => {
    if (!liveTriggerNonce) return;
    setLiveOpen(true);
  }, [liveTriggerNonce]);

  // Close session switcher dropdown on outside click
  useEffect(() => {
    if (!sessionMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sessionMenuRef.current && !sessionMenuRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [sessionMenuOpen]);

  // Global mouse move / up for panel resizing
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (resizingCopilotRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const nextWidth = Math.round(rect.right - e.clientX);
        setCopilotWidth(Math.max(340, Math.min(620, nextWidth)));
      } else if (resizingArtifactRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const pct = ((rect.right - e.clientX) / rect.width) * 100;
        setArtifactWidthPercent(Math.max(32, Math.min(68, pct)));
      }
    };
    const onMouseUp = () => {
      resizingCopilotRef.current = false;
      resizingArtifactRef.current = false;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  // Scoped sources for current project
  const scopedProjectId = activePage?.projectId ?? activeProject?.id ?? null;
  const projectSources = useMemo(
    () => sources.filter((s) => s.projectId === scopedProjectId),
    [sources, scopedProjectId],
  );
  const enabledSources = useMemo(
    () => projectSources.filter((s) => s.enabled),
    [projectSources],
  );

  // Knowledge Freshness watcher: flag dependent artifacts STALE_NEEDS_RECHECK when source hash changes
  useEffect(() => {
    const trackedArtifacts = artifacts.filter(
      (a) => a.sourceHashes && Object.keys(a.sourceHashes).length > 0,
    );
    if (trackedArtifacts.length === 0) return;
    let cancelled = false;
    void detectStaleArtifacts(trackedArtifacts, sources).then(async (report) => {
      if (cancelled) return;
      for (const art of trackedArtifacts) {
        const res = report[art.id];
        if (res?.stale && !art.staleNeedsRecheck) {
          await db.artifacts.update(art.id, {
            staleNeedsRecheck: true,
            verificationState: 'UNKNOWN',
            acceptedByHuman: false,
            updatedAt: Date.now(),
          });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sources, artifacts]);

  const activeRole = useMemo(() => {
    if (!activeSession?.roleId) {
      return roles.find((r) => r.isDefault) ?? roles[0] ?? null;
    }
    return roles.find((r) => r.id === activeSession.roleId) ?? roles[0] ?? null;
  }, [roles, activeSession?.roleId]);

  const activeContexts = useMemo(() => {
    const ids = activeSession?.activeContextIds ?? [];
    return contexts.filter((c) => ids.includes(c.id));
  }, [contexts, activeSession?.activeContextIds]);

  const openArtifact = useMemo(
    () => artifacts.find((a) => a.id === openArtifactId) ?? null,
    [artifacts, openArtifactId],
  );

  const experienceMode: AiExperienceMode = activeSession?.experienceMode ?? 'auto';
  const activeSkillId = activeSession?.activeSkillId ?? null;
  const activeSkill = useMemo(
    () => (activeSkillId ? SKILL_CATALOG.find((s) => s.id === activeSkillId) ?? null : null),
    [activeSkillId],
  );
  const includeActivePage = activeSession?.includeActivePageContext !== false;
  const activeMission = activeSession ? missionsBySession[activeSession.id] ?? null : null;

  const ensureMissionForSession = (session: Session, modeOverride?: AiExperienceMode): MissionRecord => {
    const existing = missionsBySession[session.id];
    if (existing) return existing;
    const created = linkMissionAsset(
      createMissionRecord({
        sessionId: session.id,
        title: session.title || activePage?.title || 'Nhiệm vụ RON-SHO',
        mode: modeOverride ?? session.experienceMode ?? 'ron',
        selectedSkillIds: session.activeSkillId ? [session.activeSkillId] : [],
      }),
      {
        pageId: activePage?.id ?? null,
        sourceNames: enabledSources.map((s) => s.name),
      },
    );
    setMissionsBySession((prev) => ({ ...prev, [session.id]: created }));
    return created;
  };

  const handleSelectExperienceMode = async (mode: AiExperienceMode) => {
    const session = await ensureSession();
    await persistSessionUpdate(session.id, { experienceMode: mode });
    const updated = await db.sessions.get(session.id);
    if (updated) onSyncSession(updated);
    if (mode === 'ron' || mode === 'execute' || mode === 'agent') {
      ensureMissionForSession({ ...session, experienceMode: mode }, mode);
    }
  };

  const handleSelectActiveSkill = async (skillId: string | null, openCopilotAfter = false) => {
    const session = await ensureSession();
    await persistSessionUpdate(session.id, { activeSkillId: skillId });
    const updated = await db.sessions.get(session.id);
    if (updated) onSyncSession(updated);
    if (skillId) {
      const sk = SKILL_CATALOG.find((s) => s.id === skillId);
      if (sk) onNotify(`Đã kích hoạt kỹ năng [${sk.groupId}] ${sk.name} trong Co-Pilot.`);
      if (openCopilotAfter) {
        onOpenDocumentView();
        setCopilotOpen(true);
      }
    } else {
      onNotify('Đã gỡ kỹ năng khỏi phiên Co-Pilot hiện tại.');
    }
  };

  const runtimeSnapshot = useMemo(
    () => ({
      settings,
      serverGeminiConfigured,
      bridgeConnected,
      isOnline,
      enabledSourcesCount: enabledSources.length,
      webSearchEnabled: activeSession?.webSearchEnabled ?? false,
      authSignedIn,
      isStaticHost: isRunningOnStaticHost(),
    }),
    [
      settings,
      serverGeminiConfigured,
      bridgeConnected,
      isOnline,
      enabledSources.length,
      activeSession?.webSearchEnabled,
      authSignedIn,
    ],
  );

  // Honest provider readiness check (supports both server key & browser BYOK on GitHub Pages)
  const missingProviderNotice = useMemo(() => {
    if (settings.activeProvider === 'gemini') {
      if (!serverGeminiConfigured && !settings.geminiApiKey.trim()) {
        return {
          title: 'Chưa cấu hình Gemini API Key',
          detail:
            'Nhập Gemini API Key trong Cài đặt để trò chuyện trực tiếp từ trình duyệt (không lỗi mạng).',
        };
      }
      return null;
    }
    if (settings.activeProvider === 'bridge' && !settings.bridgeBaseUrl.trim()) {
      return {
        title: 'Chưa cấu hình RON-SHO Bridge PC',
        detail: 'Nhập Base URL và Token trong Cài đặt để kết nối Bridge PC.',
      };
    }
    return null;
  }, [settings, serverGeminiConfigured]);

  const scrollToBottom = (smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    if (isStreaming && isNearBottomRef.current) {
      scrollToBottom(false);
    }
  }, [streamingContent, isStreaming]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= 80;
    setShowScrollBottom(distanceFromBottom > 120);
  };

  const ensureSession = async (): Promise<Session> => {
    if (activeSession) return activeSession;
    return await onCreateOrReuseSession(scopedProjectId);
  };

  const updateActiveSession = async (patch: Partial<Session>) => {
    const session = await ensureSession();
    await persistSessionUpdate(session.id, patch);
    const updated = await db.sessions.get(session.id);
    if (updated) onSyncSession(updated);
  };

  const handleDraftChange = async (val: string) => {
    if (incognitoMode) {
      setIncognitoDraft(val);
      return;
    }
    const session = await ensureSession();
    await persistSessionDraft(session.id, val);
  };

  const executeWorkspaceDocumentTool = async (
    proposal: PendingApproval,
  ): Promise<{
    step: ToolExecutionStep;
    response: Record<string, unknown>;
  }> => {
    const args = proposal.params ?? {};
    let currentPage: WorkspacePage | null = activePage
      ? (await db.pages.get(activePage.id)) ?? activePage
      : null;

    const makeUndoCallback = (snapshot: WorkspacePage) => () => {
      void db.pages.update(snapshot.id, {
        title: snapshot.title,
        content: snapshot.content,
        versions: snapshot.versions,
        updatedAt: snapshot.updatedAt,
      });
    };

    try {
      if (proposal.toolName === 'create_new_document_page') {
        const title = String(args.title || 'Trang mới từ AI').trim();
        const rawContent = String(args.content || '').trim();
        const content = rawContent ? wrapAiGeneratedContent(rawContent) : '';
        const created = await onCreatePage(scopedProjectId, title, content);
        onNotify(`AI đã tạo trang mới “${created.title}”.`);
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: `Tạo trang mới: ${created.title}`,
            status: 'completed',
            target: created.title,
            params: args,
            resultSummary: `Đã tạo và mở trang “${created.title}”`,
            timestamp: Date.now(),
          },
          response: { ok: true, pageId: created.id, title: created.title },
        };
      }

      if (proposal.toolName === 'inspect_app_architecture') {
        let liveManifest: AppArchitectureManifest | null = null;
        if (!isRunningOnStaticHost()) {
          try {
            const resp = await fetch('/api/system/manifest');
            if (resp.ok) {
              const payload = (await resp.json()) as {
                ok?: boolean;
                manifest?: AppArchitectureManifest;
              };
              if (payload.ok && payload.manifest) {
                liveManifest = {
                  ...payload.manifest,
                  runtime: {
                    ...payload.manifest.runtime,
                    bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
                    ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
                    authSignedIn,
                    authEmail: authDisplayName ?? null,
                  },
                };
              }
            }
          } catch {
            // fallback to client registry
          }
        }
        const manifestObj =
          liveManifest ??
          buildAppArchitectureManifest({
            serverGeminiConfigured,
            bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
            ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
            authSignedIn,
            authEmail: authDisplayName ?? null,
            deploymentMode: isRunningOnStaticHost() ? 'static-browser' : 'fullstack-server',
          });
        const summaryText = formatManifestForAiContext(manifestObj);
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: 'Tự soi kiến trúc ứng dụng (Self-Aware Manifest)',
            status: 'completed',
            target: `${manifestObj.frontendModules.length} modules · ${manifestObj.backendRoutes.length} API routes`,
            params: args,
            resultSummary: `Đã đọc bản đồ kiến trúc ${manifestObj.version} (${manifestObj.backendRoutes.length} tuyến API thật)`,
            timestamp: Date.now(),
          },
          response: { ok: true, manifestSummary: summaryText, manifest: manifestObj },
        };
      }

      if (!currentPage) {
        currentPage = await onCreatePage(
          scopedProjectId,
          String(args.title || 'Trang mới từ AI'),
          '',
        );
      }

      const prevSnapshot: WorkspacePage = { ...currentPage };
      // Auto-capture Plan-Execute-Rewind checkpoint before any document mutation (B06/B10)
      setCheckpoints((prev) =>
        pushCheckpoint(
          prev,
          createExecutionCheckpoint({
            id: createId('cp'),
            targetKind: 'page',
            targetId: prevSnapshot.id,
            label: `Trước ${proposal.toolName}: ${prevSnapshot.title || 'Trang hiện tại'}`,
            titleSnapshot: prevSnapshot.title,
            contentSnapshot: prevSnapshot.content,
          }),
        ),
      );

      if (proposal.toolName === 'update_document_title') {
        const nextTitle = String(args.title || '').trim();
        if (!nextTitle) throw new Error('Tiêu đề mới không được để trống.');
        await onUpdatePage(currentPage.id, { title: nextTitle, updatedAt: Date.now() });
        onNotify(`AI đã đổi tiêu đề thành “${nextTitle}”.`, makeUndoCallback(prevSnapshot));
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: `Đổi tiêu đề trang`,
            status: 'completed',
            target: nextTitle,
            params: args,
            resultSummary: `Tiêu đề mới: “${nextTitle}”`,
            timestamp: Date.now(),
          },
          response: { ok: true, title: nextTitle },
        };
      }

      if (proposal.toolName === 'replace_document_content') {
        const nextContent = wrapAiGeneratedContent(String(args.content || ''));
        const summary = String(args.summary || 'AI cập nhật nội dung trang');
        const nextPage = replacePageContent(currentPage, nextContent, summary);
        await onUpdatePage(currentPage.id, {
          content: nextPage.content,
          versions: nextPage.versions,
          updatedAt: nextPage.updatedAt,
        });
        onNotify(`AI đã cập nhật toàn bộ trang “${currentPage.title}”.`, makeUndoCallback(prevSnapshot));
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: 'Cập nhật nội dung trang',
            status: 'completed',
            target: currentPage.title || 'Trang hiện tại',
            params: args,
            resultSummary: summary,
            timestamp: Date.now(),
          },
          response: { ok: true, charCount: nextPage.content.length, summary },
        };
      }

      if (proposal.toolName === 'append_document_section') {
        const rawHeading = String(args.heading || '').trim();
        const headingLine = rawHeading
          ? rawHeading.startsWith('#')
            ? rawHeading
            : `## ${rawHeading}`
          : '';
        const body = String(args.content || '').trim();
        const rawAddition = [headingLine, body].filter(Boolean).join('\n\n');
        const addition = wrapAiGeneratedContent(rawAddition);
        const nextPage = appendContentToPage(
          currentPage,
          addition,
          rawHeading ? `AI bổ sung mục: ${rawHeading}` : 'AI bổ sung nội dung',
        );
        await onUpdatePage(currentPage.id, {
          content: nextPage.content,
          versions: nextPage.versions,
          updatedAt: nextPage.updatedAt,
        });
        onNotify(
          rawHeading ? `AI đã thêm mục “${rawHeading}”.` : 'AI đã bổ sung nội dung vào trang.',
          makeUndoCallback(prevSnapshot),
        );
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: rawHeading ? `Bổ sung mục: ${rawHeading}` : 'Bổ sung nội dung vào trang',
            status: 'completed',
            target: currentPage.title || 'Trang hiện tại',
            params: args,
            resultSummary: `Đã thêm ${addition.length} ký tự vào cuối trang`,
            timestamp: Date.now(),
          },
          response: { ok: true, addedChars: addition.length },
        };
      }

      if (proposal.toolName === 'patch_document_section') {
        const targetText = String(args.target_text || '');
        const rawReplacement = String(args.replacement_text || '');
        const replacementText = rawReplacement.trim()
          ? wrapAiGeneratedContent(rawReplacement)
          : rawReplacement;
        const summary = String(args.summary || 'AI chỉnh sửa một phần tài liệu');
        const patched = patchDocumentContent(currentPage.content, targetText, replacementText);
        if (!patched.ok) {
          return {
            step: {
              id: proposal.id,
              name: proposal.toolName,
              label: 'Chỉnh sửa mục trong trang',
              status: 'error',
              target: currentPage.title || 'Trang hiện tại',
              params: args,
              resultSummary: patched.error,
              timestamp: Date.now(),
            },
            response: { ok: false, error: patched.error },
          };
        }
        const nextPage = replacePageContent(currentPage, patched.content, summary);
        await onUpdatePage(currentPage.id, {
          content: nextPage.content,
          versions: nextPage.versions,
          updatedAt: nextPage.updatedAt,
        });
        onNotify(`AI đã chỉnh sửa trang “${currentPage.title}”.`, makeUndoCallback(prevSnapshot));
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: 'Chỉnh sửa đoạn trong trang',
            status: 'completed',
            target: currentPage.title || 'Trang hiện tại',
            params: args,
            resultSummary: summary,
            timestamp: Date.now(),
          },
          response: { ok: true, summary },
        };
      }

      if (proposal.toolName === 'insert_diagram_block') {
        const title = String(args.title || '').trim();
        const rawType = String(args.diagram_type || 'mermaid').trim().toLowerCase();
        const fenceLang = rawType === 'ascii' ? 'ascii' : 'mermaid';
        const code = String(args.diagram_code || '')
          .replace(/^```[a-zA-Z]*\n?/, '')
          .replace(/\n?```$/, '')
          .trim();
        const block = wrapAiGeneratedContent(
          `${title ? `## ${title}\n\n` : ''}\`\`\`${fenceLang}\n${code}\n\`\`\``,
        );
        const nextPage = appendContentToPage(
          currentPage,
          block,
          title ? `AI chèn sơ đồ: ${title}` : 'AI chèn sơ đồ kiến trúc',
        );
        await onUpdatePage(currentPage.id, {
          content: nextPage.content,
          versions: nextPage.versions,
          updatedAt: nextPage.updatedAt,
        });
        onNotify(
          title ? `AI đã chèn sơ đồ “${title}” vào trang.` : 'AI đã chèn sơ đồ mới vào trang.',
          makeUndoCallback(prevSnapshot),
        );
        return {
          step: {
            id: proposal.id,
            name: proposal.toolName,
            label: title ? `Chèn sơ đồ: ${title}` : 'Chèn sơ đồ Mermaid / Kiến trúc',
            status: 'completed',
            target: currentPage.title || 'Trang hiện tại',
            params: args,
            resultSummary: `Đã chèn khối ${fenceLang.toUpperCase()} vào tài liệu`,
            timestamp: Date.now(),
          },
          response: { ok: true, fenceLang },
        };
      }

      return {
        step: {
          id: proposal.id,
          name: proposal.toolName,
          label: proposal.toolName,
          status: 'error',
          target: 'Tài liệu',
          params: args,
          resultSummary: 'Công cụ không được hỗ trợ.',
          timestamp: Date.now(),
        },
        response: { ok: false, error: 'Unsupported workspace tool' },
      };
    } catch (toolErr: unknown) {
      const msg = toolErr instanceof Error ? toolErr.message : 'Lỗi thực thi công cụ tài liệu.';
      return {
        step: {
          id: proposal.id,
          name: proposal.toolName,
          label: proposal.toolName,
          status: 'error',
          target: currentPage?.title || 'Tài liệu',
          params: args,
          resultSummary: msg,
          timestamp: Date.now(),
        },
        response: { ok: false, error: msg },
      };
    }
  };

  const runAssistantTurn = async (
    session: Session,
    historyMessages: ChatMessage[],
    extraContents?: Array<Record<string, unknown>>,
    accumulatedSteps: ToolExecutionStep[] = [],
    toolDepth: number = 0,
    options?: {
      modelOverride?: string;
      skipSimulated503?: boolean;
      isIncognitoTurn?: boolean;
      isFallbackAttempt?: boolean;
    },
  ) => {
    const isIncognitoTurn = Boolean(options?.isIncognitoTurn ?? incognitoMode);
    const effectiveModel = options?.modelOverride || session.model || settings.defaultModel;
    const controller = new AbortController();
    abortRef.current = controller;
    setFriendlyErrorState(null);
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingSources([]);
    setStreamingQueries([]);
    setApprovalBatchBySession((prev) => {
      if (!(session.id in prev)) return prev;
      const next = { ...prev };
      delete next[session.id];
      return next;
    });

    const freshActivePage =
      session.includeActivePageContext !== false && activePage
        ? (await db.pages.get(activePage.id)) ?? activePage
        : null;

    const currentMission = missionsBySession[session.id] ?? null;
    const executorLabel =
      settings.activeProvider === 'gemini'
        ? `Gemini (${session.model || settings.defaultModel})`
        : settings.activeProvider === 'bridge'
          ? 'RON-SHO Bridge PC'
          : `Ollama (${settings.ollamaModel})`;

    if (
      currentMission ||
      session.experienceMode === 'ron' ||
      session.experienceMode === 'execute' ||
      session.experienceMode === 'agent'
    ) {
      const baseMission =
        currentMission ??
        createMissionRecord({
          sessionId: session.id,
          title: session.title || freshActivePage?.title || 'Nhiệm vụ RON-SHO',
          mode: session.experienceMode ?? 'ron',
          selectedSkillIds: session.activeSkillId ? [session.activeSkillId] : [],
        });
      const runningMission = recordMissionExecution(baseMission, {
        status: 'running',
        executor: executorLabel,
        skillId: session.activeSkillId ?? undefined,
        evidence: 'Đang chạy truy vấn tới runtime thực tế…',
      });
      setMissionsBySession((prev) => ({ ...prev, [session.id]: runningMission }));
    }

    const latestUserPrompt =
      [...historyMessages].reverse().find((m) => m.role === 'user')?.content ?? '';

    const baseInstruction = buildSystemInstruction({
      role: activeRole,
      contexts: activeContexts,
      sources: enabledSources,
      strictSourcesOnly: session.strictSourcesOnly,
      webSearchEnabled: session.webSearchEnabled,
      activePage: freshActivePage,
      queryHint: latestUserPrompt,
    });
    const v3Directive = buildWorkspaceV3Directive({
      mode: session.experienceMode ?? 'auto',
      activeSkillId: session.activeSkillId ?? null,
      workId: currentMission?.workId ?? null,
    });
    const useMultiLayerGp07 = session.multiLayerGp07 ?? Boolean(activeRole?.multiLayerDefault);
    const multiLayerDirective = useMultiLayerGp07
      ? `\n\n${buildMultiLayerCognitiveInstruction(activeRole?.name)}`
      : '';
    const masterBlock = masterInstructions
      ? buildMasterInstructionsBlock(masterInstructions)
      : '';
    const backgroundSystemPrompt = `${baseInstruction}\n\n${v3Directive}${multiLayerDirective}`;

    // Case 04 Strict Grounding Enforcer at Request Builder level
    const groundedReq = buildStrictGroundedRequest({
      strictSourcesOnly: Boolean(session.strictSourcesOnly),
      userPrompt: latestUserPrompt,
      history: historyMessages,
      sources: projectSources,
      backgroundSystemPrompt,
      masterInstructionsBlock: masterBlock,
      enableWebSearch: session.webSearchEnabled,
      enableTools: settings.enableAgentTools,
    });

    let capturedSources: GroundingSource[] = [];
    let capturedQueries: string[] = [];
    let capturedProposals: PendingApproval[] = [];
    let rawReply = '';

    try {
      // Optional test hook from Settings to verify 503 Friendly Card & Auto-Fallback immediately
      const fbCfg = loadAutoFallbackConfig();
      if (fbCfg.simulate503NextTurn && !options?.skipSimulated503) {
        saveAutoFallbackConfig({ ...fbCfg, simulate503NextTurn: false });
        throw new Error(
          '{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}',
        );
      }

      if (effectiveModel === 'local_fallback') {
        rawReply =
          `**[Chế độ Local Fallback — GP-02]**\n\nModel Cloud đang quá tải tạm thời. Hệ thống đã giữ nguyên yêu cầu gốc của bạn mà không làm gián đoạn luồng làm việc:\n\n> ${latestUserPrompt}\n\n- Bạn có thể tiếp tục chỉnh sửa prompt, mở Kho Artifact hoặc bấm chọn lại model Cloud khi dịch vụ ổn định.\n- Trạng thái trung thực (GP-02): Phản hồi dự phòng cục bộ, chưa gọi mô hình Cloud.`;
      } else {
        rawReply = await streamAiResponse({
          settings,
          serverGeminiConfigured,
          model: effectiveModel,
          messages: groundedReq.messages,
          systemInstruction: groundedReq.systemInstruction,
          enableWebSearch: groundedReq.enableWebSearch,
          enableTools: groundedReq.enableTools,
          extraContents,
          signal: controller.signal,
          onChunk: (delta) => {
            setStreamingContent((prev) => prev + delta);
          },
          onGrounding: (srcs, qs) => {
            capturedSources = srcs;
            capturedQueries = qs;
            setStreamingSources(srcs);
            setStreamingQueries(qs);
          },
          onFunctionCalls: (proposals) => {
            capturedProposals = proposals;
          },
        });
      }

      if (capturedProposals.length > 0) {
        const docProposals = capturedProposals.filter((p) =>
          WORKSPACE_DOCUMENT_TOOL_NAMES.has(p.toolName),
        );
        const externalProposals = capturedProposals.filter(
          (p) => !WORKSPACE_DOCUMENT_TOOL_NAMES.has(p.toolName),
        );

        // Execute safe, reversible local Document Authoring Tools autonomously like Notion AI
        if (docProposals.length > 0 && toolDepth < 4) {
          const nextSteps = [...accumulatedSteps];
          const fnResponses: Array<Record<string, unknown>> = [];

          for (const dp of docProposals) {
            const executed = await executeWorkspaceDocumentTool(dp);
            nextSteps.push(executed.step);
            fnResponses.push({
              functionResponse: {
                id: dp.callId,
                name: dp.toolName,
                response: executed.response,
              },
            });
          }

          const nextExtra: Array<Record<string, unknown>> = [...(extraContents ?? [])];
          if (docProposals[0].modelParts) {
            nextExtra.push({ role: 'model', parts: docProposals[0].modelParts });
          }
          nextExtra.push({ role: 'user', parts: fnResponses });

          if (externalProposals.length === 0) {
            await runAssistantTurn(
              session,
              historyMessages,
              nextExtra,
              nextSteps,
              toolDepth + 1,
            );
            return;
          }
          accumulatedSteps = nextSteps;
        }

        if (externalProposals.length > 0) {
          const newSteps: ToolExecutionStep[] = externalProposals.map((p) => ({
            id: p.id,
            name: p.toolName,
            label:
              p.toolName === 'call_bridge_pc'
                ? `Gọi Bridge PC (${p.method})`
                : `Gọi Webhook (${p.method})`,
            status: 'pending_approval',
            target: p.target,
            params: p.params,
            timestamp: Date.now(),
          }));
          const batch: SessionApprovalBatch = {
            proposals: externalProposals,
            resolvedResponses: [],
            modelParts: externalProposals[0]?.modelParts,
            steps: [...accumulatedSteps, ...newSteps],
          };
          setApprovalBatchBySession((prev) => ({
            ...prev,
            [session.id]: batch,
          }));
          setMissionsBySession((prev) => {
            const m = prev[session.id];
            if (!m) return prev;
            return {
              ...prev,
              [session.id]: recordMissionExecution(m, {
                status: 'hold',
                executor: executorLabel,
                evidence: `Tạm dừng chờ con người duyệt ${externalProposals.length} công cụ bên ngoài`,
                nextAction: 'Nhấn "Cho phép" hoặc "Từ chối" trên thẻ phê duyệt',
              }),
            };
          });
          setIsStreaming(false);
          return;
        }
      }

      const { cleanText, followUps } = parseFollowUpsFromReply(rawReply);
      const assistantMsgId = createId('msg');

      // Detect Canvas Artifacts (HTML, substantial code, long markdown)
      const detected = extractArtifactsFromMarkdown(cleanText);
      const savedArtifactIds: string[] = [];

      for (const draft of detected) {
        const inferCategory =
          draft.kind === 'html'
            ? /dashboard|kpi|chart|biểu đồ/i.test(`${draft.title} ${draft.content}`)
              ? ('dashboard' as const)
              : /<table/i.test(draft.content)
                ? ('table' as const)
                : ('mini_app' as const)
            : draft.kind === 'markdown'
              ? ('document' as const)
              : ('code' as const);

        const existingArt = artifacts.find(
          (a) => a.sessionId === session.id && a.title === draft.title,
        );
        if (existingArt) {
          const nextVer =
            Math.max(...existingArt.versions.map((v) => v.version), 0) + 1;
          const updatedArt: ArtifactItem = {
            ...existingArt,
            projectId: existingArt.projectId ?? scopedProjectId ?? null,
            artifactCategory: existingArt.artifactCategory ?? inferCategory,
            versions: [
              ...existingArt.versions,
              {
                version: nextVer,
                content: draft.content,
                note: `AI cập nhật v${nextVer}`,
                createdAt: Date.now(),
              },
            ],
            currentVersion: nextVer,
            evidence: {
              prompt: latestUserPrompt || existingArt.evidence?.prompt,
              queries: capturedQueries.length > 0 ? capturedQueries : existingArt.evidence?.queries,
              sources: capturedSources.length > 0 ? capturedSources : existingArt.evidence?.sources,
              model: session.model || settings.defaultModel,
            },
            verificationState: 'UNKNOWN',
            acceptedByHuman: false,
            workId: currentMission?.workId ?? existingArt.workId,
            sourceModel: session.model || settings.defaultModel,
            updatedAt: Date.now(),
          };
          await db.artifacts.put(updatedArt);
          onSyncArtifact?.(updatedArt);
          savedArtifactIds.push(existingArt.id);
        } else {
          const artId = createId('art');
          const nowTs = Date.now();
          const newArt: ArtifactItem = {
            id: artId,
            sessionId: session.id,
            messageId: assistantMsgId,
            projectId: scopedProjectId ?? null,
            title: draft.title,
            kind: draft.kind,
            artifactCategory: inferCategory,
            language: draft.language,
            versions: [{ version: 1, content: draft.content, note: 'Khởi tạo từ AI', createdAt: nowTs }],
            currentVersion: 1,
            evidence: {
              prompt: latestUserPrompt,
              queries: capturedQueries.length > 0 ? capturedQueries : undefined,
              sources: capturedSources.length > 0 ? capturedSources : undefined,
              model: session.model || settings.defaultModel,
            },
            requiredPermissions: [],
            consentedVersion: null,
            verificationState: 'UNKNOWN',
            acceptedByHuman: false,
            workId: currentMission?.workId,
            sourceModel: session.model || settings.defaultModel,
            createdAt: nowTs,
            updatedAt: nowTs,
          };
          await db.artifacts.put(newArt);
          onSyncArtifact?.(newArt);
          savedArtifactIds.push(artId);
        }
      }

      const parsedMultiLayer = useMultiLayerGp07 ? parseMultiLayerResponse(cleanText) : null;
      const finalDisplayContent = parsedMultiLayer?.trace.hasStructuredLayers
        ? parsedMultiLayer.displayContent
        : cleanText;

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: finalDisplayContent,
        createdAt: Date.now(),
        groundingSources: capturedSources.length > 0 ? capturedSources : undefined,
        groundingQueries: capturedQueries.length > 0 ? capturedQueries : undefined,
        followUps: followUps.length > 0 ? followUps : undefined,
        toolSteps: accumulatedSteps.length > 0 ? accumulatedSteps : undefined,
        artifactIds: savedArtifactIds.length > 0 ? savedArtifactIds : undefined,
        modelUsed: effectiveModel,
        providerUsed: effectiveModel === 'local_fallback' ? 'ollama' : settings.activeProvider,
        multiLayerTrace: parsedMultiLayer?.trace,
      };

      if (isIncognitoTurn) {
        setIncognitoMessages([...historyMessages, assistantMsg]);
      } else {
        const latest = await db.sessions.get(session.id);
        const nextMessages = [...(latest?.messages ?? historyMessages), assistantMsg];
        await persistSessionUpdate(session.id, { messages: nextMessages });
        const synced = await db.sessions.get(session.id);
        if (synced) onSyncSession(synced);
      }

      if (!isIncognitoTurn) setMissionsBySession((prev) => {
        const m = prev[session.id];
        if (!m) return prev;
        let nextMission = recordMissionExecution(m, {
          status: 'completed',
          executor: executorLabel,
          skillId: session.activeSkillId ?? undefined,
          evidence: `Nhận phản hồi ${cleanText.length} ký tự${savedArtifactIds.length > 0 ? ` · ${savedArtifactIds.length} Artifact` : ''}${accumulatedSteps.length > 0 ? ` · ${accumulatedSteps.length} bước công cụ` : ''}`,
        });
        nextMission = linkMissionAsset(nextMission, {
          pageId: freshActivePage?.id ?? activePage?.id ?? null,
          artifactId: savedArtifactIds[0] ?? null,
          sourceNames: enabledSources.map((s) => s.name),
        });
        for (const extraArtId of savedArtifactIds.slice(1)) {
          nextMission = linkMissionAsset(nextMission, { artifactId: extraArtId });
        }
        nextMission = recordMissionReceipt(nextMission, {
          action: 'assistant_turn',
          executor: executorLabel,
          status: 'completed',
          summary: `Sinh phản hồi ${cleanText.length} ký tự${savedArtifactIds.length > 0 ? ` · ${savedArtifactIds.length} Artifact` : ''}`,
        });
        return {
          ...prev,
          [session.id]: nextMission,
        };
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (rawReply.trim()) {
          const stoppedMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: `${rawReply.trim()}\n\n*(Đã dừng bởi người dùng)*`,
            createdAt: Date.now(),
          };
          if (isIncognitoTurn) {
            setIncognitoMessages([...historyMessages, stoppedMsg]);
          } else {
            const latest = await db.sessions.get(session.id);
            await persistSessionUpdate(session.id, {
              messages: [...(latest?.messages ?? historyMessages), stoppedMsg],
            });
            const synced = await db.sessions.get(session.id);
            if (synced) onSyncSession(synced);
          }
        }
        if (!isIncognitoTurn) setMissionsBySession((prev) => {
          const m = prev[session.id];
          if (!m) return prev;
          return {
            ...prev,
            [session.id]: recordMissionExecution(m, {
              status: 'hold',
              executor: executorLabel,
              evidence: 'Người dùng đã dừng phản hồi giữa chừng.',
            }),
          };
        });
      } else if (options?.isFallbackAttempt && effectiveModel !== 'local_fallback') {
        // Cloud fallback model also failed/unavailable -> honestly cascade to GP-02 Local Fallback
        setIsStreaming(false);
        await runAssistantTurn(session, historyMessages, extraContents, accumulatedSteps, toolDepth, {
          modelOverride: 'local_fallback',
          skipSimulated503: true,
          isIncognitoTurn,
          isFallbackAttempt: true,
        });
        return;
      } else if (err instanceof MissingApiKeyError) {
        setKeySetupPromptOpen(true);
        if (!isIncognitoTurn) setMissionsBySession((prev) => {
          const m = prev[session.id];
          if (!m) return prev;
          return {
            ...prev,
            [session.id]: recordMissionExecution(m, {
              status: 'blocked',
              executor: executorLabel,
              blocker: 'Thiếu Gemini API Key trong cấu hình runtime.',
            }),
          };
        });
        onNotify('Cần nhập Gemini API Key trong Cài đặt trước khi gửi.');
      } else {
        const fbCfg = loadAutoFallbackConfig();
        const friendly = classifyFriendlyApiError(err, effectiveModel, latestUserPrompt, fbCfg);
        setFriendlyErrorState({
          info: friendly,
          retrySession: session,
          retryHistory: historyMessages,
          isIncognito: isIncognitoTurn,
        });
        if (!isIncognitoTurn) setMissionsBySession((prev) => {
          const m = prev[session.id];
          if (!m) return prev;
          return {
            ...prev,
            [session.id]: recordMissionExecution(m, {
              status: 'blocked',
              executor: executorLabel,
              blocker: friendly.headline,
            }),
          };
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingSources([]);
      setStreamingQueries([]);
      if (isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom(true));
      }
    }
  };

  const handleSendPrompt = async (overrideText?: string, bypassPlan = false) => {
    const session = await ensureSession();
    const content = (overrideText !== undefined ? overrideText : session.draft).trim();
    if (!content && attachments.length === 0) return;

    // V5 Smart Slash Command 1: /btw <question> — Side-thread answer without polluting main chat
    if (/^\/btw(?:\s+|$)/i.test(content)) {
      const sideQuestion = content.replace(/^\/btw\s*/i, '').trim() || 'Tóm tắt nhanh ngữ cảnh phiên hiện tại';
      await persistSessionDraft(session.id, '');
      setBtwCard({
        question: sideQuestion,
        answer: 'Đang trả lời nhanh bên lề mà không ngắt mạch hội thoại chính…',
        loading: true,
      });
      if (
        settings.activeProvider === 'gemini' &&
        !serverGeminiConfigured &&
        !settings.geminiApiKey.trim()
      ) {
        setBtwCard({
          question: sideQuestion,
          answer: `Ghi nhận câu hỏi bên lề: "${sideQuestion}". (Chưa có Gemini API Key nên hiển thị phản hồi cục bộ — mạch chat chính hoàn toàn giữ nguyên.)`,
          loading: false,
        });
        return;
      }
      try {
        let sideAcc = '';
        const sideFinal = await streamAiResponse({
          settings,
          model: session.model || settings.defaultModel || 'auto',
          messages: [
            {
              id: createId('btw'),
              role: 'user',
              content: sideQuestion,
              createdAt: Date.now(),
            },
          ],
          systemInstruction:
            'Đây là câu hỏi bên lề (/btw). Trả lời thật ngắn gọn trong 2–4 câu tiếng Việt, đi thẳng vào trọng tâm.',
          enableWebSearch: false,
          enableTools: false,
          serverGeminiConfigured,
          onChunk: (delta) => {
            sideAcc += delta;
            setBtwCard({ question: sideQuestion, answer: sideAcc, loading: true });
          },
        });
        setBtwCard({
          question: sideQuestion,
          answer: (sideFinal || sideAcc).trim() || 'Đã xử lý câu hỏi bên lề.',
          loading: false,
        });
      } catch {
        setBtwCard({
          question: sideQuestion,
          answer: `Đã ghi nhận câu hỏi bên lề "${sideQuestion}" ngoài luồng chính.`,
          loading: false,
        });
      }
      return;
    }

    // V5 Smart Slash Command 2: /goal <objective> — Lock goal loop banner
    if (/^\/goal(?:\s+|$)/i.test(content)) {
      const objective = content.replace(/^\/goal\s*/i, '').trim();
      if (!objective) {
        onNotify('Nhập mục tiêu sau /goal (VD: /goal Hoàn tất báo cáo quý và kiểm tra số liệu).');
        return;
      }
      await persistSessionDraft(session.id, '');
      setActiveGoalLoop({
        objective,
        step: 1,
        totalSteps: 3,
        completed: false,
      });
      onNotify(`Đã khóa mục tiêu /goal: "${objective}".`);
      return;
    }

    // V5 Smart Slash Command 3: /learn <rule> — Push user correction to Bot Knowledge Approval Queue
    if (/^\/learn(?:\s+|$)/i.test(content)) {
      const learnedRule = content.replace(/^\/learn\s*/i, '').trim();
      if (!learnedRule) {
        onNotify('Nhập bài học/quy tắc sau /learn (VD: /learn Luôn dùng giọng văn ngắn gọn, không dùng từ sáo rỗng).');
        return;
      }
      const now = Date.now();
      const firstAgent = (await db.custom_agents.toArray())[0];
      await db.knowledge_queue.put({
        id: createId('kq'),
        agentId: firstAgent?.id ?? 'agent_default',
        agentName: firstAgent?.name ?? 'Trợ lý Chiến lược',
        source: 'slash_learn',
        ruleText: learnedRule,
        tier: 'core_identity',
        status: 'pending',
        createdAt: now,
      });
      await logAudit({
        action: 'slash_learn_queued',
        target: firstAgent?.name ?? 'AgentOS',
        decision: 'executed',
        detail: learnedRule,
      });
      await persistSessionDraft(session.id, '');
      onNotify('Đã đưa bản học /learn vào Hàng đợi duyệt Tri thức Bot (AgentOS & Series Studio).');
      return;
    }

    // V5 Smart Slash Command 4: /schedule <natural Vietnamese prompt> — Create real automation Trigger
    if (/^\/schedule(?:\s+|$)/i.test(content)) {
      const rawPrompt = content.replace(/^\/schedule\s*/i, '').trim();
      if (!rawPrompt) {
        onNotify('Nhập lịch chạy sau /schedule (VD: /schedule mỗi sáng 7h tóm tắt công việc ưu tiên).');
        return;
      }
      const parsed = parseNaturalScheduleCommand(rawPrompt);
      const now = Date.now();
      const newTrigger: TriggerItem = {
        id: createId('trig'),
        name: parsed.name,
        method: 'POST',
        url: '/api/automation/jobs',
        targetMode: 'auto',
        headersJson: JSON.stringify({ 'Content-Type': 'application/json' }),
        bodyJson: JSON.stringify({
          cron: parsed.cron,
          humanCadence: parsed.humanCadence,
          taskPrompt: parsed.taskPrompt,
        }),
        createdAt: now,
      };
      await db.triggers.put(newTrigger);
      onSyncAutomation?.('trigger', newTrigger);
      if (!isRunningOnStaticHost()) {
        void fetch('/api/automation/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: newTrigger.id,
            name: newTrigger.name,
            cronExpr: parsed.cron,
            prompt: parsed.taskPrompt,
            enabled: true,
          }),
        }).catch(() => {});
      }
      await logAudit({
        action: 'slash_schedule_created',
        target: newTrigger.name,
        decision: 'executed',
        detail: `${parsed.humanCadence} (${parsed.cron})`,
      });
      await persistSessionDraft(session.id, '');
      onNotify(`Đã tạo lịch chạy tự động "${parsed.name}" (${parsed.humanCadence} · ${parsed.cron}).`);
      return;
    }

    // Plan Mode (B06 + B10): outline execution steps first before running
    if (planModeEnabled && !bypassPlan) {
      setPendingPlan({
        prompt: content,
        steps: buildExecutionPlanSteps(content, Boolean(activePage)),
      });
      return;
    }

    // Pre-send guard on GitHub Pages / unconfigured provider: allow simulated 503 test to proceed cleanly
    const preFbCfg = loadAutoFallbackConfig();
    if (
      !preFbCfg.simulate503NextTurn &&
      settings.activeProvider === 'gemini' &&
      !serverGeminiConfigured &&
      !settings.geminiApiKey.trim()
    ) {
      setCopilotOpen(true);
      setKeySetupPromptOpen(true);
      if (!incognitoMode && overrideText !== undefined && !session.draft.trim()) {
        await persistSessionDraft(session.id, content);
      }
      onNotify('Vui lòng nhập Gemini API Key trong Cài đặt để bắt đầu trò chuyện.');
      return;
    }

    setKeySetupPromptOpen(false);

    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      createdAt: Date.now(),
    };

    if (incognitoMode) {
      const nextIncogMessages = [...incognitoMessages, userMsg];
      setIncognitoMessages(nextIncogMessages);
      setIncognitoDraft('');
      setAttachments([]);
      requestAnimationFrame(() => scrollToBottom(true));
      const ephemeralSession: Session = {
        ...session,
        id: 'incognito_ephemeral',
        title: 'Phiên ẩn danh tạm thời',
        messages: nextIncogMessages,
        draft: '',
      };
      await runAssistantTurn(ephemeralSession, nextIncogMessages, undefined, [], 0, {
        isIncognitoTurn: true,
      });
      return;
    }

    const isFirstMessage = session.messages.length === 0;
    const nextMessages = [...session.messages, userMsg];
    const nextTitle = isFirstMessage ? deriveSessionTitle(content) : session.title;

    await persistSessionUpdate(session.id, {
      title: nextTitle,
      messages: nextMessages,
      draft: '',
    });

    setAttachments([]);
    requestAnimationFrame(() => scrollToBottom(true));

    await runAssistantTurn(
      { ...session, title: nextTitle, messages: nextMessages },
      nextMessages,
    );
  };

  const handleRetryFriendlyError = () => {
    if (!friendlyErrorState) return;
    const { retrySession, retryHistory, isIncognito } = friendlyErrorState;
    setFriendlyErrorState(null);
    void runAssistantTurn(retrySession, retryHistory, undefined, [], 0, {
      skipSimulated503: true,
      isIncognitoTurn: isIncognito,
    });
  };

  const handleFallbackFriendlyError = () => {
    if (!friendlyErrorState) return;
    const { info, retrySession, retryHistory, isIncognito } = friendlyErrorState;
    const targetModelId =
      !serverGeminiConfigured && !settings.geminiApiKey.trim()
        ? 'local_fallback'
        : info.fallbackModelId;
    setFriendlyErrorState(null);
    if (!isIncognito && targetModelId !== 'local_fallback') {
      void updateActiveSession({ model: targetModelId });
    }
    onNotify(`Đã chuyển sang ${targetModelId === 'local_fallback' ? 'Chế độ Local Fallback' : info.fallbackModelLabel} và giữ nguyên prompt gốc.`);
    void runAssistantTurn(retrySession, retryHistory, undefined, [], 0, {
      modelOverride: targetModelId,
      skipSimulated503: true,
      isIncognitoTurn: isIncognito,
      isFallbackAttempt: true,
    });
  };

  const handleScheduleFromAutomationPill = async (suggestion: ProactiveAutomationSuggestion) => {
    const cmd = suggestion.promptText.startsWith('/schedule')
      ? suggestion.promptText
      : `/schedule ${suggestion.scheduleLabel || 'Mỗi thứ Tư 09:00 VN'}: ${suggestion.shortLine}`;
    await handleSendPrompt(cmd, true);
  };

  // Run external prompt dispatched from Ctrl+K Command Palette ("Hỏi AI về mục này")
  useEffect(() => {
    if (!pendingPromptRequest || pendingPromptRequest.nonce === handledPromptNonceRef.current) {
      return;
    }
    handledPromptNonceRef.current = pendingPromptRequest.nonce;
    setCopilotOpen(true);
    void handleSendPrompt(pendingPromptRequest.prompt);
  }, [pendingPromptRequest]);

  const handleStopStreaming = () => {
    stoppedManuallyRef.current = true;
    abortRef.current?.abort();
  };

  const handleQueueMessage = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    const session = await ensureSession();
    if (!isStreaming) {
      void handleSendPrompt(cleaned);
      return;
    }
    const queuedItem = {
      id: createId('qmsg'),
      content: cleaned,
      createdAt: Date.now(),
    };
    setQueuedMessagesBySession((prev) => ({
      ...prev,
      [session.id]: [...(prev[session.id] ?? []), queuedItem],
    }));
    onNotify('Đã đưa vào hàng đợi tin nhắn đang chờ — sẽ tự gửi sau khi AI trả lời xong.');
  };

  const handleRemoveQueuedMessage = (sessionId: string, queuedId: string) => {
    setQueuedMessagesBySession((prev) => ({
      ...prev,
      [sessionId]: (prev[sessionId] ?? []).filter((item) => item.id !== queuedId),
    }));
    onNotify('Đã thu hồi tin nhắn đang chờ.');
  };

  const handleEditQueuedMessage = async (sessionId: string, queuedId: string) => {
    const list = queuedMessagesBySession[sessionId] ?? [];
    const target = list.find((item) => item.id === queuedId);
    if (!target) return;
    setQueuedMessagesBySession((prev) => ({
      ...prev,
      [sessionId]: (prev[sessionId] ?? []).filter((item) => item.id !== queuedId),
    }));
    await persistSessionDraft(sessionId, target.content);
    onNotify('Đã đưa tin nhắn đang chờ xuống khung nhập để chỉnh sửa.');
  };

  const handleSendQueuedNow = (sessionId: string, queuedId: string) => {
    const list = queuedMessagesBySession[sessionId] ?? [];
    const target = list.find((item) => item.id === queuedId);
    if (!target) return;
    setQueuedMessagesBySession((prev) => ({
      ...prev,
      [sessionId]: (prev[sessionId] ?? []).filter((item) => item.id !== queuedId),
    }));
    if (isStreaming) {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
      window.setTimeout(() => {
        stoppedManuallyRef.current = false;
        void handleSendPrompt(target.content);
      }, 120);
    } else {
      void handleSendPrompt(target.content);
    }
  };

  // Auto-dispatch next pending queued message right after a streaming turn finishes naturally
  useEffect(() => {
    const justFinished = prevStreamingRef.current && !isStreaming;
    prevStreamingRef.current = isStreaming;
    if (!justFinished || !activeSession) return;
    if (stoppedManuallyRef.current) {
      stoppedManuallyRef.current = false;
      return;
    }
    const queue = queuedMessagesBySession[activeSession.id] ?? [];
    if (queue.length === 0) return;
    const [nextItem, ...rest] = queue;
    setQueuedMessagesBySession((prev) => ({
      ...prev,
      [activeSession.id]: rest,
    }));
    window.setTimeout(() => {
      void handleSendPrompt(nextItem.content);
    }, 60);
  }, [isStreaming, activeSession, queuedMessagesBySession]);

  const finalizeApprovalResolution = async (
    session: Session,
    proposal: PendingApproval,
    stepPatch: Partial<ToolExecutionStep>,
    responsePayload: Record<string, unknown>,
  ) => {
    const batch = approvalBatchBySession[session.id];
    if (!batch) return;

    const existingStep = batch.steps.find((s) => s.id === proposal.id);
    const updatedStep: ToolExecutionStep = {
      id: proposal.id,
      name: proposal.toolName,
      label: existingStep?.label || proposal.toolName,
      status: stepPatch.status ?? existingStep?.status ?? 'completed',
      target: existingStep?.target || proposal.target,
      params: existingStep?.params ?? proposal.params,
      resultSummary: stepPatch.resultSummary ?? existingStep?.resultSummary,
      timestamp: Date.now(),
    };

    const resolved = resolveOneApprovalInBatch(
      batch,
      proposal.id,
      {
        functionResponse: {
          id: proposal.callId,
          name: proposal.toolName,
          response: responsePayload,
        },
      },
      updatedStep,
    );

    if (!resolved.readyToContinue && resolved.nextBatch) {
      const remainingBatch = resolved.nextBatch;
      setApprovalBatchBySession((prev) => ({
        ...prev,
        [session.id]: remainingBatch,
      }));
      return;
    }

    setApprovalBatchBySession((prev) => {
      const next = { ...prev };
      delete next[session.id];
      return next;
    });

    const extraContents: Array<Record<string, unknown>> = [];
    if (resolved.modelParts) {
      extraContents.push({ role: 'model', parts: resolved.modelParts });
    }
    extraContents.push({
      role: 'user',
      parts: resolved.allResponses,
    });

    await runAssistantTurn(
      session,
      session.messages,
      extraContents,
      resolved.allSteps,
    );
  };

  // Human-in-the-loop Approval handlers (session-scoped multi-tool safe)
  const handleApproveTool = async (proposal: PendingApproval) => {
    const session = activeSession;
    if (!session) return;

    setApprovalBatchBySession((prev) => {
      const curr = prev[session.id];
      if (!curr) return prev;
      return {
        ...prev,
        [session.id]: {
          ...curr,
          steps: curr.steps.map((s) =>
            s.id === proposal.id ? { ...s, status: 'running' as const } : s,
          ),
        },
      };
    });

    const headers: Record<string, string> = {};
    let targetUrl = proposal.target;
    let bodyStr: string | undefined;
    let targetKind: 'bridge_action' | 'webhook' = 'webhook';
    let allowedBridgeOrigin: string | null = null;

    if (proposal.toolName === 'call_bridge_pc') {
      targetKind = 'bridge_action';
      const ep = String(proposal.params.endpoint || '/api/v2/chatbot/health');
      const safeBridge = resolveSafeBridgeUrl(settings.bridgeBaseUrl, ep);
      if (!safeBridge.ok || !safeBridge.url || !safeBridge.origin) {
        const failMsg =
          safeBridge.error || 'Chưa cấu hình URL RON-SHO Bridge PC hợp lệ trong Cài đặt.';
        await logAudit({
          action: 'Bridge PC Tool Call',
          target: ep,
          decision: 'error',
          detail: failMsg,
        });
        onNotify(failMsg);
        await finalizeApprovalResolution(
          session,
          proposal,
          { status: 'error', resultSummary: failMsg },
          { ok: false, error: failMsg },
        );
        return;
      }
      targetUrl = safeBridge.url;
      allowedBridgeOrigin = safeBridge.origin;
      if (settings.bridgeToken.trim()) {
        headers['X-RON-BRIDGE-TOKEN'] = settings.bridgeToken.trim();
      }
      if (proposal.params.payload) bodyStr = String(proposal.params.payload);
    } else {
      targetKind = 'webhook';
      targetUrl = String(proposal.params.url || '');
      if (proposal.params.body) bodyStr = String(proposal.params.body);
    }

    const approval = await issueServerApprovalReceipt({
      url: targetUrl,
      method: proposal.method,
      targetKind,
      allowedBridgeOrigin,
    });
    if (!approval.ok || !approval.receipt) {
      const failMsg = approval.error || 'Không thể cấp biên nhận phê duyệt cho lệnh này.';
      await logAudit({
        action: `AI Tool: ${proposal.toolName}`,
        target: targetUrl,
        decision: 'error',
        detail: failMsg,
      });
      onNotify(failMsg);
      await finalizeApprovalResolution(
        session,
        proposal,
        { status: 'error', resultSummary: failMsg },
        { ok: false, error: failMsg },
      );
      return;
    }

    const res = await executeHttpViaProxy({
      url: targetUrl,
      method: proposal.method,
      headers,
      body: bodyStr,
      targetKind,
      allowedBridgeOrigin,
      approvalReceipt: approval.receipt,
    });

    await logAudit({
      action: `AI Tool: ${proposal.toolName}`,
      target: targetUrl,
      decision: res.ok ? 'approved' : 'error',
      detail: res.error ? res.error : `HTTP ${res.status} (${res.durationMs}ms)`,
    });

    setMissionsBySession((prev) => {
      const m = prev[session.id];
      if (!m) return prev;
      return {
        ...prev,
        [session.id]: recordMissionReceipt(m, {
          action: `${proposal.toolName} (${proposal.method})`,
          executor: targetKind === 'bridge_action' ? 'RON-SHO Bridge PC' : 'Webhook Proxy',
          status: res.ok ? 'completed' : 'error',
          summary: res.error ? res.error : `HTTP ${res.status} (${res.durationMs}ms)`,
        }),
      };
    });

    await finalizeApprovalResolution(
      session,
      proposal,
      {
        status: res.ok ? 'completed' : 'error',
        resultSummary: res.error
          ? res.error
          : `HTTP ${res.status} · ${res.body.slice(0, 160)}`,
      },
      {
        ok: res.ok,
        status: res.status,
        body: res.error || res.body.slice(0, 8000),
      },
    );
  };

  const handleDenyTool = async (proposal: PendingApproval) => {
    const session = activeSession;
    await logAudit({
      action: `AI Tool: ${proposal.toolName}`,
      target: proposal.target,
      decision: 'denied',
      detail: 'Người dùng từ chối phê duyệt hành động.',
    });

    if (session) {
      await finalizeApprovalResolution(
        session,
        proposal,
        { status: 'denied', resultSummary: 'Người dùng đã từ chối.' },
        {
          ok: false,
          deniedByUser: true,
          message: 'Người dùng đã từ chối cho phép thực hiện hành động bên ngoài này.',
        },
      );
    }
  };

  // Document-First Co-Pilot Actions below every AI reply (tagged with AI highlight markers)
  const handleAppendReplyToDoc = async (replyText: string) => {
    const markedReply = wrapAiGeneratedContent(replyText);
    if (!activePage) {
      await onCreatePage(scopedProjectId, derivePageTitleFromContent(replyText), markedReply);
      onNotify('Đã tạo trang mới từ phản hồi AI.');
      return;
    }

    // V5 Read-Only Page Preservation: never overwrite a locked page; create linked copy instead
    if (activePage.readOnlyLocked) {
      const copyTitle = `${activePage.title || 'Trang tài liệu'} (Bản AI cập nhật)`;
      const copyBody = `> Bản sao liên kết từ trang gốc đã khóa bảo vệ: **${activePage.title}**\n\n${activePage.content}\n\n---\n\n${markedReply}`;
      await onCreatePage(activePage.projectId ?? scopedProjectId, copyTitle, copyBody);
      onNotify(`Trang gốc đang bật khóa Chỉ đọc — đã tạo bản sao liên kết “${copyTitle}”.`);
      return;
    }

    const previousSnapshot = {
      title: activePage.title,
      content: activePage.content,
      versions: activePage.versions,
      updatedAt: activePage.updatedAt,
    };

    const nextPage = appendContentToPage(activePage, markedReply, 'Trước khi thêm từ AI Co-Pilot');
    await onUpdatePage(activePage.id, {
      content: nextPage.content,
      versions: nextPage.versions,
      updatedAt: nextPage.updatedAt,
    });

    onNotify(`Đã thêm vào “${activePage.title || 'Trang hiện tại'}”.`, () => {
      db.pages.update(activePage.id, previousSnapshot);
    });
  };

  const handleReplaceDocWithReply = async (replyText: string) => {
    const markedReply = wrapAiGeneratedContent(replyText);
    if (!activePage) {
      await onCreatePage(scopedProjectId, derivePageTitleFromContent(replyText), markedReply);
      return;
    }

    const previousSnapshot = {
      title: activePage.title,
      content: activePage.content,
      versions: activePage.versions,
      updatedAt: activePage.updatedAt,
    };

    const nextPage = replacePageContent(activePage, markedReply, 'Trước khi thay thế từ AI Co-Pilot');
    await onUpdatePage(activePage.id, {
      content: nextPage.content,
      versions: nextPage.versions,
      updatedAt: nextPage.updatedAt,
    });

    onNotify(`Đã thay thế nội dung “${activePage.title || 'Trang hiện tại'}”.`, () => {
      db.pages.update(activePage.id, previousSnapshot);
    });
  };

  const handleCreateNewPageFromReply = async (replyText: string) => {
    const title = derivePageTitleFromContent(replyText);
    await onCreatePage(scopedProjectId, title, wrapAiGeneratedContent(replyText));
    onNotify(`Đã tạo trang mới “${title}”.`);
  };

  const handleCopyReply = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      onNotify('Không thể sao chép nội dung.');
    }
  };

  const handleSaveEditedUserMessage = async (msgId: string) => {
    if (!activeSession || !editingText.trim()) return;
    const idx = activeSession.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;

    if (isStreaming) {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
    }

    const sessionId = activeSession.id;
    const prevMessages = [...activeSession.messages];
    const updatedMsgs = activeSession.messages.slice(0, idx + 1).map((m, i) =>
      i === idx ? { ...m, content: editingText.trim() } : m,
    );
    await persistSessionUpdate(sessionId, { messages: updatedMsgs });
    const synced = await db.sessions.get(sessionId);
    if (synced) onSyncSession(synced);
    setEditingMsgId(null);
    setEditingText('');
    onNotify('Đã chỉnh sửa và gửi lại tin nhắn.', () => {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
      void persistSessionUpdate(sessionId, { messages: prevMessages }).then(async () => {
        const restored = await db.sessions.get(sessionId);
        if (restored) onSyncSession(restored);
      });
    });

    if (
      settings.activeProvider === 'gemini' &&
      !serverGeminiConfigured &&
      !settings.geminiApiKey.trim()
    ) {
      return;
    }
    stoppedManuallyRef.current = false;
    await runAssistantTurn({ ...activeSession, messages: updatedMsgs }, updatedMsgs);
  };

  const handleRecallUserMessage = async (msgId: string) => {
    if (!activeSession) return;
    const idx = activeSession.messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;

    if (isStreaming) {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
    }

    const sessionId = activeSession.id;
    const prevMessages = [...activeSession.messages];
    const targetMsg = activeSession.messages[idx];
    // Remove the recalled user message and its paired assistant reply immediately following it (if any)
    const nextHasAssistantReply = activeSession.messages[idx + 1]?.role === 'assistant';
    const removeCount = nextHasAssistantReply ? 2 : 1;
    const nextMessages = [
      ...activeSession.messages.slice(0, idx),
      ...activeSession.messages.slice(idx + removeCount),
    ];

    const nextDraft = activeSession.draft.trim() ? activeSession.draft : targetMsg.content;
    await persistSessionUpdate(sessionId, {
      messages: nextMessages,
      draft: nextDraft,
    });
    const synced = await db.sessions.get(sessionId);
    if (synced) onSyncSession(synced);
    if (editingMsgId === msgId) {
      setEditingMsgId(null);
      setEditingText('');
    }
    onNotify('Đã thu hồi tin nhắn (nội dung đã trả về khung nhập).', () => {
      void persistSessionUpdate(sessionId, { messages: prevMessages }).then(async () => {
        const restored = await db.sessions.get(sessionId);
        if (restored) onSyncSession(restored);
      });
    });
  };

  const handleRegenerateReply = async (assistantMsgId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;

    const sessionId = activeSession.id;
    const prevMessages = [...activeSession.messages];
    const truncated = activeSession.messages.slice(0, idx);
    await persistSessionUpdate(sessionId, { messages: truncated });
    const synced = await db.sessions.get(sessionId);
    if (synced) onSyncSession(synced);
    onNotify('Đang tạo lại phản hồi AI.', () => {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
      void persistSessionUpdate(sessionId, { messages: prevMessages }).then(async () => {
        const restored = await db.sessions.get(sessionId);
        if (restored) onSyncSession(restored);
      });
    });
    await runAssistantTurn({ ...activeSession, messages: truncated }, truncated);
  };

  const handleForkFromMessage = async (targetMsgId: string) => {
    if (!activeSession) return;
    if (isStreaming) {
      stoppedManuallyRef.current = true;
      abortRef.current?.abort();
    }
    const forked = forkSessionFromMessage({
      sourceSession: activeSession,
      messageId: targetMsgId,
      newSessionId: createId('sess'),
      idFactory: () => createId('msg'),
    });
    if (!forked) {
      onNotify('Không tìm thấy tin nhắn để mở nhánh.');
      return;
    }
    await db.sessions.put(forked);
    onSyncSession(forked);
    if (activeMission) {
      setMissionsBySession((prev) => ({
        ...prev,
        [forked.id]: {
          ...activeMission,
          sessionId: forked.id,
          updatedAt: Date.now(),
        },
      }));
    }
    onSelectSession(forked.id);
    onNotify(`Đã mở nhánh hội thoại mới “${forked.title}” và giữ nguyên toàn bộ ngữ cảnh.`);
  };

  const handleClearProjectSources = async () => {
    await Promise.all(
      enabledSources.map((s) => db.sources.update(s.id, { enabled: false })),
    );
    onNotify('Đã tắt tất cả nguồn tài liệu trong dự án hiện tại.');
  };

  const handleLiveCloseAndSave = async (
    turns: Array<{ role: 'user' | 'assistant'; text: string }>,
  ) => {
    setLiveOpen(false);
    if (turns.length === 0) return;

    const session = await ensureSession();
    const newMsgs: ChatMessage[] = turns.map((t) => ({
      id: createId('live'),
      role: t.role,
      content: t.text,
      createdAt: Date.now(),
    }));
    const nextTitle =
      session.messages.length === 0
        ? deriveSessionTitle(turns[0].text)
        : session.title;
    await persistSessionUpdate(session.id, {
      title: nextTitle,
      messages: [...session.messages, ...newMsgs],
    });
    onNotify(`Đã lưu bản ghi ${turns.length} lượt hội thoại Live vào lịch sử.`);
  };

  const renderLazyFallback = (label: string) => (
    <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
      <Loader2 className="h-4 w-4 animate-spin" />
      <span>Đang tải {label}…</span>
    </div>
  );

  const renderSubviewTopbar = (sectionLabel: string) => {
    const crumbs = routeBreadcrumb && routeBreadcrumb.length > 0 ? routeBreadcrumb : ['AI Workspace', sectionLabel];
    return (
      <header className="sticky top-0 z-20 flex min-h-[48px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-2 backdrop-blur-sm md:h-[44px] md:min-h-0 md:px-3.5">
        <div className="flex min-w-0 items-center gap-1 text-xs text-[var(--text-muted)]">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Mở thanh bên"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Hiện thanh bên"
              title="Hiện thanh bên"
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
            >
              <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
          <nav aria-label="Breadcrumb" data-testid="topbar-breadcrumb" className="flex min-w-0 items-center gap-1 truncate">
            {crumbs.map((c, idx) => (
              <React.Fragment key={`${c}-${idx}`}>
                {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-45" />}
                <span
                  className={
                    idx === crumbs.length - 1
                      ? 'truncate font-medium text-[var(--text-primary)]'
                      : 'hidden truncate sm:inline'
                  }
                >
                  {c}
                </span>
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenDotHelp && (
            <button
              type="button"
              data-testid="topbar-ask-dot-btn"
              onClick={onOpenDotHelp}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/12 px-2.5 text-[11px] font-medium text-violet-200 transition-colors hover:bg-violet-500/22"
            >
              <Sparkles className="h-3 w-3 text-violet-300" />
              <span>Hỏi Dot</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Mở Cài đặt"
            title="Cài đặt & API Key"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </header>
    );
  };

  if (workspaceView === 'notes') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Notes & Tri thức')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <NotesKnowledgeView
            pages={pages}
            projects={projects}
            activeProjectId={scopedProjectId}
            onCreatePage={onCreatePage}
            onUpdatePage={onUpdatePage}
            onDeletePage={onDeletePage}
            onOpenNotebook3Col={() => {
              setNotebookThreeColOpen(true);
              if (onDispatchPromptToChat) {
                onDispatchPromptToChat('');
              }
            }}
            onSendNoteToChat={(prompt) => {
              if (onDispatchPromptToChat) {
                onDispatchPromptToChat(prompt);
              } else {
                void updateActiveSession({ draft: prompt });
                onNotify('Đã gửi ghi chú sang Chat & Live.');
              }
            }}
            onNotify={(msg) => onNotify(msg)}
          />
        </div>
      </div>
    );
  }

  if (workspaceView === 'explorer') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('AI Explorer')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <AiExplorerView
            settings={settings}
            bridgeConnected={bridgeConnected}
            activeProjectId={scopedProjectId}
            onAttachContextToChat={(title, content) => {
              if (onDispatchPromptToChat) {
                onDispatchPromptToChat(content);
              } else {
                void updateActiveSession({ draft: content });
              }
              onNotify(`Đã gắn "${title}" vào ngữ cảnh Chat & Nguồn dự án.`);
            }}
            onSendToCodeRunner={(filePath) => {
              setFocusedCodePath(filePath);
              onOpenOrcaFleet?.();
              onNotify(`Đã chuyển "${filePath}" sang Orca Code Runner.`);
            }}
            onOpenSettings={onOpenSettings}
            onNotify={(msg) => onNotify(msg)}
          />
        </div>
      </div>
    );
  }

  if (
    workspaceView === 'orca_fleet' ||
    workspaceView === 'bot_rooms' ||
    workspaceView === 'agents_studio' ||
    workspaceView === 'local_agent'
  ) {
    const initialSubTab =
      workspaceView === 'bot_rooms'
        ? 'bot_rooms'
        : workspaceView === 'agents_studio'
          ? 'agent_os'
          : workspaceView === 'local_agent'
            ? 'local_agent'
            : focusedCodePath
              ? 'code_runner'
              : 'orchestrator';
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Orca Fleet & Code Runner')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <OrcaFleetCodeRunnerView
            initialTab={initialSubTab}
            settings={settings}
            bridgeConnected={bridgeConnected}
            projects={projects}
            pages={pages}
            activeProjectId={scopedProjectId}
            serverGeminiConfigured={serverGeminiConfigured}
            authUser={authUser}
            focusedCodePath={focusedCodePath}
            onOpenSettings={onOpenSettings}
            onCreateWorkspacePage={async (title, content) => {
              await onCreatePage(scopedProjectId, title, content);
            }}
            onOpenPage={(pageId) => {
              onSelectPage?.(pageId);
              onOpenDocumentView();
            }}
            onDispatchPromptToChat={(prompt) => {
              if (onDispatchPromptToChat) {
                onDispatchPromptToChat(prompt);
              } else {
                void updateActiveSession({ draft: prompt });
                onNotify('Đã đưa prompt vào ô nhập Chat AI.');
              }
            }}
            onWorkerActivityChange={onWorkerActivityChange}
            onNotify={(msg) => onNotify(msg)}
          />
        </div>
      </div>
    );
  }

  if (workspaceView === 'automation') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Tự động hóa')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={renderLazyFallback('Tự động hóa')}>
            <WorkbenchAutomation
              pipelines={pipelines}
              pipelineRuns={pipelineRuns}
              triggers={triggers}
              roles={roles}
              settings={settings}
              serverGeminiConfigured={serverGeminiConfigured}
              onSyncAutomation={onSyncAutomation}
              onDeleteAutomation={onDeleteAutomation}
              onNotify={(msg) => onNotify(msg)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (workspaceView === 'customize') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Tùy chỉnh')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={renderLazyFallback('Tùy chỉnh AI')}>
            <WorkbenchCustomize
              roles={roles}
              contexts={contexts}
              commands={commands}
              settings={settings}
              projects={projects}
              pages={pages}
              activeProjectId={scopedProjectId}
              authUser={authUser}
              serverGeminiConfigured={serverGeminiConfigured}
              bridgeConnected={bridgeConnected}
              openWorkforceNonce={openWorkforceNonce}
              onNotify={(msg) => onNotify(msg)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (workspaceView === 'studio') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Studio Media')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={renderLazyFallback('Studio Media')}>
            <StudioMedia
              mediaAssets={mediaAssets}
              activePage={activePage}
              onInsertIntoDocument={(snippet) => {
                void handleAppendReplyToDoc(snippet);
                onOpenDocumentView();
              }}
              onSaveMediaAsset={onSaveMediaAsset}
              onDeleteMediaAsset={onDeleteMediaAsset}
              onNotify={(msg) => onNotify(msg)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (workspaceView === 'office') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Google Workspace & Office')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={renderLazyFallback('Google Workspace & Office')}>
            <WorkspaceOfficeHub
              activePage={activePage}
              projectId={scopedProjectId}
              onCreatePage={onCreatePage}
              onUpdatePage={onUpdatePage}
              onBackToDocument={onOpenDocumentView}
              onNotify={(msg) => onNotify(msg)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (workspaceView === 'managed_browser') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Trình duyệt nội bộ')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang mở Trình duyệt nội bộ…</span>
              </div>
            }
          >
            <ManagedBrowserView
              settings={settings}
              onOpenSettings={onOpenSettings}
              onNotify={(msg) => onNotify(msg)}
            />
          </Suspense>
        </div>
      </div>
    );
  }

  if (workspaceView === 'artifacts') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Kho Artifact')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <ArtifactSpaceView
          artifacts={artifacts}
          projects={projects}
          selectedArtifactId={selectedArtifactId}
          onSelectArtifactId={onSelectArtifactId}
          onSyncArtifact={onSyncArtifact}
          onDeleteArtifact={onDeleteArtifact}
          onSaveAsPage={async (art, content) => {
            const body =
              art.kind === 'markdown'
                ? content
                : `\`\`\`${art.language || art.kind}\n${content}\n\`\`\``;
            const created = await onCreatePage(
              art.projectId ?? scopedProjectId,
              `${art.title} (v${art.currentVersion})`,
              wrapAiGeneratedContent(body),
            );
            onNotify(`Đã lưu Artifact thành trang tài liệu “${created.title}”.`);
          }}
          onRequestAiEdit={(art, content) => {
            void updateActiveSession({
              draft: `Hãy chỉnh sửa bản "${art.title}" (v${art.currentVersion}) theo yêu cầu sau:\n\n[Nhập yêu cầu chỉnh sửa]\n\n---\nNội dung hiện tại:\n\`\`\`${art.language}\n${content.slice(0, 5000)}\n\`\`\``,
            });
            onNotify('Đã đưa Artifact vào ô nhập Chat AI để tiếp tục tinh chỉnh.');
          }}
          onNotify={(msg) => onNotify(msg)}
          />
        </div>
      </div>
    );
  }

  if (workspaceView === 'skills') {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        {renderSubviewTopbar('Thư viện Kỹ năng')}
        <div className="min-h-0 flex-1 overflow-hidden">
          <SkillLibraryView
            runtime={runtimeSnapshot}
            auditLogs={auditLogs}
            pipelineRuns={pipelineRuns}
            activeSkillId={activeSkillId}
            activeProjectId={scopedProjectId}
            openTeachNonce={openTeachNonce}
            onActivateSkill={(skillId) => void handleSelectActiveSkill(skillId, Boolean(skillId))}
            onJumpToWorkspace={(pageId) => {
              if (pageId) onSelectPage?.(pageId);
              onOpenDocumentView();
            }}
            onOpenSettings={onOpenSettings}
            onOpenNotebook={() => {
              onOpenDocumentView();
              setNotebookOpen(true);
            }}
            onNotify={(msg) => onNotify(msg)}
          />
        </div>
      </div>
    );
  }

  const messages = incognitoMode ? incognitoMessages : activeSession?.messages ?? [];

  const liveMasterBlock = masterInstructions
    ? buildMasterInstructionsBlock(masterInstructions)
    : '';
  const liveSystemInstruction = `${buildSystemInstruction({
    role: activeRole,
    contexts: activeContexts,
    sources: enabledSources,
    strictSourcesOnly: activeSession?.strictSourcesOnly ?? false,
    webSearchEnabled: false,
    activePage: includeActivePage ? activePage : null,
  })}${liveMasterBlock ? `\n\n${liveMasterBlock}` : ''}\n\n${buildWorkspaceV3Directive({
    mode: experienceMode,
    activeSkillId,
    workId: activeMission?.workId ?? null,
  })}`;

  const isMissionPanelVisible =
    Boolean(activeSession) &&
    (missionPanelMode === 'open' ||
      (missionPanelMode === 'auto' &&
        (Boolean(activeMission) ||
          experienceMode === 'ron' ||
          experienceMode === 'execute' ||
          experienceMode === 'agent')));

  const renderQueuedMessagesPanel = () => {
    if (!activeSession || activeQueuedMessages.length === 0) return null;
    return (
      <div
        data-testid="queued-messages-panel"
        className="rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--bg-elevated)]/90 px-3 py-2 text-xs"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent-primary)]">
            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Tin nhắn đang chờ ({activeQueuedMessages.length})</span>
          </span>
          <span className="text-[10.5px] text-[var(--text-muted)]">
            Tự gửi sau lượt hiện tại
          </span>
        </div>
        <div className="space-y-1.5">
          {activeQueuedMessages.map((qItem, qIdx) => (
            <div
              key={qItem.id}
              data-testid={`queued-message-item-${qItem.id}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <span className="mr-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                  #{qIdx + 1}
                </span>
                <span className="break-words text-[12px] text-[var(--text-primary)]">
                  {qItem.content}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-testid={`queued-send-now-${qItem.id}`}
                  onClick={() => handleSendQueuedNow(activeSession.id, qItem.id)}
                  title="Dừng lượt hiện tại và gửi ngay tin nhắn này"
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--accent-primary)]/15 px-2 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25"
                >
                  <Send className="h-3 w-3" strokeWidth={1.75} />
                  <span>Gửi ngay</span>
                </button>
                <button
                  type="button"
                  data-testid={`queued-edit-${qItem.id}`}
                  onClick={() => void handleEditQueuedMessage(activeSession.id, qItem.id)}
                  title="Đưa xuống khung nhập để sửa"
                  className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Edit2 className="h-3 w-3" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Sửa</span>
                </button>
                <button
                  type="button"
                  data-testid={`queued-remove-${qItem.id}`}
                  onClick={() => handleRemoveQueuedMessage(activeSession.id, qItem.id)}
                  title="Thu hồi tin nhắn đang chờ"
                  className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // AI-FIRST LAUNCH SCREEN & FULLSPACE CHAT (workspaceView === 'chat')
  if (workspaceView === 'chat') {
    const isEmptyChat = messages.length === 0 && !isStreaming;
    const greetingTitle = resolvePersonalizedGreeting(authDisplayName);

    return (
      <div
        ref={containerRef}
        data-testid="ai-first-chat-view"
        className={`relative flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] ${
          incognitoMode ? 'ring-2 ring-inset ring-slate-400/40' : ''
        }`}
      >
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Serene Minimal Header */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                data-testid="mobile-drawer-open-btn"
                onClick={onOpenMobileDrawer}
                aria-label="Mở menu điều hướng"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:hidden"
              >
                <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  aria-label="Mở thanh bên"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:flex"
                >
                  <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
              <nav aria-label="Breadcrumb" data-testid="topbar-breadcrumb" className="flex min-w-0 items-center gap-1 text-xs">
                {(routeBreadcrumb && routeBreadcrumb.length > 0
                  ? routeBreadcrumb
                  : ['AI Workspace', 'Chat & Live']
                ).map((c, idx, arr) => (
                  <React.Fragment key={`${c}-${idx}`}>
                    {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-45" />}
                    <span
                      className={
                        idx === arr.length - 1
                          ? 'truncate text-sm font-medium text-[var(--text-primary)]'
                          : 'hidden truncate text-[var(--text-muted)] sm:inline'
                      }
                    >
                      {c}
                    </span>
                  </React.Fragment>
                ))}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenDotHelp && (
                <button
                  type="button"
                  data-testid="topbar-ask-dot-btn"
                  onClick={onOpenDotHelp}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-violet-500/35 bg-violet-500/12 px-2.5 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-500/22"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                  <span>Hỏi Dot</span>
                </button>
              )}
              {checkpoints.length > 0 && (
                <button
                  type="button"
                  data-testid="chat-rewind-btn"
                  onClick={() => void handleRewindCheckpoint()}
                  title={`Quay lại mốc: ${checkpoints[0].label}`}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                  <span>Rewind</span>
                </button>
              )}
              <button
                type="button"
                data-testid="chat-templates-gallery-btn"
                onClick={() => setTemplatesGalleryOpen((v) => !v)}
                title="12 Mẫu biến đổi ghi chú họp & Thư viện Prompt AgentOS"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  templatesGalleryOpen
                    ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">Mẫu họp &amp; Prompt</span>
              </button>
              <button
                type="button"
                data-testid="chat-notebook-3col-toggle"
                onClick={() => setNotebookThreeColOpen((v) => !v)}
                title="Mở Sổ ghi chú 3 cột (Nguồn · Grounded Chat · Studio)"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  notebookThreeColOpen
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Sổ 3 cột</span>
              </button>
              <button
                type="button"
                data-testid="chat-aux-pane-toggle"
                onClick={() => setAuxPaneOpen((v) => !v)}
                title="Ngăn phụ: Xem nhanh Slide Deck, Artifact & Terminal song song khung Chat"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  auxPaneOpen
                    ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PanelRight className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">Ngăn phụ</span>
              </button>
              {onOpenArtifacts && (
                <button
                  type="button"
                  onClick={onOpenArtifacts}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Box className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden lg:inline">Kho Artifact</span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {artifacts.length}
                  </span>
                </button>
              )}
              <button
                type="button"
                data-testid="chat-incognito-toggle-btn"
                aria-pressed={incognitoMode}
                onClick={handleToggleIncognito}
                title="Bật/tắt chế độ Phòng chat Ẩn danh (không lưu lịch sử, bộ nhớ hay tín hiệu Dot)"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  incognitoMode
                    ? 'border-slate-300/60 bg-slate-800 text-slate-100'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{incognitoMode ? 'Ẩn danh · Bật' : 'Ẩn danh'}</span>
              </button>
              <button
                type="button"
                data-testid="chat-new-session-btn"
                onClick={() => {
                  if (incognitoMode) {
                    wipeIncognitoState();
                    onNotify('Đã làm mới phiên Ẩn danh và xóa sạch nội dung tạm thời.');
                  } else {
                    setFriendlyErrorState(null);
                    void onCreateOrReuseSession(scopedProjectId);
                  }
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Chat mới</span>
              </button>
            </div>
          </header>

          {/* Incognito Ephemeral Session Banner */}
          {incognitoMode && (
            <div
              data-testid="incognito-mode-banner"
              className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-500/35 bg-[#151922] px-4 py-2 text-[11.5px] text-slate-200 sm:px-6"
            >
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-slate-300" />
                <span className="font-mono text-[11px] font-semibold tracking-wide text-slate-100">
                  PHIÊN TẠM THỜI · KHÔNG LƯU LỊCH SỬ &amp; BỘ NHỚ
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleIncognito}
                className="rounded-md border border-slate-500/45 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
              >
                Thoát &amp; xóa sạch
              </button>
            </div>
          )}

          {/* V5 Goal Loop Banner (/goal) & Side-Thread Card (/btw) & Templates Gallery Drawer */}
          {(activeGoalLoop || btwCard || templatesGalleryOpen) && (
            <div className="shrink-0 space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/45 px-4 py-2.5 sm:px-6">
              {activeGoalLoop && (
                <div
                  data-testid="chat-goal-loop-banner"
                  className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Target className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--text-primary)]">
                        Mục tiêu đang khóa (/goal):{' '}
                      </span>
                      <span className="text-[var(--text-secondary)]">{activeGoalLoop.objective}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      Bước {activeGoalLoop.step}/{activeGoalLoop.totalSteps}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveGoalLoop((g) =>
                          g
                            ? {
                                ...g,
                                step: Math.min(g.totalSteps, g.step + 1),
                                completed: g.step + 1 >= g.totalSteps,
                              }
                            : null,
                        )
                      }
                      className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      {activeGoalLoop.completed ? 'Đã hoàn thành' : 'Tiến 1 bước'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveGoalLoop(null)}
                      aria-label="Đóng mục tiêu"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {btwCard && (
                <div
                  data-testid="chat-btw-card"
                  className="mx-auto max-w-3xl rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--accent-primary)]">
                      Hỏi nhanh bên lề (/btw) · Không ngắt mạch chính
                    </span>
                    <button
                      type="button"
                      onClick={() => setBtwCard(null)}
                      aria-label="Đóng thẻ /btw"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-1 font-medium text-[var(--text-primary)]">
                    Hỏi: {btwCard.question}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--text-secondary)]">
                    {btwCard.answer}
                  </p>
                </div>
              )}

              {templatesGalleryOpen && (
                <div
                  data-testid="chat-templates-gallery-panel"
                  className="mx-auto max-w-4xl space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setGalleryFilter('meeting')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                          galleryFilter === 'meeting'
                            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        12 Mẫu biến đổi Ghi chú Họp
                      </button>
                      <button
                        type="button"
                        onClick={() => setGalleryFilter('prompts')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                          galleryFilter === 'prompts'
                            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        Thư viện Prompt AgentOS ({AGENT_PROMPTS_GALLERY.length})
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTemplatesGalleryOpen(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {galleryFilter === 'meeting' ? (
                    <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                      {MEETING_TRANSFORMER_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={async () => {
                            const s = await ensureSession();
                            await persistSessionDraft(
                              s.id,
                              `${tpl.promptPrefix}\n\n[Dán ghi chú cuộc họp vào đây]`,
                            );
                            setTemplatesGalleryOpen(false);
                            onNotify(`Đã nạp mẫu "${tpl.label}" vào ô nhập lệnh.`);
                          }}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-[var(--text-primary)]">{tpl.label}</span>
                            <span className="text-[10px] uppercase text-[var(--text-muted)]">{tpl.category}</span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                            {tpl.promptPrefix}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                      {AGENT_PROMPTS_GALLERY.map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={async () => {
                            const s = await ensureSession();
                            await persistSessionDraft(s.id, pr.prompt);
                            setTemplatesGalleryOpen(false);
                            onNotify(`Đã nạp Prompt "${pr.title}" vào ô nhập lệnh.`);
                          }}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-[var(--text-primary)]">{pr.title}</span>
                            <span className="text-[10px] text-[var(--text-muted)]">{pr.mode}</span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                            {pr.prompt}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Main Area: Gemini Notebook 3-Column Mode OR Centered Hero / Clean Thread */}
          {notebookThreeColOpen ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <NotebookThreeColumnView
                projectId={scopedProjectId}
                projectName={activeProject?.name || 'RON-SHO 8-Block Architecture'}
                sources={projectSources}
                messages={messages}
                artifacts={artifacts}
                strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
                isStreaming={isStreaming}
                streamingContent={streamingContent}
                onToggleStrict={(val) => void updateActiveSession({ strictSourcesOnly: val })}
                onSendGroundedPrompt={(q) => void handleSendPrompt(q)}
                onOpenArtifact={(artId) => setOpenArtifactId(artId)}
                onCloseNotebookMode={() => setNotebookThreeColOpen(false)}
                onNotify={onNotify}
              />
            </div>
          ) : isEmptyChat ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 sm:px-8">
              <div className="w-full max-w-2xl space-y-5">
                <div className="text-center">
                  <h1
                    data-testid="ai-first-greeting"
                    className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl"
                  >
                    {greetingTitle}
                  </h1>
                  <p className="mt-2 text-xs text-[var(--text-secondary)] sm:text-sm">
                    Hỏi đáp, tạo Artifact tương tác, tự soi kiến trúc hệ thống hoặc bật đàm thoại giọng nói trực tiếp.
                  </p>
                </div>

                {pendingPlan && (
                  <div
                    data-testid="plan-mode-preview-card"
                    className="rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)] p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <Target className="h-4 w-4 text-[var(--accent-primary)]" />
                        <span>Kế hoạch thực thi trước khi chạy (Plan Mode)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPlan(null)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ol className="mt-2.5 space-y-1.5">
                      {pendingPlan.steps.map((s, idx) => (
                        <li key={s.id} className="text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {idx + 1}. {s.title}:
                          </span>{' '}
                          {s.detail}
                        </li>
                      ))}
                    </ol>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="plan-execute-btn"
                        onClick={() => {
                          const p = pendingPlan.prompt;
                          setPendingPlan(null);
                          void handleSendPrompt(p, true);
                        }}
                        className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
                      >
                        Thực thi kế hoạch
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPlan(null)}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                <SuperModesBar
                  activeMode={chatSuperMode}
                  onChangeMode={setChatSuperMode}
                  bridgeConnected={bridgeConnected}
                  activeSessionId={activeSession?.id ?? null}
                  onDispatchPrompt={(p) => void handleSendPrompt(p)}
                  onOpenLiveVoice={() => setLiveOpen(true)}
                  onOpenArtifact={(artId) => setOpenArtifactId(artId)}
                  onNotify={(msg) => onNotify(msg)}
                />

                {friendlyErrorState && (
                  <FriendlyErrorRetryCard
                    errorInfo={friendlyErrorState.info}
                    autoRetryEnabled={loadAutoFallbackConfig().enabled}
                    onRetryNow={handleRetryFriendlyError}
                    onSwitchFallback={handleFallbackFriendlyError}
                    onDismiss={() => setFriendlyErrorState(null)}
                  />
                )}

                <ChatComposer
                  sessionId={incognitoMode ? 'incognito_ephemeral' : activeSession?.id ?? null}
                  draft={incognitoMode ? incognitoDraft : activeSession?.draft ?? ''}
                  onDraftChange={handleDraftChange}
                  attachments={attachments}
                  onAttachmentsChange={setAttachments}
                  webSearchEnabled={activeSession?.webSearchEnabled ?? false}
                  onToggleWebSearch={(val) => updateActiveSession({ webSearchEnabled: val })}
                  activeSourcesCount={enabledSources.length}
                  strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
                  onOpenNotebook={() => setNotebookOpen(true)}
                  onClearSources={handleClearProjectSources}
                  roles={roles}
                  activeRoleId={activeSession?.roleId ?? null}
                  onSelectRole={handleSelectRoleWithMultiLayer}
                  contexts={contexts}
                  activeContextIds={activeSession?.activeContextIds ?? []}
                  onToggleContext={(ctxId) => {
                    const curr = activeSession?.activeContextIds ?? [];
                    const next = curr.includes(ctxId)
                      ? curr.filter((id) => id !== ctxId)
                      : [...curr, ctxId];
                    updateActiveSession({ activeContextIds: next });
                  }}
                  commands={commands}
                  model={activeSession?.model ?? settings.defaultModel}
                  onSelectModel={(model) => updateActiveSession({ model })}
                  settings={settings}
                  isStreaming={isStreaming}
                  onSend={(text) => handleSendPrompt(text)}
                  onQueueMessage={(text) => void handleQueueMessage(text)}
                  queuedCount={activeQueuedMessages.length}
                  onStop={handleStopStreaming}
                  onOpenLive={() => setLiveOpen(true)}
                  experienceMode={experienceMode}
                  onSelectExperienceMode={(mode) => void handleSelectExperienceMode(mode)}
                  activeSkillId={activeSkillId}
                  onSelectActiveSkill={(skillId) => void handleSelectActiveSkill(skillId)}
                  onOpenSkillLibrary={onOpenSkillLibrary}
                  hasActivePage={false}
                  activePageTitle={null}
                  includeActivePage={false}
                  hasActiveArtifact={Boolean(openArtifact)}
                  planModeEnabled={planModeEnabled}
                  onTogglePlanMode={() => setPlanModeEnabled((v) => !v)}
                  multiLayerGp07={multiLayerGp07Enabled}
                  onToggleMultiLayerGp07={() =>
                    void updateActiveSession({ multiLayerGp07: !multiLayerGp07Enabled })
                  }
                  runtimeSnapshot={runtimeSnapshot}
                  recentMemoryTerms={recentMemoryTerms}
                  incognitoMode={incognitoMode}
                  onNotify={(msg) => onNotify(msg)}
                />

                {!incognitoMode && (
                  <ProactiveAutomationPill
                    bridgeConnected={bridgeConnected}
                    artifactsCount={artifacts.length}
                    activeWorkerCount={recentLocalTasks.filter((t) => t.status === 'running').length}
                    staleArtifactsCount={staleArtifactsCount}
                    onFillPrompt={(p) => void handleDraftChange(p)}
                    onRunNow={(p) => void handleSendPrompt(p)}
                    onScheduleRecurring={(s) => void handleScheduleFromAutomationPill(s)}
                  />
                )}

                {/* Quiet Quick Starter Actions (Zero-Pill Clean Grid) */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    {
                      title: 'Tạo KPI Mini-Dashboard tương tác',
                      prompt:
                        'Hãy tạo một HTML KPI Mini-Dashboard tương tác theo dõi tiến độ 4 mục tiêu quý này và lưu vào Kho Artifact.',
                    },
                    {
                      title: 'Tự soi kiến trúc RON-SHO AIOS',
                      prompt:
                        'Hãy dùng công cụ inspect_app_architecture để rà soát toàn bộ Frontend, Backend API và đề xuất 3 điểm tối ưu tiếp theo.',
                    },
                    {
                      title: 'Phản biện kế hoạch theo GP-07',
                      prompt:
                        'Áp dụng khung Phản biện GP-07 để chỉ ra lỗ hổng logic, giả định ẩn và rủi ro lớn nhất cho kế hoạch vận hành tháng này.',
                    },
                    {
                      title: 'Lập lộ trình hành động 7 ngày',
                      prompt:
                        'Lập lộ trình thực thi 7 ngày rõ ràng kèm mốc kiểm chứng, đầu ra và tiêu chí nghiệm thu.',
                    },
                  ].map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void handleSendPrompt(item.prompt)}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 px-3.5 py-2.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      <div className="font-medium text-[var(--text-primary)]">{item.title}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                ref={scrollRef}
                onScroll={handleScroll}
                className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
              >
                <div className="mx-auto max-w-3xl space-y-5 pb-4">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isEditing = editingMsgId === msg.id;
                    const linkedArts = (msg.artifactIds ?? [])
                      .map((id) => artifacts.find((a) => a.id === id))
                      .filter(Boolean) as ArtifactItem[];
                    return (
                      <div
                        key={msg.id}
                        data-testid={`chat-message-${msg.id}`}
                        className={`group flex flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        {isUser ? (
                          <>
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="flex max-w-[90%] flex-wrap justify-end gap-1.5">
                                {msg.attachments.map((att) => (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                                  >
                                    {att.dataUrl ? (
                                      <img
                                        src={att.dataUrl}
                                        alt={att.name}
                                        className="h-6 w-6 rounded object-cover"
                                      />
                                    ) : (
                                      <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    )}
                                    <span className="max-w-[160px] truncate">{att.name}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {isEditing ? (
                              <div
                                data-testid={`edit-msg-box-${msg.id}`}
                                className="w-full max-w-[92%] space-y-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3"
                              >
                                <textarea
                                  rows={3}
                                  data-testid={`edit-msg-input-${msg.id}`}
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                      e.preventDefault();
                                      void handleSaveEditedUserMessage(msg.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingMsgId(null);
                                    }
                                  }}
                                  className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--text-primary)] focus:outline-none"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingMsgId(null)}
                                    className="rounded-lg px-2.5 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    Hủy
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`edit-msg-save-${msg.id}`}
                                    onClick={() => void handleSaveEditedUserMessage(msg.id)}
                                    className="rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90"
                                  >
                                    Lưu &amp; Gửi lại
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="max-w-[88%] break-words rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                                  {msg.content}
                                </div>
                                <div className="flex flex-wrap items-center justify-end gap-1 text-[11px] text-[var(--text-muted)] opacity-100 transition-opacity sm:opacity-75 sm:group-hover:opacity-100">
                                  <span className="mr-1 font-mono tabular-nums">
                                    {formatViTime(msg.createdAt)}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`edit-msg-${msg.id}`}
                                    onClick={() => {
                                      setEditingMsgId(msg.id);
                                      setEditingText(msg.content);
                                    }}
                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    <Edit2 className="h-3 w-3" strokeWidth={1.75} />
                                    <span>Sửa</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`recall-msg-${msg.id}`}
                                    onClick={() => void handleRecallUserMessage(msg.id)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-amber-400"
                                  >
                                    <Undo2 className="h-3 w-3" strokeWidth={1.75} />
                                    <span>Thu hồi</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`fork-msg-${msg.id}`}
                                    onClick={() => void handleForkFromMessage(msg.id)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                                    <span>Mở nhánh</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyReply(msg.id, msg.content)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-400" strokeWidth={1.75} />
                                        <span>Đã chép</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" strokeWidth={1.75} />
                                        <span>Chép</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </>
                            )}
                          </>
                        ) : (
                          <div className="w-full space-y-2.5">
                            {msg.toolSteps && msg.toolSteps.length > 0 && (
                              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 px-3 py-2 text-xs text-[var(--text-secondary)]">
                                {msg.toolSteps.map((st) => (
                                  <div key={st.id} className="flex items-center justify-between gap-2 py-0.5">
                                    <span className="font-medium text-[var(--text-primary)]">{st.label}</span>
                                    <span className="truncate text-[11px] text-[var(--text-muted)]">
                                      {st.resultSummary}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {renderMultiLayerTraceCard(msg)}
                            {msg.error ? (
                              <div className="rounded-xl border border-rose-500/35 bg-[#251317] px-3.5 py-2.5 text-xs text-rose-100">
                                {classifyFriendlyApiError(
                                  msg.error,
                                  activeSession?.model ?? settings.defaultModel,
                                  '',
                                ).headline}
                              </div>
                            ) : (
                              <div className="ron-markdown">
                                <MarkdownRenderer content={msg.content} />
                              </div>
                            )}

                            {linkedArts.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {linkedArts.map((art) => (
                                  <button
                                    key={art.id}
                                    type="button"
                                    onClick={() => setOpenArtifactId(art.id)}
                                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                                  >
                                    <Box className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                                    <span>{art.title}</span>
                                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                      v{art.currentVersion}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Assistant Message Actions (Copy, Branch, Regenerate) */}
                            <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[11px] text-[var(--text-muted)]">
                              <button
                                type="button"
                                onClick={() => void handleCopyReply(msg.id, msg.content)}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" strokeWidth={1.75} />
                                    <span>Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" strokeWidth={1.75} />
                                    <span>Chép</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                data-testid={`fork-reply-${msg.id}`}
                                onClick={() => void handleForkFromMessage(msg.id)}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                                <span>Mở nhánh</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRegenerateReply(msg.id)}
                                disabled={isStreaming}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
                              >
                                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                                <span>Tạo lại</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {isStreaming && (
                    <div className="space-y-2">
                      {streamingContent ? (
                        <div className="ron-markdown">
                          <MarkdownRenderer content={streamingContent} />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 py-2 text-xs text-[var(--text-muted)]">
                          <span className="ron-dot h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
                          <span className="ron-dot ron-dot-2 h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
                          <span className="ron-dot ron-dot-3 h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
                          <span className="ml-1 text-[11px]">AI đang phản hồi…</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 sm:px-6 sm:py-3">
                <div className="mx-auto max-w-3xl space-y-2">
                  {renderQueuedMessagesPanel()}

                  {pendingPlan && (
                    <div
                      data-testid="plan-mode-preview-card"
                      className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          Kế hoạch thực thi (Plan Mode)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid="plan-execute-btn"
                            onClick={() => {
                              const p = pendingPlan.prompt;
                              setPendingPlan(null);
                              void handleSendPrompt(p, true);
                            }}
                            className="rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--btn-primary-fg)]"
                          >
                            Thực thi
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingPlan(null)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <ol className="mt-1.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
                        {pendingPlan.steps.map((s, i) => (
                          <li key={s.id}>
                            {i + 1}. {s.title} — {s.detail}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <SuperModesBar
                    activeMode={chatSuperMode}
                    onChangeMode={setChatSuperMode}
                    bridgeConnected={bridgeConnected}
                    activeSessionId={activeSession?.id ?? null}
                    onDispatchPrompt={(p) => void handleSendPrompt(p)}
                    onOpenLiveVoice={() => setLiveOpen(true)}
                    onOpenArtifact={(artId) => setOpenArtifactId(artId)}
                    onNotify={(msg) => onNotify(msg)}
                  />

                  {friendlyErrorState && (
                    <div className="mb-2">
                      <FriendlyErrorRetryCard
                        errorInfo={friendlyErrorState.info}
                        autoRetryEnabled={loadAutoFallbackConfig().enabled}
                        onRetryNow={handleRetryFriendlyError}
                        onSwitchFallback={handleFallbackFriendlyError}
                        onDismiss={() => setFriendlyErrorState(null)}
                      />
                    </div>
                  )}

                  <ChatComposer
                    sessionId={incognitoMode ? 'incognito_ephemeral' : activeSession?.id ?? null}
                    draft={incognitoMode ? incognitoDraft : activeSession?.draft ?? ''}
                    onDraftChange={handleDraftChange}
                    attachments={attachments}
                    onAttachmentsChange={setAttachments}
                    webSearchEnabled={activeSession?.webSearchEnabled ?? false}
                    onToggleWebSearch={(val) => updateActiveSession({ webSearchEnabled: val })}
                    activeSourcesCount={enabledSources.length}
                    strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
                    onOpenNotebook={() => setNotebookOpen(true)}
                    onClearSources={handleClearProjectSources}
                    roles={roles}
                    activeRoleId={activeSession?.roleId ?? null}
                    onSelectRole={handleSelectRoleWithMultiLayer}
                    contexts={contexts}
                    activeContextIds={activeSession?.activeContextIds ?? []}
                    onToggleContext={(ctxId) => {
                      const curr = activeSession?.activeContextIds ?? [];
                      const next = curr.includes(ctxId)
                        ? curr.filter((id) => id !== ctxId)
                        : [...curr, ctxId];
                      updateActiveSession({ activeContextIds: next });
                    }}
                    commands={commands}
                    model={activeSession?.model ?? settings.defaultModel}
                    onSelectModel={(model) => updateActiveSession({ model })}
                    settings={settings}
                    isStreaming={isStreaming}
                    onSend={(text) => handleSendPrompt(text)}
                    onQueueMessage={(text) => void handleQueueMessage(text)}
                    queuedCount={activeQueuedMessages.length}
                    onStop={handleStopStreaming}
                    onOpenLive={() => setLiveOpen(true)}
                    experienceMode={experienceMode}
                    onSelectExperienceMode={(mode) => void handleSelectExperienceMode(mode)}
                    activeSkillId={activeSkillId}
                    onSelectActiveSkill={(skillId) => void handleSelectActiveSkill(skillId)}
                    onOpenSkillLibrary={onOpenSkillLibrary}
                    hasActivePage={false}
                    activePageTitle={null}
                    includeActivePage={false}
                    hasActiveArtifact={Boolean(openArtifact)}
                    planModeEnabled={planModeEnabled}
                    onTogglePlanMode={() => setPlanModeEnabled((v) => !v)}
                    multiLayerGp07={multiLayerGp07Enabled}
                    onToggleMultiLayerGp07={() =>
                      void updateActiveSession({ multiLayerGp07: !multiLayerGp07Enabled })
                    }
                    runtimeSnapshot={runtimeSnapshot}
                    recentMemoryTerms={recentMemoryTerms}
                    incognitoMode={incognitoMode}
                    onNotify={(msg) => onNotify(msg)}
                  />

                  {!incognitoMode && (
                    <ProactiveAutomationPill
                      bridgeConnected={bridgeConnected}
                      artifactsCount={artifacts.length}
                      activeWorkerCount={recentLocalTasks.filter((t) => t.status === 'running').length}
                      staleArtifactsCount={staleArtifactsCount}
                      onFillPrompt={(p) => void handleDraftChange(p)}
                      onRunNow={(p) => void handleSendPrompt(p)}
                      onScheduleRecurring={(s) => void handleScheduleFromAutomationPill(s)}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* V5 Collapsible Auxiliary Pane (Interactive Slide Deck · Artifacts · PC Terminal) */}
        {auxPaneOpen && !openArtifact && (() => {
          const slideSourceText =
            artifacts[0]?.versions?.[artifacts[0].versions.length - 1]?.content ||
            activePage?.content ||
            '# RON-SHO AIOS V5\n\nKhông gian làm việc AI-First toàn diện.\n\n---\n\n## Slide 2 — Kiến trúc 5 Nhóm\n\n- Pin & Yêu thích\n- AI Workspace & AgentOS\n- System Control & Projects\n\n---\n\n## Slide 3 — Sẵn sàng thực thi\n\nSử dụng lệnh `/btw`, `/goal`, `/learn`, `/schedule` ngay trong khung chat.';
          const slides = slideSourceText
            .split(/\n---+\n/g)
            .map((s) => s.trim())
            .filter(Boolean);
          const safeSlideIdx = Math.min(slideIndex, Math.max(0, slides.length - 1));
          return (
            <aside
              data-testid="chat-auxiliary-pane"
              aria-label="Ngăn phụ xem nhanh"
              className="hidden h-full w-[380px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 xl:flex"
            >
              <div className="flex h-12 items-center justify-between border-b border-[var(--border-hairline)] px-3">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'slides', label: 'Slide Deck' },
                      { id: 'artifacts', label: `Artifact (${artifacts.length})` },
                      { id: 'terminal', label: 'Terminal PC' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAuxPaneTab(t.id)}
                      className={`rounded-md px-2 py-1 text-[11.5px] font-medium ${
                        auxPaneTab === t.id
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setAuxPaneOpen(false)}
                  aria-label="Đóng ngăn phụ"
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {auxPaneTab === 'slides' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                        <Presentation className="h-3.5 w-3.5" />
                        Trình chiếu nhanh
                      </span>
                      <span className="font-mono tabular-nums">
                        Slide {safeSlideIdx + 1}/{Math.max(1, slides.length)}
                      </span>
                    </div>
                    <div className="min-h-[220px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs">
                      <MarkdownRenderer content={slides[safeSlideIdx] || ''} />
                    </div>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        disabled={safeSlideIdx <= 0}
                        onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-1 text-xs disabled:opacity-40"
                      >
                        ← Trước
                      </button>
                      <button
                        type="button"
                        disabled={safeSlideIdx >= slides.length - 1}
                        onClick={() => setSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                        className="rounded-lg border border-[var(--border-hairline)] px-3 py-1 text-xs disabled:opacity-40"
                      >
                        Tiếp →
                      </button>
                    </div>
                  </div>
                )}
                {auxPaneTab === 'artifacts' && (
                  <div className="space-y-2">
                    {artifacts.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">Chưa có Artifact nào.</p>
                    ) : (
                      artifacts.slice(0, 8).map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => setOpenArtifactId(art.id)}
                          className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {art.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                            {art.kind} · v{art.currentVersion}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
                {auxPaneTab === 'terminal' && (
                  <div className="space-y-2 font-mono text-[11px]">
                    {(recentLocalTasks[0]?.terminalLog ?? []).slice(-12).map((line) => (
                      <div
                        key={line.id}
                        className="rounded border border-[var(--border-hairline)] bg-[var(--code-bg)] px-2.5 py-1.5 text-[var(--text-secondary)]"
                      >
                        {line.text}
                      </div>
                    ))}
                    {(recentLocalTasks[0]?.terminalLog ?? []).length === 0 && (
                      <p className="font-sans text-xs text-[var(--text-muted)]">
                        Chưa có log Local PC Agent gần đây.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </aside>
          );
        })()}

        {/* Split Artifact Runner beside AI-First Chat when opened */}
        {openArtifact && (
          <ArtifactCanvas
            artifact={openArtifact}
            widthPercent={artifactWidthPercent}
            onResizeStart={() => {
              resizingArtifactRef.current = true;
              document.body.style.cursor = 'col-resize';
            }}
            onSelectVersion={(artId, ver) => {
              void db.artifacts.update(artId, { currentVersion: ver });
            }}
            onUpdateArtifact={(updated) => onSyncArtifact?.(updated)}
            onVerifyArtifact={(artId) => {
              void db.artifacts.update(artId, {
                verificationState: 'VERIFIED',
                reworkRequestedNote: undefined,
                updatedAt: Date.now(),
              });
              onNotify('Đã xác minh VERIFIED bằng receipt độc lập từ Core.');
            }}
            onAcceptArtifact={(artId) => {
              void db.artifacts.update(artId, {
                acceptedByHuman: true,
                reworkRequestedNote: undefined,
                updatedAt: Date.now(),
              });
              onNotify('Con người đã Chấp nhận (ACCEPTED) Artifact này.');
            }}
            onRequestAiEdit={(art, content) => {
              void updateActiveSession({
                draft: `Chỉnh sửa Artifact "${art.title}" (v${art.currentVersion}):\n\n\`\`\`${art.language}\n${content.slice(0, 5000)}\n\`\`\``,
              });
            }}
            onClose={() => setOpenArtifactId(null)}
          />
        )}

        <NotebookDrawer
          open={notebookOpen}
          onClose={() => setNotebookOpen(false)}
          activeProject={activeProject}
          sources={projectSources}
          strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
          onToggleStrict={(val) => updateActiveSession({ strictSourcesOnly: val })}
        />

        {liveOpen && (
          <Suspense fallback={null}>
            <LiveVoiceOverlay
              open={liveOpen}
              settings={settings}
              bridgeConnected={bridgeConnected}
              systemInstruction={liveSystemInstruction}
              onCloseAndSave={handleLiveCloseAndSave}
            />
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Live Teach a Task Recorder Strip (Visible only while actively recording/paused) */}
      {activeLearningSession && (
        <div
          data-testid="teach-live-recorder-bar"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--accent-rust)]/40 bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Radio
              className={`h-3.5 w-3.5 shrink-0 ${
                activeLearningSession.status === 'recording'
                  ? 'animate-pulse text-red-500'
                  : 'text-[var(--accent-rust)]'
              }`}
              strokeWidth={2}
            />
            <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)] truncate">
              {activeLearningSession.status === 'recording' ? 'ĐANG GHI DẠY AI' : 'TẠM DỪNG GHI'}:{' '}
              {activeLearningSession.name}
            </span>
            <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
              ({activeLearningSession.events.length} thao tác · T11 Redact)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {activeLearningSession.status === 'recording' ? (
              <button
                type="button"
                data-testid="live-bar-pause-btn"
                onClick={() =>
                  void db.learning_sessions.update(activeLearningSession.id, {
                    status: 'paused',
                    updatedAt: Date.now(),
                  })
                }
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <Pause className="h-3 w-3" strokeWidth={1.75} />
                <span>Tạm dừng</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="live-bar-resume-btn"
                onClick={() =>
                  void db.learning_sessions.update(activeLearningSession.id, {
                    status: 'recording',
                    updatedAt: Date.now(),
                  })
                }
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--accent-primary)] whitespace-nowrap"
              >
                <Play className="h-3 w-3" strokeWidth={1.75} />
                <span>Tiếp tục</span>
              </button>
            )}
            <button
              type="button"
              data-testid="live-bar-review-btn"
              onClick={() => {
                void db.learning_sessions.update(activeLearningSession.id, {
                  status: 'stopped',
                  updatedAt: Date.now(),
                });
                if (onOpenTeachMode) onOpenTeachMode();
                else onOpenSkillLibrary();
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
            >
              <Square className="h-3 w-3" strokeWidth={1.75} />
              <span>Dừng & Xem quy trình</span>
            </button>
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 w-full overflow-hidden">
      {/* Center Document Canvas (always shown in Focus Mode; otherwise hidden only when Co-Pilot is expanded fullscreen) */}
      {(focusMode || !copilotExpanded) && (
        <DocumentCanvas
          page={activePage}
          project={activeProject}
          pageHistory={pageHistory}
          previousPage={previousPage}
          onNavigatePreviousPage={onNavigatePreviousPage}
          sidebarOpen={sidebarOpen}
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
          onEditorModeChange={onEditorModeChange}
          onFilterByTag={onFilterByTag}
          onToggleSidebar={onToggleSidebar}
          onOpenMobileDrawer={onOpenMobileDrawer}
          copilotOpen={copilotOpen}
          artifactOpen={Boolean(openArtifact)}
          onToggleCopilot={() => setCopilotOpen((v) => !v)}
          onAskCopilotWithPrompt={(prompt) => {
            if (focusMode && onToggleFocusMode) onToggleFocusMode();
            setCopilotOpen(true);
            void handleSendPrompt(prompt);
          }}
          onUpdatePage={onUpdatePage}
          onDeletePage={onDeletePage}
          onCreatePage={() => {
            void onCreatePage(scopedProjectId).then((created) => {
              void handleRecordWorkspaceEvent({
                actionType: 'create_document',
                semanticTarget: 'Tạo trang tài liệu mới trong Workspace',
                inputRef: created.title || '(trang mới)',
                beforeState: `${pages.length} trang trong Workspace`,
                afterState: `Đã tạo trang ${created.id}`,
                expectedEffect: 'Khởi tạo trang tài liệu mới cách ly',
                actualObservedEffect: `Đã tạo trang mới ID ${created.id}`,
                evidenceRef: `page:${created.id}`,
              });
            });
          }}
          onOpenSettings={onOpenSettings}
          onNotify={(msg) => onNotify(msg)}
          onRecordWorkspaceEvent={(ev) => {
            void handleRecordWorkspaceEvent(ev);
          }}
        />
      )}

      {/* Tablet/Mobile Scrim Backdrop for Co-Pilot Bottom Sheet / Slide-Over */}
      {!focusMode && copilotOpen && !copilotExpanded && (
        <div
          data-testid="mobile-copilot-backdrop"
          onClick={() => setCopilotOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Right-Side AI Co-Pilot Panel (Desktop dock · Tablet drawer · Mobile Bottom Sheet) */}
      {!focusMode && copilotOpen && (
        <aside
          data-tour-target="copilot"
          data-testid="ai-copilot-panel"
          aria-label="AI Co-Pilot"
          style={
            copilotExpanded
              ? undefined
              : ({ '--copilot-w': `${copilotWidth}px` } as React.CSSProperties)
          }
          className={`relative flex h-full flex-col bg-[var(--bg-canvas)] ${
            copilotExpanded
              ? 'min-w-0 flex-1 max-md:fixed max-md:inset-0 max-md:z-40'
              : copilotFloating
                ? 'fixed right-5 bottom-5 z-40 h-[72vh] w-[420px] max-w-[92vw] overflow-hidden rounded-2xl border border-[var(--border-strong)] shadow-2xl'
                : 'w-full shrink-0 border-l border-[var(--border-hairline)] lg:w-[var(--copilot-w)] max-lg:fixed max-lg:z-40 max-lg:shadow-2xl max-lg:md:right-0 max-lg:md:left-auto max-lg:md:bottom-0 max-lg:md:top-[44px] max-lg:md:h-auto max-lg:md:w-[420px] max-lg:md:max-w-[92vw] max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:h-[78dvh] max-md:rounded-t-2xl max-md:border-l-0 max-md:border-t max-md:border-[var(--border-strong)]'
          }`}
        >
          {/* Mobile Bottom Sheet Drag Indicator */}
          {!copilotExpanded && (
            <div className="flex shrink-0 justify-center pt-2 pb-1 md:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            </div>
          )}

          {/* Left Drag Handle for resizing Co-Pilot panel on desktop */}
          {!copilotExpanded && (
            <div
              onMouseDown={() => {
                resizingCopilotRef.current = true;
                document.body.style.cursor = 'col-resize';
              }}
              role="separator"
              aria-orientation="vertical"
              aria-label="Kéo để thay đổi chiều rộng AI Co-Pilot"
              className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize transition-colors hover:bg-[var(--border-strong)] lg:block"
            />
          )}

          {/* Co-Pilot Compact 44px Header */}
          <div className="flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-2 md:px-3.5">
            <div ref={sessionMenuRef} className="relative flex min-w-0 items-center gap-1">
              {copilotExpanded && (
                <>
                  <button
                    type="button"
                    onClick={onOpenMobileDrawer}
                    aria-label="Mở thanh bên"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
                  >
                    <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                  {!sidebarOpen && (
                    <button
                      type="button"
                      onClick={onToggleSidebar}
                      aria-label="Hiện thanh bên"
                      className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
                    >
                      <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setSessionMenuOpen((v) => !v)}
                aria-expanded={sessionMenuOpen}
                className="inline-flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] md:min-h-[28px]"
              >
                <Sparkles
                  className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                  strokeWidth={1.75}
                />
                <span className="max-w-[170px] truncate">
                  {activeSession?.title || 'AI Co-Pilot'}
                </span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
              </button>

              {sessionMenuOpen && (
                <div
                  className="absolute left-0 top-full z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      setSessionMenuOpen(false);
                      const reused = findReusableEmptySession(sessions, scopedProjectId);
                      if (reused) {
                        onSelectSession(reused.id);
                      } else {
                        await onCreateOrReuseSession(scopedProjectId);
                      }
                    }}
                    className="mb-1 flex min-h-[44px] w-full items-center gap-2 rounded-[8px] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Hội thoại Co-Pilot mới</span>
                  </button>
                  <div className="max-h-60 space-y-0.5 overflow-y-auto">
                    {sessions.slice(0, 15).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onSelectSession(s.id);
                          setSessionMenuOpen(false);
                        }}
                        className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs transition-colors md:min-h-0 ${
                          s.id === activeSession?.id
                            ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <span className="truncate">{s.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {s.messages.length}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {activeSession && (
                <button
                  type="button"
                  data-testid="mission-panel-toggle"
                  onClick={() => {
                    if (isMissionPanelVisible) {
                      setMissionPanelMode('closed');
                    } else {
                      ensureMissionForSession(activeSession, experienceMode);
                      setMissionPanelMode('open');
                    }
                  }}
                  title="Mission Execution Panel — tổng hợp hội thoại, tài liệu, kỹ năng, nhật ký và Artifact theo mục tiêu"
                  aria-label="Mở hoặc đóng Mission Execution Panel"
                  aria-pressed={isMissionPanelVisible}
                  className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] transition-colors md:h-7 md:w-7 md:min-h-0 md:min-w-0 ${
                    isMissionPanelVisible
                      ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Target className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  const reused = findReusableEmptySession(sessions, scopedProjectId);
                  if (reused) onSelectSession(reused.id);
                  else await onCreateOrReuseSession(scopedProjectId);
                }}
                title="Hội thoại mới"
                aria-label="Hội thoại Co-Pilot mới"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-7 md:w-7 md:min-h-0 md:min-w-0"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>

              {copilotExpanded && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Mở Cài đặt"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
                >
                  <Settings className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}

              <button
                type="button"
                data-testid="copilot-floating-toggle"
                onClick={() => {
                  setCopilotExpanded(false);
                  setCopilotFloating((v) => !v);
                }}
                title={copilotFloating ? 'Gắn cố định lại bên phải (Docked)' : 'Chế độ nổi (Floating Co-Pilot)'}
                aria-label="Chuyển chế độ nổi Floating Co-Pilot"
                className={`hidden h-7 w-7 items-center justify-center rounded-[8px] transition-colors md:flex ${
                  copilotFloating
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PictureInPicture2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                data-testid="copilot-expand-toggle"
                onClick={() => {
                  setCopilotFloating(false);
                  setCopilotExpanded((v) => !v);
                }}
                title={copilotExpanded ? 'Thu gọn về thanh bên phải' : 'Mở rộng toàn màn hình'}
                aria-label={copilotExpanded ? 'Thu gọn Co-Pilot' : 'Mở rộng Co-Pilot toàn màn hình'}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-7 md:w-7 md:min-h-0 md:min-w-0"
              >
                {copilotExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>

              <button
                type="button"
                data-testid="copilot-close-btn"
                onClick={() => {
                  setCopilotExpanded(false);
                  setCopilotOpen(false);
                }}
                title="Ẩn bảng AI Co-Pilot"
                aria-label="Ẩn bảng AI Co-Pilot"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-7 md:w-7 md:min-h-0 md:min-w-0"
              >
                <X className="h-4 w-4 md:hidden" strokeWidth={1.75} />
                <PanelRightClose className="hidden h-4 w-4 md:block" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Transparent, Toggleable Context Basket with Provenance & Budget */}
          <ContextBasket
            activePage={activePage}
            includeActivePage={includeActivePage}
            onToggleIncludeActivePage={(include) =>
              void updateActiveSession({ includeActivePageContext: include })
            }
            activeSkill={activeSkill}
            onClearActiveSkill={() => void handleSelectActiveSkill(null)}
            activeContexts={activeContexts}
            onRemoveContext={(ctxId) => {
              const curr = activeSession?.activeContextIds ?? [];
              void updateActiveSession({
                activeContextIds: curr.filter((id) => id !== ctxId),
              });
            }}
            enabledSources={enabledSources}
            strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
            webSearchEnabled={activeSession?.webSearchEnabled ?? false}
            showOperatorMeta={experienceMode === 'ron' || experienceMode === 'execute' || experienceMode === 'agent'}
            onOpenNotebook={() => setNotebookOpen(true)}
            attachments={attachments}
            onRemoveAttachment={(attId) =>
              setAttachments((prev) => prev.filter((a) => a.id !== attId))
            }
            activeMission={activeMission}
            masterInstructionsEnabled={Boolean(masterInstructions?.enabled)}
            masterInstructionsTokens={
              masterInstructions
                ? estimateMasterInstructionTokens(buildMasterInstructionsBlock(masterInstructions))
                : 0
            }
            onToggleMasterInstructions={onToggleMasterInstructions}
            onOpenPersonalization={onOpenPersonalization}
          />

          {/* Mission Execution Panel (Active Chat · Relevant Docs · Selected Skills · Execution Logs · Artifact States) */}
          {activeSession && isMissionPanelVisible && (
              <MissionExecutionPanel
                mission={
                  activeMission ??
                  linkMissionAsset(
                    createMissionRecord({
                      sessionId: activeSession.id,
                      title: activeSession.title || activePage?.title || 'Nhiệm vụ RON-SHO',
                      mode: experienceMode,
                      selectedSkillIds: activeSkillId ? [activeSkillId] : [],
                    }),
                    {
                      pageId: activePage?.id ?? null,
                      sourceNames: enabledSources.map((s) => s.name),
                    },
                  )
                }
                activeSession={activeSession}
                activePage={activePage}
                activeSkillId={activeSkillId}
                pages={pages}
                artifacts={artifacts}
                auditLogs={auditLogs}
                pipelineRuns={pipelineRuns}
                existingCommands={commands}
                onUpdateGoal={(newTitle) => {
                  const base = ensureMissionForSession(activeSession, experienceMode);
                  setMissionsBySession((prev) => ({
                    ...prev,
                    [activeSession.id]: {
                      ...base,
                      title: newTitle,
                      updatedAt: Date.now(),
                    },
                  }));
                  onNotify(`Đã cập nhật mục tiêu nhiệm vụ: “${newTitle}”.`);
                }}
                onLinkPage={(pageId) => {
                  const base = ensureMissionForSession(activeSession, experienceMode);
                  const next = linkMissionAsset(base, { pageId });
                  setMissionsBySession((prev) => ({ ...prev, [activeSession.id]: next }));
                  const linkedDoc = pages.find((p) => p.id === pageId);
                  onNotify(`Đã gắn tài liệu “${linkedDoc?.title || 'Trang'}” vào mục tiêu.`);
                }}
                onSelectSkill={(skillId) => {
                  void handleSelectActiveSkill(skillId);
                  if (skillId) {
                    const base = ensureMissionForSession(activeSession, experienceMode);
                    const nextSkills = Array.from(new Set([...base.selectedSkillIds, skillId]));
                    setMissionsBySession((prev) => ({
                      ...prev,
                      [activeSession.id]: {
                        ...base,
                        selectedSkillIds: nextSkills,
                        updatedAt: Date.now(),
                      },
                    }));
                  }
                }}
                onOpenSkillLibrary={onOpenSkillLibrary}
                onFocusChat={() => {
                  const textarea = containerRef.current?.querySelector('textarea');
                  if (textarea instanceof HTMLTextAreaElement) textarea.focus();
                }}
                onClosePanel={() => setMissionPanelMode('closed')}
                onVerifyStage={(stageId, note) => {
                  const base = ensureMissionForSession(activeSession, experienceMode);
                  const next = verifyMissionStage(base, stageId, note);
                  setMissionsBySession((prev) => ({ ...prev, [activeSession.id]: next }));
                  onNotify('Đã ghi nhận bằng chứng kiểm chứng (VERIFIED). Chưa tự chấp nhận.');
                }}
                onAcceptMission={(note) => {
                  const base = ensureMissionForSession(activeSession, experienceMode);
                  const res = acceptMissionByHuman(base, note);
                  if (!res.ok) {
                    onNotify(res.error || 'Chưa đủ điều kiện để chấp nhận nhiệm vụ.');
                    return;
                  }
                  setMissionsBySession((prev) => ({ ...prev, [activeSession.id]: res.mission }));
                  onNotify(`Đã chấp nhận (ACCEPTED) nhiệm vụ ${res.mission.workId}.`);
                }}
                onExportHandoff={async (mission) => {
                  const md = buildMissionHandoffMarkdown(mission, activePage?.title);
                  const created = await onCreatePage(
                    scopedProjectId,
                    `Handoff ${mission.workId}`,
                    md,
                  );
                  setMissionsBySession((prev) => {
                    const curr = prev[activeSession.id] ?? mission;
                    return {
                      ...prev,
                      [activeSession.id]: linkMissionAsset(curr, { pageId: created.id }),
                    };
                  });
                  onNotify(`Đã xuất biên bản bàn giao sang trang “${created.title}”.`);
                }}
                onOpenLinkedPage={(pageId) => {
                  onSelectPage?.(pageId);
                  onOpenDocumentView();
                }}
                onOpenLinkedArtifact={(artifactId) => {
                  setOpenArtifactId(artifactId);
                }}
                onResumeMissionContext={async (mission) => {
                  if (mission.activePageId) {
                    onSelectPage?.(mission.activePageId);
                  } else if (mission.linkedPageIds?.[0]) {
                    onSelectPage?.(mission.linkedPageIds[0]);
                  }
                  if (mission.linkedArtifactIds?.[0]) {
                    setOpenArtifactId(mission.linkedArtifactIds[0]);
                  }
                  await updateActiveSession({
                    experienceMode: mission.mode,
                    activeSkillId: mission.selectedSkillIds[0] ?? null,
                  });
                  onNotify(`Đã khôi phục đầy đủ ngữ cảnh nhiệm vụ ${mission.workId}.`);
                }}
                onSaveCapabilityCandidate={async (candidate: CapabilityCandidate) => {
                  const cmdId = createId('cmd');
                  await db.commands.put({
                    id: cmdId,
                    trigger: candidate.trigger,
                    label: `${candidate.label} (CANDIDATE)`,
                    description: candidate.description,
                    template: candidate.template,
                    createdAt: Date.now(),
                  });
                  setMissionsBySession((prev) => {
                    const curr = prev[activeSession.id];
                    if (!curr) return prev;
                    return {
                      ...prev,
                      [activeSession.id]: {
                        ...curr,
                        capabilityCandidate: { ...candidate, savedCommandId: cmdId },
                        updatedAt: Date.now(),
                      },
                    };
                  });
                  onNotify(`Đã lưu lệnh tắt ${candidate.trigger} ở trạng thái CANDIDATE.`);
                }}
                onResetMission={() => {
                  const fresh = linkMissionAsset(
                    createMissionRecord({
                      sessionId: activeSession.id,
                      title: activeSession.title || activePage?.title || 'Nhiệm vụ RON-SHO',
                      mode: experienceMode,
                      selectedSkillIds: activeSkillId ? [activeSkillId] : [],
                    }),
                    {
                      pageId: activePage?.id ?? null,
                      sourceNames: enabledSources.map((s) => s.name),
                    },
                  );
                  setMissionsBySession((prev) => ({ ...prev, [activeSession.id]: fresh }));
                  onNotify(`Đã khởi tạo Work ID mới: ${fresh.workId}.`);
                }}
              />
            )}

          {/* Message Stream */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="relative min-h-0 flex-1 overflow-y-auto px-4 py-5"
          >
            <div className={copilotExpanded ? 'mx-auto max-w-3xl space-y-6' : 'space-y-5'}>
              {messages.length === 0 && !isStreaming ? (
                <div className="flex flex-col items-center justify-center px-1 py-8 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold tracking-tight text-[var(--text-primary)]">
                    RS
                  </div>
                  <h2
                    data-testid="copilot-greeting"
                    className="mt-4 text-[17px] font-semibold tracking-tight text-[var(--text-primary)]"
                  >
                    {resolvePersonalizedGreeting(authDisplayName)}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    Co-Pilot đọc tài liệu đang mở và tự chọn mô hình phù hợp.
                  </p>
                  <div className="mt-5 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                    {COPILOT_SUGGESTIONS.map((item) => (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => handleSendPrompt(item.prompt)}
                        className="flex min-h-[56px] flex-col justify-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                      >
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--text-muted)]">
                          {item.detail}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg) => {
                    const msgArtifacts = (msg.artifactIds ?? [])
                      .map((id) => artifacts.find((a) => a.id === id))
                      .filter((a): a is ArtifactItem => Boolean(a));

                    if (msg.role === 'user') {
                      const isEditing = editingMsgId === msg.id;
                      return (
                        <div key={msg.id} className="group flex flex-col items-end gap-1">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {msg.attachments.map((att) =>
                                att.dataUrl ? (
                                  <img
                                    key={att.id}
                                    src={att.dataUrl}
                                    alt={att.name}
                                    className="h-16 w-16 rounded-lg border border-[var(--border-hairline)] object-cover"
                                  />
                                ) : (
                                  <div
                                    key={att.id}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                                  >
                                    <FileText className="h-3 w-3" strokeWidth={1.75} />
                                    <span className="max-w-[120px] truncate">{att.name}</span>
                                  </div>
                                ),
                              )}
                            </div>
                          )}

                          {isEditing ? (
                            <div className="w-full space-y-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3">
                              <textarea
                                rows={3}
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="w-full resize-none bg-transparent text-sm text-[var(--text-primary)] focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingMsgId(null)}
                                  className="rounded-md px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedUserMessage(msg.id)}
                                  className="rounded-md bg-[var(--btn-primary-bg)] px-3 py-1 text-xs font-semibold text-[var(--btn-primary-fg)]"
                                >
                                  Gửi lại
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="max-w-[88%] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                              {msg.content}
                            </div>
                          )}

                          {!isEditing && (
                            <div className="flex flex-wrap items-center justify-end gap-1 text-[11px] text-[var(--text-muted)] opacity-100 transition-opacity sm:opacity-75 sm:group-hover:opacity-100 focus-within:opacity-100">
                              <span className="mr-1 font-mono tabular-nums">
                                {formatViTime(msg.createdAt)}
                              </span>
                              <button
                                type="button"
                                data-testid={`copilot-edit-msg-${msg.id}`}
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditingText(msg.content);
                                }}
                                className="inline-flex h-6 items-center gap-1 rounded px-1.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                <Edit2 className="h-3 w-3" strokeWidth={1.75} />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`copilot-recall-msg-${msg.id}`}
                                onClick={() => void handleRecallUserMessage(msg.id)}
                                className="inline-flex h-6 items-center gap-1 rounded px-1.5 hover:bg-[var(--bg-hover)] hover:text-amber-400"
                              >
                                <Undo2 className="h-3 w-3" strokeWidth={1.75} />
                                <span>Thu hồi</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`copilot-fork-msg-${msg.id}`}
                                onClick={() => void handleForkFromMessage(msg.id)}
                                className="inline-flex h-6 items-center gap-1 rounded px-1.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                                <span>Mở nhánh</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    }

                    const stepsExpanded = Boolean(expandedStepsMsgIds[msg.id]);

                    return (
                      <div key={msg.id} className="space-y-2.5">
                        {/* Collapsible Tool Execution Timeline */}
                        {msg.toolSteps && msg.toolSteps.length > 0 && (
                          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStepsMsgIds((p) => ({
                                  ...p,
                                  [msg.id]: !p[msg.id],
                                }))
                              }
                              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Terminal className="h-3.5 w-3.5" strokeWidth={1.75} />
                                <span>Tiến trình thực thi ({msg.toolSteps.length})</span>
                              </span>
                              {stepsExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                              )}
                            </button>
                            {stepsExpanded && (
                              <div className="space-y-1.5 border-t border-[var(--border-hairline)] px-3 py-2.5 text-xs">
                                {msg.toolSteps.map((step) => (
                                  <div key={step.id} className="space-y-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {step.label}
                                      </span>
                                      <span className="text-[11px] text-[var(--text-muted)]">
                                        {step.status === 'completed'
                                          ? 'Hoàn tất'
                                          : step.status === 'denied'
                                            ? 'Đã từ chối'
                                            : 'Lỗi'}
                                      </span>
                                    </div>
                                    <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                                      {step.target}
                                    </div>
                                    {step.resultSummary && (
                                      <div className="text-[11px] text-[var(--text-secondary)]">
                                        {step.resultSummary}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Web Grounding Horizontal Source Cards Strip */}
                        {msg.groundingSources && msg.groundingSources.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                              <Globe className="h-3 w-3" strokeWidth={1.75} />
                              <span>Nguồn Web xác thực ({msg.groundingSources.length})</span>
                            </div>
                            <div className="flex gap-2 overflow-x-auto pb-1">
                              {msg.groundingSources.map((src, i) => (
                                <a
                                  key={`${src.uri}_${i}`}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex w-48 shrink-0 flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs transition-colors hover:border-[var(--border-strong)]"
                                >
                                  <span className="line-clamp-2 font-medium text-[var(--text-primary)]">
                                    {src.title}
                                  </span>
                                  <span className="mt-1 inline-flex items-center gap-1 truncate font-mono text-[10px] text-[var(--text-muted)]">
                                    <span className="truncate">
                                      {src.uri.replace(/^https?:\/\//, '')}
                                    </span>
                                    <ExternalLink className="h-2.5 w-2.5 shrink-0" strokeWidth={1.75} />
                                  </span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Reply Body or Honest Error */}
                        {renderMultiLayerTraceCard(msg)}
                        {msg.error ? (
                          <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                            <div className="min-w-0 flex-1">
                              <p>{msg.error}</p>
                              <button
                                type="button"
                                onClick={() => handleRegenerateReply(msg.id)}
                                className="mt-1.5 inline-flex items-center gap-1 font-medium underline"
                              >
                                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                                <span>Thử lại</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <MarkdownRenderer content={msg.content} />
                        )}

                        {/* Clickable "Mở trong Canvas" Cards */}
                        {msgArtifacts.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msgArtifacts.map((art) => (
                              <button
                                key={art.id}
                                type="button"
                                onClick={() => setOpenArtifactId(art.id)}
                                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                              >
                                <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                                <span>Mở trong Canvas: {art.title}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Compact Document-First Action Row + Smart Workflow Chips directly below every AI reply */}
                        {!msg.error && msg.content.trim().length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1">
                            <button
                              type="button"
                              onClick={() => handleAppendReplyToDoc(msg.content)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--btn-primary-bg)] px-2.5 text-[11.5px] font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                              <span>Thêm vào tài liệu</span>
                            </button>

                            {/* Smart Workflow 1: Detect multi-step plan / checklist → 1-tap Mission */}
                            {activeSession && detectActionablePlanOrChecklist(msg.content) && (
                              <button
                                type="button"
                                data-testid={`open-mission-chip-${msg.id}`}
                                onClick={() => {
                                  const derivedTitle = derivePageTitleFromContent(msg.content);
                                  const base = ensureMissionForSession(activeSession, experienceMode);
                                  setMissionsBySession((prev) => ({
                                    ...prev,
                                    [activeSession.id]: {
                                      ...base,
                                      title: derivedTitle || base.title,
                                      updatedAt: Date.now(),
                                    },
                                  }));
                                  setMissionPanelMode('open');
                                  onNotify(`Đã mở Mission từ kế hoạch: “${derivedTitle}”.`);
                                }}
                                className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
                              >
                                <Target className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.75} />
                                <span>Mở thành Mission</span>
                              </button>
                            )}

                            {/* Smart Workflow 2: Save completed AI flow into Skill / Pipeline */}
                            <button
                              type="button"
                              data-testid={`save-skill-pipeline-${msg.id}`}
                              onClick={async () => {
                                const title = derivePageTitleFromContent(msg.content);
                                const cmdId = createId('cmd');
                                const triggerSlug = `/quytrinh_${cmdId.slice(-4)}`;
                                await db.commands.put({
                                  id: cmdId,
                                  trigger: triggerSlug,
                                  label: title.slice(0, 48),
                                  description: 'Lưu nhanh từ hội thoại AI Co-Pilot',
                                  template: msg.content.slice(0, 1800),
                                  createdAt: Date.now(),
                                });
                                onNotify(
                                  `Đã lưu mẫu "${title.slice(0, 36)}" thành lệnh ${triggerSlug} — mở Tự động hóa / Dạy AI để tinh chỉnh.`,
                                );
                                if (onOpenTeachMode) onOpenTeachMode();
                                else if (onOpenAutomation) onOpenAutomation();
                              }}
                              title="Lưu quy trình này thành Kỹ năng / Pipeline tái sử dụng"
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <BookmarkPlus className="h-3 w-3" strokeWidth={1.75} />
                              <span>Lưu thành Kỹ năng / Pipeline</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleReplaceDocWithReply(msg.content)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <Replace className="h-3 w-3" strokeWidth={1.75} />
                              <span>Thay thế</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCreateNewPageFromReply(msg.content)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <FilePlus2 className="h-3 w-3" strokeWidth={1.75} />
                              <span>Trang mới</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyReply(msg.id, msg.content)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" strokeWidth={1.75} />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                                  <span>Chép</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              data-testid={`fork-reply-${msg.id}`}
                              onClick={() => void handleForkFromMessage(msg.id)}
                              title="Rẽ nhánh thành cuộc trò chuyện mới từ phản hồi này (giữ nguyên toàn bộ ngữ cảnh)"
                              aria-label="Rẽ nhánh hội thoại từ phản hồi AI này"
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                              <span>Rẽ nhánh</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRegenerateReply(msg.id)}
                              title="Tạo lại phản hồi"
                              aria-label="Tạo lại phản hồi"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            >
                              <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                          </div>
                        )}

                        {/* Web Grounding 3 Clickable Follow-up Chips */}
                        {msg.followUps && msg.followUps.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <span className="text-[11px] text-[var(--text-muted)]">Hỏi tiếp</span>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.followUps.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => handleSendPrompt(q)}
                                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Mandatory Human-in-the-Loop Action Approval Cards */}
                  {pendingApprovals.map((proposal) => (
                    <div
                      key={proposal.id}
                      className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                          strokeWidth={1.75}
                        />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            Phê duyệt hành động — {proposal.toolName}
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">{proposal.reason}</p>
                          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] break-all">
                            {proposal.method} {proposal.target}
                          </div>
                          <pre className="max-h-24 overflow-auto rounded-lg bg-[var(--code-bg)] p-2 font-mono text-[11px] text-[var(--text-secondary)]">
                            {JSON.stringify(proposal.params, null, 2)}
                          </pre>
                          <div className="flex items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleApproveTool(proposal)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Cho phép</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDenyTool(proposal)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Live Streaming Output */}
                  {isStreaming && (
                    <div className="space-y-2">
                      {streamingSources.length > 0 && (
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Đã tìm thấy {streamingSources.length} nguồn Web
                          {streamingQueries.length > 0 ? ` · ${streamingQueries[0]}` : ''}
                        </div>
                      )}
                      {streamingContent ? (
                        <MarkdownRenderer content={streamingContent} />
                      ) : (
                        <div className="flex items-center gap-1.5 py-2" aria-label="Đang tạo phản hồi">
                          <span className="ron-dot h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]" />
                          <span className="ron-dot ron-dot-2 h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]" />
                          <span className="ron-dot ron-dot-3 h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]" />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Floating Scroll-to-Bottom Button */}
            {showScrollBottom && (
              <button
                type="button"
                onClick={() => scrollToBottom(true)}
                aria-label="Cuộn xuống tin nhắn mới nhất"
                className="sticky bottom-3 left-1/2 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                style={{ boxShadow: 'var(--shadow-popover)' }}
              >
                <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* Bottom Composer Area */}
          <div className="safe-pb shrink-0 px-3 pt-2 pb-3">
            {(missingProviderNotice || keySetupPromptOpen) && (
              <div
                role="status"
                className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-[10px] border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {missingProviderNotice?.title ?? 'Cần cấu hình Gemini API Key'}
                  </span>
                  <span className="ml-1.5 text-[var(--text-secondary)]">
                    — {missingProviderNotice?.detail ?? 'Mở Cài đặt để nhập khóa API và tiếp tục gửi.'}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {onRecheckServerStatus && (
                    <button
                      type="button"
                      disabled={recheckingServer}
                      onClick={() => {
                        setRecheckingServer(true);
                        Promise.resolve(onRecheckServerStatus()).finally(() =>
                          setRecheckingServer(false),
                        );
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${recheckingServer ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span>Kiểm tra lại</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setKeySetupPromptOpen(false);
                      onOpenSettings();
                    }}
                    className="inline-flex h-8 shrink-0 items-center rounded-[7px] bg-[var(--btn-primary-bg)] px-2.5 text-[11.5px] font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                  >
                    Cấu hình Key
                  </button>
                </div>
              </div>
            )}

            {renderQueuedMessagesPanel()}

            <ChatComposer
              sessionId={activeSession?.id ?? null}
              draft={activeSession?.draft ?? ''}
              onDraftChange={handleDraftChange}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              webSearchEnabled={activeSession?.webSearchEnabled ?? false}
              onToggleWebSearch={(val) => updateActiveSession({ webSearchEnabled: val })}
              activeSourcesCount={enabledSources.length}
              strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
              onOpenNotebook={() => setNotebookOpen(true)}
              onClearSources={handleClearProjectSources}
              roles={roles}
              activeRoleId={activeSession?.roleId ?? null}
              onSelectRole={handleSelectRoleWithMultiLayer}
              contexts={contexts}
              activeContextIds={activeSession?.activeContextIds ?? []}
              onToggleContext={(ctxId) => {
                const curr = activeSession?.activeContextIds ?? [];
                const next = curr.includes(ctxId)
                  ? curr.filter((id) => id !== ctxId)
                  : [...curr, ctxId];
                updateActiveSession({ activeContextIds: next });
              }}
              commands={commands}
              model={activeSession?.model ?? settings.defaultModel}
              onSelectModel={(model) => updateActiveSession({ model })}
              settings={settings}
              isStreaming={isStreaming}
              onSend={(text) => handleSendPrompt(text)}
              onQueueMessage={(text) => void handleQueueMessage(text)}
              queuedCount={activeQueuedMessages.length}
              onStop={handleStopStreaming}
              onOpenLive={() => setLiveOpen(true)}
              experienceMode={experienceMode}
              onSelectExperienceMode={(mode) => void handleSelectExperienceMode(mode)}
              activeSkillId={activeSkillId}
              onSelectActiveSkill={(skillId) => void handleSelectActiveSkill(skillId)}
              onOpenSkillLibrary={onOpenSkillLibrary}
              hasActivePage={Boolean(activePage)}
              activePageTitle={activePage?.title || null}
              includeActivePage={includeActivePage}
              onToggleIncludeActivePage={(include) =>
                void updateActiveSession({ includeActivePageContext: include })
              }
              hasActiveArtifact={Boolean(openArtifact)}
              planModeEnabled={planModeEnabled}
              onTogglePlanMode={() => setPlanModeEnabled((v) => !v)}
              multiLayerGp07={multiLayerGp07Enabled}
              onToggleMultiLayerGp07={() =>
                void updateActiveSession({ multiLayerGp07: !multiLayerGp07Enabled })
              }
              runtimeSnapshot={runtimeSnapshot}
              onNotify={(msg) => onNotify(msg)}
            />
          </div>
        </aside>
      )}

      {/* Split Artifact Canvas */}
      {openArtifact && (
        <ArtifactCanvas
          artifact={openArtifact}
          widthPercent={artifactWidthPercent}
          onResizeStart={() => {
            resizingArtifactRef.current = true;
            document.body.style.cursor = 'col-resize';
          }}
          onSelectVersion={(artId, ver) => {
            db.artifacts.update(artId, { currentVersion: ver });
          }}
          onVerifyArtifact={(artId) => {
            void db.artifacts.update(artId, {
              verificationState: 'VERIFIED',
              reworkRequestedNote: undefined,
              updatedAt: Date.now(),
            });
            onNotify('Đã đánh dấu Artifact là VERIFIED (vẫn cần con người Chấp nhận).');
          }}
          onAcceptArtifact={(artId) => {
            void db.artifacts.update(artId, {
              acceptedByHuman: true,
              reworkRequestedNote: undefined,
              updatedAt: Date.now(),
            });
            onNotify('Con người đã Chấp nhận (ACCEPTED) Artifact này.');
          }}
          onRequestRework={(art, content, reason) => {
            void db.artifacts.update(art.id, {
              verificationState: 'HOLD',
              acceptedByHuman: false,
              reworkRequestedNote: reason,
              updatedAt: Date.now(),
            });
            setCopilotOpen(true);
            void updateActiveSession({
              draft: `Yêu cầu làm lại "${art.title}" (v${art.currentVersion}):\n- Lý do cần sửa: ${reason}\n\n---\nBản hiện tại:\n\`\`\`${art.language}\n${content.slice(0, 6000)}\n\`\`\``,
            });
            onNotify('Đã đánh dấu HOLD và chuyển yêu cầu làm lại sang AI Co-Pilot.');
          }}
          onSaveAsPage={async (art, content) => {
            const body =
              art.kind === 'markdown'
                ? content
                : `\`\`\`${art.language || art.kind}\n${content}\n\`\`\``;
            const created = await onCreatePage(
              scopedProjectId,
              `${art.title} (v${art.currentVersion})`,
              wrapAiGeneratedContent(body),
            );
            onNotify(`Đã lưu Artifact thành trang tài liệu “${created.title}”.`);
          }}
          onRequestAiEdit={(art, content) => {
            setCopilotOpen(true);
            updateActiveSession({
              draft: `Hãy chỉnh sửa bản "${art.title}" (v${art.currentVersion}) theo yêu cầu sau:\n\n[Yêu cầu chỉnh sửa của bạn]\n\n---\nNội dung hiện tại:\n\`\`\`${art.language}\n${content.slice(0, 6000)}\n\`\`\``,
            });
            onNotify('Đã chèn nội dung Canvas vào khung Co-Pilot để yêu cầu AI chỉnh sửa.');
          }}
          onClose={() => setOpenArtifactId(null)}
        />
      )}
      </div>

      {/* Notebook Drawer */}
      <NotebookDrawer
        open={notebookOpen}
        onClose={() => setNotebookOpen(false)}
        activeProject={activeProject}
        sources={projectSources}
        strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
        onToggleStrict={(val) => updateActiveSession({ strictSourcesOnly: val })}
      />

      {/* Gemini Live Voice & Vision Overlay (Lazy-loaded) */}
      {liveOpen && (
        <Suspense fallback={null}>
          <LiveVoiceOverlay
            open={liveOpen}
            settings={settings}
            bridgeConnected={bridgeConnected}
            systemInstruction={liveSystemInstruction}
            onCloseAndSave={handleLiveCloseAndSave}
          />
        </Suspense>
      )}
    </div>
  );
};
