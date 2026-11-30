import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit2,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Plus,
  RefreshCw,
  Replace,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { executeHttpViaProxy, streamAiResponse } from '../../core/aiGateway';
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
  replacePageContent,
} from '../../core/logic';
import type {
  AiRole,
  AppSettings,
  ArtifactItem,
  Attachment,
  ChatMessage,
  ChatWorkspaceView,
  ContextBlock,
  GroundingSource,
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
import { ArtifactCanvas } from './ArtifactCanvas';
import { ChatComposer } from './ChatComposer';
import { DocumentCanvas } from './DocumentCanvas';
import { LiveVoiceOverlay } from './LiveVoiceOverlay';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NotebookDrawer } from './NotebookDrawer';
import { WorkbenchAutomation } from './WorkbenchAutomation';
import { WorkbenchCustomize } from './WorkbenchCustomize';

interface WorkspaceDomainProps {
  workspaceView: ChatWorkspaceView;
  pages: WorkspacePage[];
  activePage: WorkspacePage | null;
  activeProject: Project | null;
  sessions: Session[];
  activeSession: Session | null;
  artifacts: ArtifactItem[];
  sources: SourceDoc[];
  roles: AiRole[];
  contexts: ContextBlock[];
  commands: SlashCommand[];
  pipelines: Pipeline[];
  pipelineRuns: PipelineRun[];
  triggers: TriggerItem[];
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  onSelectSession: (id: string) => void;
  onCreateOrReuseSession: (projectId: string | null) => Promise<Session>;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onCreatePage: (
    projectId?: string | null,
    initialTitle?: string,
    initialContent?: string,
  ) => Promise<WorkspacePage>;
  onOpenSettings: () => void;
  onNotify: (text: string, undoAction?: () => void) => void;
}

const COPILOT_SUGGESTIONS = [
  'Phản biện kế hoạch trong tài liệu này theo khung GP-07',
  'Đề xuất bảng mốc thời gian và hành động 7 ngày tới',
  'Tóm tắt 3 điểm cốt lõi và rủi ro cần xử lý trước',
];

export const WorkspaceDomain: React.FC<WorkspaceDomainProps> = ({
  workspaceView,
  activePage,
  activeProject,
  sessions,
  activeSession,
  artifacts,
  sources,
  roles,
  contexts,
  commands,
  pipelines,
  pipelineRuns,
  triggers,
  settings,
  serverGeminiConfigured,
  onSelectSession,
  onCreateOrReuseSession,
  onUpdatePage,
  onCreatePage,
  onOpenSettings,
  onNotify,
}) => {
  // Co-Pilot layout states (380-440px resizable, collapsible, expandable fullscreen)
  const [copilotOpen, setCopilotOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [copilotExpanded, setCopilotExpanded] = useState(false);
  const [copilotWidth, setCopilotWidth] = useState(410);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);

  // Composer & Chat states
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingSources, setStreamingSources] = useState<GroundingSource[]>([]);
  const [streamingQueries, setStreamingQueries] = useState<string[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [activeToolSteps, setActiveToolSteps] = useState<ToolExecutionStep[]>([]);
  const [expandedStepsMsgIds, setExpandedStepsMsgIds] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Capability drawers & overlays
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [openArtifactId, setOpenArtifactId] = useState<string | null>(null);
  const [artifactWidthPercent, setArtifactWidthPercent] = useState(48);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sessionMenuRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const resizingCopilotRef = useRef(false);
  const resizingArtifactRef = useRef(false);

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

  // Honest provider readiness check
  const missingProviderNotice = useMemo(() => {
    if (settings.activeProvider === 'gemini') {
      if (!serverGeminiConfigured && !settings.geminiApiKey.trim()) {
        return {
          title: 'Chưa có Gemini API Key',
          detail: 'Cấu hình khóa API trong Cài đặt để bắt đầu trò chuyện với Gemini Cloud.',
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
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    if (isStreaming) {
      scrollToBottom(false);
    }
  }, [streamingContent, isStreaming]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 120);
  };

  const ensureSession = async (): Promise<Session> => {
    if (activeSession) return activeSession;
    return await onCreateOrReuseSession(scopedProjectId);
  };

  const updateActiveSession = async (patch: Partial<Session>) => {
    const session = await ensureSession();
    await persistSessionUpdate(session.id, patch);
  };

  const handleDraftChange = async (val: string) => {
    const session = await ensureSession();
    await persistSessionDraft(session.id, val);
  };

  const runAssistantTurn = async (
    session: Session,
    historyMessages: ChatMessage[],
    extraContents?: Array<Record<string, unknown>>,
    accumulatedSteps: ToolExecutionStep[] = [],
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingSources([]);
    setStreamingQueries([]);
    setPendingApprovals([]);
    setActiveToolSteps(accumulatedSteps);

    const systemInstruction = buildSystemInstruction({
      role: activeRole,
      contexts: activeContexts,
      sources: enabledSources,
      strictSourcesOnly: session.strictSourcesOnly,
      webSearchEnabled: session.webSearchEnabled,
      activePage,
    });

    let capturedSources: GroundingSource[] = [];
    let capturedQueries: string[] = [];
    let capturedProposals: PendingApproval[] = [];
    let rawReply = '';

    try {
      rawReply = await streamAiResponse({
        settings,
        model: session.model || settings.defaultModel,
        messages: historyMessages,
        systemInstruction,
        enableWebSearch: session.webSearchEnabled,
        enableTools: settings.enableAgentTools,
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
          setPendingApprovals(proposals);
        },
      });

      if (capturedProposals.length > 0) {
        const newSteps: ToolExecutionStep[] = capturedProposals.map((p) => ({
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
        setActiveToolSteps([...accumulatedSteps, ...newSteps]);
        setIsStreaming(false);
        return;
      }

      const { cleanText, followUps } = parseFollowUpsFromReply(rawReply);
      const assistantMsgId = createId('msg');

      // Detect Canvas Artifacts (HTML, substantial code, long markdown)
      const detected = extractArtifactsFromMarkdown(cleanText);
      const savedArtifactIds: string[] = [];

      for (const draft of detected) {
        const existingArt = artifacts.find(
          (a) => a.sessionId === session.id && a.title === draft.title,
        );
        if (existingArt) {
          const nextVer =
            Math.max(...existingArt.versions.map((v) => v.version), 0) + 1;
          await db.artifacts.update(existingArt.id, {
            versions: [
              ...existingArt.versions,
              { version: nextVer, content: draft.content, createdAt: Date.now() },
            ],
            currentVersion: nextVer,
            updatedAt: Date.now(),
          });
          savedArtifactIds.push(existingArt.id);
        } else {
          const artId = createId('art');
          await db.artifacts.put({
            id: artId,
            sessionId: session.id,
            messageId: assistantMsgId,
            title: draft.title,
            kind: draft.kind,
            language: draft.language,
            versions: [{ version: 1, content: draft.content, createdAt: Date.now() }],
            currentVersion: 1,
            updatedAt: Date.now(),
          });
          savedArtifactIds.push(artId);
        }
      }

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: cleanText,
        createdAt: Date.now(),
        groundingSources: capturedSources.length > 0 ? capturedSources : undefined,
        groundingQueries: capturedQueries.length > 0 ? capturedQueries : undefined,
        followUps: followUps.length > 0 ? followUps : undefined,
        toolSteps: accumulatedSteps.length > 0 ? accumulatedSteps : undefined,
        artifactIds: savedArtifactIds.length > 0 ? savedArtifactIds : undefined,
        modelUsed: session.model || settings.defaultModel,
        providerUsed: settings.activeProvider,
      };

      const latest = await db.sessions.get(session.id);
      const nextMessages = [...(latest?.messages ?? historyMessages), assistantMsg];
      await persistSessionUpdate(session.id, { messages: nextMessages });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (rawReply.trim()) {
          const stoppedMsg: ChatMessage = {
            id: createId('msg'),
            role: 'assistant',
            content: `${rawReply.trim()}\n\n*(Đã dừng bởi người dùng)*`,
            createdAt: Date.now(),
          };
          const latest = await db.sessions.get(session.id);
          await persistSessionUpdate(session.id, {
            messages: [...(latest?.messages ?? historyMessages), stoppedMsg],
          });
        }
      } else {
        const errText =
          err instanceof Error ? err.message : 'Không thể nhận phản hồi từ nhà cung cấp AI.';
        const errMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: '',
          error: errText,
          createdAt: Date.now(),
        };
        const latest = await db.sessions.get(session.id);
        await persistSessionUpdate(session.id, {
          messages: [...(latest?.messages ?? historyMessages), errMsg],
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingSources([]);
      setStreamingQueries([]);
      requestAnimationFrame(() => scrollToBottom(true));
    }
  };

  const handleSendPrompt = async (overrideText?: string) => {
    const session = await ensureSession();
    const content = (overrideText !== undefined ? overrideText : session.draft).trim();
    if (!content && attachments.length === 0) return;

    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      createdAt: Date.now(),
    };

    const isFirstMessage = session.messages.length === 0;
    const nextMessages = [...session.messages, userMsg];
    const nextTitle = isFirstMessage ? deriveSessionTitle(content) : session.title;

    await persistSessionUpdate(session.id, {
      title: nextTitle,
      messages: nextMessages,
      draft: overrideText !== undefined ? session.draft : '',
    });

    setAttachments([]);
    requestAnimationFrame(() => scrollToBottom(true));

    await runAssistantTurn(
      { ...session, title: nextTitle, messages: nextMessages },
      nextMessages,
    );
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
  };

  // Human-in-the-loop Approval handlers
  const handleApproveTool = async (proposal: PendingApproval) => {
    const session = activeSession;
    if (!session) return;

    setPendingApprovals((prev) => prev.filter((p) => p.id !== proposal.id));

    const runningSteps: ToolExecutionStep[] = activeToolSteps.map((s) =>
      s.id === proposal.id ? { ...s, status: 'running' } : s,
    );
    setActiveToolSteps(runningSteps);

    const headers: Record<string, string> = {};
    let targetUrl = proposal.target;
    let bodyStr: string | undefined;

    if (proposal.toolName === 'call_bridge_pc') {
      if (!settings.bridgeBaseUrl.trim()) {
        const failMsg = 'Chưa cấu hình URL RON-SHO Bridge PC trong Cài đặt.';
        await logAudit({
          action: 'Bridge PC Tool Call',
          target: targetUrl,
          decision: 'error',
          detail: failMsg,
        });
        const updated = runningSteps.map((s) =>
          s.id === proposal.id ? { ...s, status: 'error' as const, resultSummary: failMsg } : s,
        );
        setActiveToolSteps(updated);
        onNotify(failMsg);
        return;
      }
      const base = settings.bridgeBaseUrl.trim().replace(/\/+$/, '');
      const ep = String(proposal.params.endpoint || '/api/v2/chatbot/health');
      targetUrl = ep.startsWith('http') ? ep : `${base}${ep.startsWith('/') ? '' : '/'}${ep}`;
      if (settings.bridgeToken.trim()) {
        headers['X-RON-BRIDGE-TOKEN'] = settings.bridgeToken.trim();
      }
      if (proposal.params.payload) bodyStr = String(proposal.params.payload);
    } else {
      targetUrl = String(proposal.params.url || '');
      if (proposal.params.body) bodyStr = String(proposal.params.body);
    }

    const res = await executeHttpViaProxy({
      url: targetUrl,
      method: proposal.method,
      headers,
      body: bodyStr,
    });

    await logAudit({
      action: `AI Tool: ${proposal.toolName}`,
      target: targetUrl,
      decision: res.ok ? 'approved' : 'error',
      detail: res.error ? res.error : `HTTP ${res.status} (${res.durationMs}ms)`,
    });

    const finishedSteps: ToolExecutionStep[] = runningSteps.map((s) =>
      s.id === proposal.id
        ? {
            ...s,
            status: res.ok ? 'completed' : 'error',
            resultSummary: res.error
              ? res.error
              : `HTTP ${res.status} · ${res.body.slice(0, 160)}`,
          }
        : s,
    );
    setActiveToolSteps(finishedSteps);

    const extraContents: Array<Record<string, unknown>> = [];
    if (proposal.modelParts) {
      extraContents.push({ role: 'model', parts: proposal.modelParts });
    }
    extraContents.push({
      role: 'user',
      parts: [
        {
          functionResponse: {
            id: proposal.callId,
            name: proposal.toolName,
            response: {
              ok: res.ok,
              status: res.status,
              body: res.error || res.body.slice(0, 8000),
            },
          },
        },
      ],
    });

    await runAssistantTurn(session, session.messages, extraContents, finishedSteps);
  };

  const handleDenyTool = async (proposal: PendingApproval) => {
    const session = activeSession;
    setPendingApprovals((prev) => prev.filter((p) => p.id !== proposal.id));

    await logAudit({
      action: `AI Tool: ${proposal.toolName}`,
      target: proposal.target,
      decision: 'denied',
      detail: 'Người dùng từ chối phê duyệt hành động.',
    });

    const updatedSteps: ToolExecutionStep[] = activeToolSteps.map((s) =>
      s.id === proposal.id
        ? { ...s, status: 'denied', resultSummary: 'Người dùng đã từ chối.' }
        : s,
    );
    setActiveToolSteps(updatedSteps);

    if (session) {
      const extraContents: Array<Record<string, unknown>> = [];
      if (proposal.modelParts) {
        extraContents.push({ role: 'model', parts: proposal.modelParts });
      }
      extraContents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              id: proposal.callId,
              name: proposal.toolName,
              response: {
                ok: false,
                deniedByUser: true,
                message: 'Người dùng đã từ chối cho phép thực hiện hành động bên ngoài này.',
              },
            },
          },
        ],
      });
      await runAssistantTurn(session, session.messages, extraContents, updatedSteps);
    }
  };

  // Document-First Co-Pilot Actions below every AI reply
  const handleAppendReplyToDoc = async (replyText: string) => {
    if (!activePage) {
      await onCreatePage(scopedProjectId, derivePageTitleFromContent(replyText), replyText);
      onNotify('Đã tạo trang mới từ phản hồi AI.');
      return;
    }

    const previousSnapshot = {
      title: activePage.title,
      content: activePage.content,
      versions: activePage.versions,
      updatedAt: activePage.updatedAt,
    };

    const nextPage = appendContentToPage(activePage, replyText, 'Trước khi thêm từ AI Co-Pilot');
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
    if (!activePage) {
      await onCreatePage(scopedProjectId, derivePageTitleFromContent(replyText), replyText);
      return;
    }

    const previousSnapshot = {
      title: activePage.title,
      content: activePage.content,
      versions: activePage.versions,
      updatedAt: activePage.updatedAt,
    };

    const nextPage = replacePageContent(activePage, replyText, 'Trước khi thay thế từ AI Co-Pilot');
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
    await onCreatePage(scopedProjectId, title, replyText);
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

    const updatedMsgs = activeSession.messages.slice(0, idx + 1).map((m, i) =>
      i === idx ? { ...m, content: editingText.trim() } : m,
    );
    await persistSessionUpdate(activeSession.id, { messages: updatedMsgs });
    setEditingMsgId(null);
    setEditingText('');
    await runAssistantTurn({ ...activeSession, messages: updatedMsgs }, updatedMsgs);
  };

  const handleRegenerateReply = async (assistantMsgId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;

    const truncated = activeSession.messages.slice(0, idx);
    await persistSessionUpdate(activeSession.id, { messages: truncated });
    await runAssistantTurn({ ...activeSession, messages: truncated }, truncated);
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

  if (workspaceView === 'automation') {
    return (
      <WorkbenchAutomation
        pipelines={pipelines}
        pipelineRuns={pipelineRuns}
        triggers={triggers}
        roles={roles}
        settings={settings}
        onNotify={(msg) => onNotify(msg)}
      />
    );
  }

  if (workspaceView === 'customize') {
    return (
      <WorkbenchCustomize
        roles={roles}
        contexts={contexts}
        commands={commands}
        settings={settings}
        onNotify={(msg) => onNotify(msg)}
      />
    );
  }

  const messages = activeSession?.messages ?? [];

  const liveSystemInstruction = buildSystemInstruction({
    role: activeRole,
    contexts: activeContexts,
    sources: enabledSources,
    strictSourcesOnly: activeSession?.strictSourcesOnly ?? false,
    webSearchEnabled: false,
    activePage,
  });

  return (
    <div ref={containerRef} className="relative flex h-full w-full overflow-hidden">
      {/* Center Document Canvas (hidden only when Co-Pilot is expanded fullscreen) */}
      {!copilotExpanded && (
        <DocumentCanvas
          page={activePage}
          project={activeProject}
          copilotOpen={copilotOpen}
          onOpenCopilot={() => setCopilotOpen(true)}
          onUpdatePage={onUpdatePage}
          onCreatePage={() => onCreatePage(scopedProjectId)}
          onNotify={(msg) => onNotify(msg)}
        />
      )}

      {/* Right-Side AI Co-Pilot Panel (380-440px default 410px, resizable, collapsible, expandable fullscreen) */}
      {copilotOpen && (
        <aside
          aria-label="AI Co-Pilot"
          style={
            copilotExpanded
              ? undefined
              : ({ '--copilot-w': `${copilotWidth}px` } as React.CSSProperties)
          }
          className={`relative flex h-full flex-col bg-[var(--bg-canvas)] ${
            copilotExpanded
              ? 'min-w-0 flex-1'
              : 'w-full shrink-0 border-l border-[var(--border-hairline)] lg:w-[var(--copilot-w)] max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-[42px] max-lg:z-40 max-lg:h-auto max-lg:border-l-0 max-lg:border-t'
          }`}
        >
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

          {/* Co-Pilot Compact Header */}
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5">
            <div ref={sessionMenuRef} className="relative flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSessionMenuOpen((v) => !v)}
                aria-expanded={sessionMenuOpen}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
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
                    className="mb-1 flex w-full items-center gap-2 rounded-lg bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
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
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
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
              <button
                type="button"
                onClick={async () => {
                  const reused = findReusableEmptySession(sessions, scopedProjectId);
                  if (reused) onSelectSession(reused.id);
                  else await onCreateOrReuseSession(scopedProjectId);
                }}
                title="Hội thoại mới"
                aria-label="Hội thoại Co-Pilot mới"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={() => setCopilotExpanded((v) => !v)}
                title={copilotExpanded ? 'Thu gọn về thanh bên phải' : 'Mở rộng toàn màn hình'}
                aria-label={copilotExpanded ? 'Thu gọn Co-Pilot' : 'Mở rộng Co-Pilot toàn màn hình'}
                className="hidden h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
              >
                {copilotExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCopilotExpanded(false);
                  setCopilotOpen(false);
                }}
                title="Ẩn bảng AI Co-Pilot"
                aria-label="Ẩn bảng AI Co-Pilot"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelRightClose className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Quiet auto-read page context line */}
          {activePage && (
            <div className="flex items-center gap-1.5 border-b border-[var(--border-hairline)] px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
              <FileText className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                Ngữ cảnh trang:{' '}
                <span className="text-[var(--text-secondary)]">
                  {activePage.title || 'Trang chưa đặt tên'}
                </span>
              </span>
            </div>
          )}

          {/* Message Stream */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="relative min-h-0 flex-1 overflow-y-auto px-4 py-5"
          >
            <div className={copilotExpanded ? 'mx-auto max-w-3xl space-y-6' : 'space-y-5'}>
              {messages.length === 0 && !isStreaming ? (
                <div className="flex flex-col items-center justify-center px-2 py-10 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold tracking-tight text-[var(--text-primary)]">
                    RS
                  </div>
                  <h2 className="mt-4 text-base font-semibold tracking-tight text-[var(--text-primary)]">
                    Chào anh Ron, hôm nay mình làm gì?
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Co-Pilot tự động đọc trang đang mở để phân tích, phản biện hoặc viết tiếp cho anh.
                  </p>
                  <div className="mt-5 flex w-full flex-col gap-2">
                    {COPILOT_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => handleSendPrompt(s)}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        {s}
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
                            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <span className="font-mono tabular-nums">
                                {formatViTime(msg.createdAt)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditingText(msg.content);
                                }}
                                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                              >
                                <Edit2 className="h-3 w-3" strokeWidth={1.75} />
                                <span>Sửa</span>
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

                        {/* Primary Document-First Action Row directly below every AI reply */}
                        {!msg.error && msg.content.trim().length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => handleAppendReplyToDoc(msg.content)}
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--btn-primary-bg)] px-3 py-1 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
                            >
                              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                              <span>Thêm vào tài liệu</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleReplaceDocWithReply(msg.content)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <Replace className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Thay thế</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCreateNewPageFromReply(msg.content)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Tạo trang mới</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyReply(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  <span>Chép</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRegenerateReply(msg.id)}
                              title="Tạo lại phản hồi"
                              aria-label="Tạo lại phản hồi"
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
          <div className="safe-pb shrink-0 px-3.5 pt-2 pb-3.5">
            {missingProviderNotice && (
              <div className="mx-auto mb-2.5 flex max-w-3xl items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {missingProviderNotice.title}
                  </span>
                  <span className="ml-1.5 text-[var(--text-secondary)]">
                    — {missingProviderNotice.detail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="shrink-0 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                >
                  Cài đặt
                </button>
              </div>
            )}

            <ChatComposer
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
              onSelectRole={(roleId) => updateActiveSession({ roleId })}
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
              onSend={() => handleSendPrompt()}
              onStop={handleStopStreaming}
              onOpenLive={() => setLiveOpen(true)}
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

      {/* Notebook Drawer */}
      <NotebookDrawer
        open={notebookOpen}
        onClose={() => setNotebookOpen(false)}
        activeProject={activeProject}
        sources={projectSources}
        strictSourcesOnly={activeSession?.strictSourcesOnly ?? false}
        onToggleStrict={(val) => updateActiveSession({ strictSourcesOnly: val })}
      />

      {/* Gemini Live Voice & Vision Overlay */}
      <LiveVoiceOverlay
        open={liveOpen}
        settings={settings}
        systemInstruction={liveSystemInstruction}
        onCloseAndSave={handleLiveCloseAndSave}
      />
    </div>
  );
};
