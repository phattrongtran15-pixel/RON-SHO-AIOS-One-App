import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FilePlus2,
  Layers,
  ListTodo,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AGENT_OS_MODES,
  buildIdentitySystemPrompt,
  buildNextEpisodeAutoBrief,
  buildRepurposeOutputs,
  checkSeriesContinuity,
  DEFAULT_SYNCED_STYLE_GUIDE,
  draftAgentFromVietnameseBrief,
  exportBotTemplateJson,
  extractQuickTasksFromText,
  importBotTemplateJson,
  pickAgentOsMode,
  resolveKnowledgeCandidate,
  type AgentOsModeId,
  type AgentTriggerKind,
  type ContinuityCheckResult,
  type CustomAgentProfile,
  type EpisodeStatus,
  type KnowledgeQueueItem,
  type QuickDropTask,
  type QuickTaskPriority,
  type SeriesCampaign,
} from '../../core/customAgentsSeries';
import { createId, db, logAudit } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type { AppSettings, Project, WorkspacePage } from '../../core/types';

export interface CustomAgentsSeriesViewProps {
  settings: AppSettings;
  projects: Project[];
  pages: WorkspacePage[];
  activeProjectId: string | null;
  onCreateWorkspacePage: (title: string, content: string, projectId: string | null) => Promise<WorkspacePage | void>;
  onOpenPage?: (pageId: string) => void;
  onAskAiWithSystemPrompt?: (prompt: string) => void;
  onNotify: (msg: string) => void;
}

type StudioTab = 'agents' | 'identity' | 'series' | 'inbox_analytics';

const EPISODE_STATUS_META: Record<EpisodeStatus, { label: string; tone: string }> = {
  idea: { label: 'Ý tưởng', tone: 'text-[var(--text-muted)]' },
  writing: { label: 'Đang viết', tone: 'text-[var(--accent-primary)]' },
  gp07_review: { label: 'Phản biện GP-07', tone: 'text-amber-400' },
  published: { label: 'Đã xuất bản', tone: 'text-emerald-400' },
};

const PRIORITY_META: Record<QuickTaskPriority, { label: string; tone: string }> = {
  high: { label: 'Cao', tone: 'text-red-400' },
  medium: { label: 'Trung bình', tone: 'text-amber-400' },
  low: { label: 'Thấp', tone: 'text-[var(--text-muted)]' },
};

export const CustomAgentsSeriesView: React.FC<CustomAgentsSeriesViewProps> = ({
  settings,
  projects,
  pages,
  activeProjectId,
  onCreateWorkspacePage,
  onOpenPage,
  onNotify,
}) => {
  const agents =
    useLiveQuery(
      () => db.custom_agents.toArray().then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];
  const campaigns =
    useLiveQuery(
      () => db.series_campaigns.toArray().then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];
  const quickTasks =
    useLiveQuery(
      () => db.quick_tasks.toArray().then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];
  const knowledgeQueue =
    useLiveQuery(
      () => db.knowledge_queue.toArray().then((list) => [...list].sort((a, b) => b.createdAt - a.createdAt)),
      [],
    ) ?? [];
  const auditLogs =
    useLiveQuery(
      () => db.audit_logs.orderBy('timestamp').reverse().limit(25).toArray(),
      [],
    ) ?? [];

  const [activeTab, setActiveTab] = useState<StudioTab>('agents');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);

  // Conversational Bot Hiring modal/drawer state
  const [hiringOpen, setHiringOpen] = useState(false);
  const [hiringMode, setHiringMode] = useState<'conversational' | 'advanced'>('conversational');
  const [hiringBrief, setHiringBrief] = useState('');
  const [draftedAgent, setDraftedAgent] = useState<Omit<CustomAgentProfile, 'id'> | null>(null);

  // Synced Tone-of-Voice & Style Guide
  const [styleGuideDraft, setStyleGuideDraft] = useState(
    settings.syncedStyleGuide || DEFAULT_SYNCED_STYLE_GUIDE,
  );
  const [modeProbeText, setModeProbeText] = useState('');

  // Knowledge Queue inline edit
  const [editingKnowledgeId, setEditingKnowledgeId] = useState<string | null>(null);
  const [editingKnowledgeText, setEditingKnowledgeText] = useState('');
  const [newFactClaim, setNewFactClaim] = useState('');
  const [newFactSource, setNewFactSource] = useState('');

  // Series Studio state
  const [creatingSeries, setCreatingSeries] = useState(false);
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesArc, setNewSeriesArc] = useState('');
  const [continuityReport, setContinuityReport] = useState<ContinuityCheckResult | null>(null);
  const [repurposeList, setRepurposeList] = useState<Array<{ format: string; content: string }>>([]);

  // Quick-Drop Task Inbox state
  const [quickDropNotes, setQuickDropNotes] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<QuickTaskPriority>('medium');
  const [newTaskDue, setNewTaskDue] = useState('Tuần này');
  const [taskProjectFilter, setTaskProjectFilter] = useState<string>('all');

  const importFileRef = useRef<HTMLInputElement>(null);

  const activeAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? null,
    [agents, selectedAgentId],
  );

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) ?? campaigns[0] ?? null,
    [campaigns, selectedCampaignId],
  );

  const activeEpisode = useMemo(() => {
    if (!activeCampaign) return null;
    return (
      activeCampaign.episodes.find((e) => e.id === selectedEpisodeId) ??
      activeCampaign.episodes[activeCampaign.episodes.length - 1] ??
      null
    );
  }, [activeCampaign, selectedEpisodeId]);

  const pendingKnowledge = useMemo(
    () => knowledgeQueue.filter((k) => k.status === 'pending'),
    [knowledgeQueue],
  );

  const filteredQuickTasks = useMemo(() => {
    if (taskProjectFilter === 'all') return quickTasks;
    if (taskProjectFilter === 'none') return quickTasks.filter((t) => !t.projectId);
    return quickTasks.filter((t) => t.projectId === taskProjectFilter);
  }, [quickTasks, taskProjectFilter]);

  const modePreview = useMemo(() => {
    if (!modeProbeText.trim()) return null;
    return pickAgentOsMode(modeProbeText, activeAgent?.defaultMode ?? 'workspace_assistant');
  }, [modeProbeText, activeAgent]);

  // Conversational Bot Hiring handlers
  const handlePreviewHire = () => {
    if (!hiringBrief.trim()) {
      onNotify('Hãy mô tả ngắn công việc bằng tiếng Việt để hệ thống dựng hồ sơ Bot.');
      return;
    }
    const draft = draftAgentFromVietnameseBrief(hiringBrief);
    setDraftedAgent({
      ...draft,
      dataScopeProjectIds: activeProjectId ? [activeProjectId] : [],
      syncedStyleGuide: styleGuideDraft,
    });
  };

  const handleConfirmHire = async () => {
    const base =
      draftedAgent ??
      (hiringBrief.trim() ? draftAgentFromVietnameseBrief(hiringBrief) : null);
    if (!base) {
      onNotify('Vui lòng nhập mô tả công việc trước khi tuyển Bot.');
      return;
    }
    const created: CustomAgentProfile = {
      ...base,
      id: createId('agent'),
      syncedStyleGuide: styleGuideDraft,
      updatedAt: Date.now(),
    };
    await db.custom_agents.put(created);
    await logAudit({
      action: 'v5_agent_hired',
      target: `${created.name} (${created.handle})`,
      decision: 'executed',
      detail: created.oneJobStatement,
    });
    setSelectedAgentId(created.id);
    setHiringOpen(false);
    setHiringBrief('');
    setDraftedAgent(null);
    onNotify(`Đã tuyển ${created.name} (${created.handle}) — trạng thái Online.`);
  };

  const handleSaveGlobalStyleGuide = async () => {
    await db.settings.update('primary', { syncedStyleGuide: styleGuideDraft });
    const now = Date.now();
    await db.custom_agents.bulkPut(
      agents.map((a) => ({ ...a, syncedStyleGuide: styleGuideDraft, updatedAt: now })),
    );
    onNotify(`Đã đồng bộ Style Guide tới toàn bộ ${agents.length} Agent.`);
  };

  const handleUpdateAgent = async (patch: Partial<CustomAgentProfile>) => {
    if (!activeAgent) return;
    await db.custom_agents.put({
      ...activeAgent,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const handleCreateLiveInstructionsPage = async () => {
    if (!activeAgent) return;
    const title = `Hướng dẫn sống · ${activeAgent.name}`;
    const created = await onCreateWorkspacePage(
      title,
      activeAgent.instructionsMarkdown,
      activeAgent.dataScopeProjectIds[0] ?? activeProjectId ?? null,
    );
    if (created) {
      await handleUpdateAgent({ instructionsPageId: created.id });
      onNotify(`Đã tạo Trang Hướng dẫn sống "${title}" trong Workspace.`);
    }
  };

  const handleRunProactiveCheckin = async () => {
    if (!activeAgent) return;
    const now = Date.now();
    const scopedProjects =
      activeAgent.dataScopeProjectIds.length > 0
        ? projects.filter((p) => activeAgent.dataScopeProjectIds.includes(p.id))
        : projects;
    const openTasks = quickTasks.filter((t) => t.status !== 'done');
    const prevRuns = activeAgent.recentRoutineRuns.slice(0, 3);
    const deltaNote =
      prevRuns.length > 0
        ? `So với lần chạy trước (${new Date(prevRuns[0].startedAt).toLocaleDateString('vi-VN')}): còn ${openTasks.length} việc mở across ${scopedProjects.length} dự án.`
        : `Lần quét đầu tiên: phát hiện ${openTasks.length} việc mở across ${scopedProjects.length} dự án.`;

    const reportMarkdown = [
      `# Báo cáo Chủ động (7 AM Check-in) — ${activeAgent.name}`,
      `- Thời điểm: ${formatViDateTime(now)}`,
      `- Dự án rà soát: ${scopedProjects.map((p) => p.name).join(', ') || 'Toàn bộ Workspace'}`,
      `- So sánh chuỗi 3 phiên gần nhất (Routine Continuity): ${deltaNote}`,
      '',
      '## Việc ưu tiên cần xử lý hôm nay',
      ...(openTasks.length > 0
        ? openTasks.slice(0, 5).map((t) => `- [${PRIORITY_META[t.priority].label}] ${t.title} (Hạn: ${t.dueDate})`)
        : ['- Không còn đầu việc tồn đọng.']),
      '',
      '## Lịch sử 3 phiên trước để đối chiếu',
      ...(prevRuns.length > 0
        ? prevRuns.map((r, i) => `${i + 1}. ${formatViDateTime(r.startedAt)}: ${r.summary}`)
        : ['- Chưa có phiên trước.']),
    ].join('\n');

    const createdPage = await onCreateWorkspacePage(
      `Check-in 7AM · ${activeAgent.name} (${new Date(now).toLocaleDateString('vi-VN')})`,
      reportMarkdown,
      activeAgent.dataScopeProjectIds[0] ?? activeProjectId ?? null,
    );

    const newRun = {
      id: createId('routine'),
      startedAt: now,
      summary: `Quét ${scopedProjects.length} dự án · ${openTasks.length} việc mở · đã xuất trang báo cáo tự động.`,
      generatedPageId: createdPage ? createdPage.id : null,
      deltaFromPrevious: deltaNote,
    };

    await handleUpdateAgent({
      recentRoutineRuns: [newRun, ...activeAgent.recentRoutineRuns].slice(0, 10),
      tasksCompleted: activeAgent.tasksCompleted + 1,
      hoursSavedEstimate: Number((activeAgent.hoursSavedEstimate + 0.5).toFixed(1)),
    });
    await logAudit({
      action: 'v5_proactive_7am_routine',
      target: activeAgent.handle,
      decision: 'executed',
      detail: newRun.summary,
    });
    onNotify('Đã chạy Proactive 7 AM Check-in & lưu trang báo cáo mới trong Dự án.');
  };

  const handleMultiPageBatchDigest = async () => {
    if (!activeAgent) return;
    const targetProjectId = activeAgent.dataScopeProjectIds[0] ?? activeProjectId ?? null;
    const targetPages = targetProjectId
      ? pages.filter((p) => p.projectId === targetProjectId)
      : pages;
    const projectName = projects.find((p) => p.id === targetProjectId)?.name ?? 'Toàn bộ Workspace';

    const content = [
      `# Tổng hợp Đa trang (Multi-Page Batch) — ${projectName}`,
      `Tạo bởi **${activeAgent.name}** (${activeAgent.handle}) · ${formatViDateTime(Date.now())}`,
      '',
      `Đã rà soát **${targetPages.length} trang** trong phạm vi Data Scope:`,
      '',
      ...targetPages.map(
        (p, idx) =>
          `### ${idx + 1}. ${p.title}\n- Cập nhật: ${formatViDateTime(p.updatedAt)}${p.readOnlyLocked ? ' · [Chỉ đọc — Đã bảo vệ]' : ''}\n- Trích yếu: ${p.content.replace(/\s+/g, ' ').slice(0, 180)}…`,
      ),
    ].join('\n');

    await onCreateWorkspacePage(
      `Tổng hợp Dự án · ${projectName}`,
      content,
      targetProjectId,
    );
    await handleUpdateAgent({
      tasksCompleted: activeAgent.tasksCompleted + 1,
      hoursSavedEstimate: Number((activeAgent.hoursSavedEstimate + 0.8).toFixed(1)),
    });
    onNotify(`Đã tổng hợp hàng loạt ${targetPages.length} trang thành 1 trang báo cáo mới.`);
  };

  const handleExportTemplate = () => {
    if (!activeAgent) return;
    const json = exportBotTemplateJson(activeAgent);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeAgent.handle.replace('@', '')}.ronsho-bot.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Đã xuất Bot Template "${activeAgent.name}" (đã tự xóa secrets).`);
  };

  const handleImportTemplateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBotTemplateJson(text);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    await db.custom_agents.put(res.agent);
    setSelectedAgentId(res.agent.id);
    onNotify(`Đã nhập Bot Template "${res.agent.name}" (${res.agent.handle}).`);
    e.target.value = '';
  };

  // Knowledge Queue approval handlers
  const handleResolveKnowledge = async (
    item: KnowledgeQueueItem,
    decision: 'approved' | 'rejected',
  ) => {
    const targetAgent = agents.find((a) => a.id === item.agentId) ?? activeAgent;
    if (!targetAgent) return;
    const edited = editingKnowledgeId === item.id ? editingKnowledgeText : undefined;
    const { updatedItem, updatedAgent } = resolveKnowledgeCandidate(
      item,
      targetAgent,
      decision,
      edited,
    );
    await db.knowledge_queue.put(updatedItem);
    if (decision === 'approved') {
      await db.custom_agents.put(updatedAgent);
    }
    setEditingKnowledgeId(null);
    setEditingKnowledgeText('');
    onNotify(
      decision === 'approved'
        ? `Đã duyệt tri thức mới vào bộ nhớ của ${targetAgent.name}.`
        : 'Đã từ chối mục tri thức đề xuất.',
    );
  };

  const handleAddFactEvidence = async () => {
    if (!activeAgent || !newFactClaim.trim()) return;
    const nextFact = {
      id: createId('fact'),
      claim: newFactClaim.trim(),
      source: newFactSource.trim() || 'Nhập thủ công',
      verified: true,
      createdAt: Date.now(),
    };
    await handleUpdateAgent({
      factLedger: [nextFact, ...activeAgent.factLedger],
    });
    setNewFactClaim('');
    setNewFactSource('');
    onNotify('Đã lưu dữ kiện vào Fact & Evidence Ledger.');
  };

  // Series Studio handlers
  const handleCreateCampaign = async () => {
    if (!newSeriesTitle.trim()) {
      onNotify('Nhập tên chuỗi Series / Campaign.');
      return;
    }
    const now = Date.now();
    const camp: SeriesCampaign = {
      id: createId('series'),
      title: newSeriesTitle.trim(),
      projectId: activeProjectId ?? null,
      agentId: activeAgent?.id ?? agents[0]?.id ?? '',
      masterArc: newSeriesArc.trim() || 'Mạch nội dung dài hạn nhất quán từ Tập 1 đến Tập N.',
      visualStyleLock:
        activeAgent?.identityCard.visualStyleLock ?? 'Tối giản, sạch, đồng nhất nhận diện dự án',
      episodes: [
        {
          id: createId('ep'),
          number: 1,
          title: 'Tập 1: Mở đầu & đặt vấn đề cốt lõi',
          status: 'idea',
          brief: 'Giới thiệu vấn đề thực tế và lời hứa giá trị của toàn bộ chuỗi.',
          draftContent: '',
          keyFacts: [],
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await db.series_campaigns.put(camp);
    setSelectedCampaignId(camp.id);
    setSelectedEpisodeId(camp.episodes[0].id);
    setCreatingSeries(false);
    setNewSeriesTitle('');
    setNewSeriesArc('');
    onNotify(`Đã khởi tạo Series "${camp.title}".`);
  };

  const handleAutoBriefNextEpisode = async () => {
    if (!activeCampaign) return;
    const boundAgent = agents.find((a) => a.id === activeCampaign.agentId) ?? activeAgent;
    const nextEp = buildNextEpisodeAutoBrief(activeCampaign, boundAgent);
    const updated: SeriesCampaign = {
      ...activeCampaign,
      episodes: [...activeCampaign.episodes, nextEp],
      updatedAt: Date.now(),
    };
    await db.series_campaigns.put(updated);
    setSelectedEpisodeId(nextEp.id);
    setContinuityReport(null);
    setRepurposeList([]);
    onNotify(`Đã tự sinh Auto-Brief cho ${nextEp.title}.`);
  };

  const handleUpdateEpisode = async (patch: Partial<SeriesCampaign['episodes'][number]>) => {
    if (!activeCampaign || !activeEpisode) return;
    const updated: SeriesCampaign = {
      ...activeCampaign,
      episodes: activeCampaign.episodes.map((ep) =>
        ep.id === activeEpisode.id ? { ...ep, ...patch, updatedAt: Date.now() } : ep,
      ),
      updatedAt: Date.now(),
    };
    await db.series_campaigns.put(updated);
  };

  const handleRunContinuityCheck = () => {
    if (!activeCampaign || !activeEpisode) return;
    const boundAgent = agents.find((a) => a.id === activeCampaign.agentId) ?? activeAgent;
    const result = checkSeriesContinuity(activeCampaign, activeEpisode.id, boundAgent);
    setContinuityReport(result);
    onNotify(
      result.passed
        ? `Continuity Check đạt ${result.score}/100 — nhất quán với ${result.checkedAgainstEpisodes} tập trước.`
        : `Continuity Check phát hiện ${result.findings.length} cảnh báo/mâu thuẫn cần sửa.`,
    );
  };

  const handleRunRepurposer = () => {
    if (!activeCampaign || !activeEpisode) return;
    const items = buildRepurposeOutputs(activeEpisode, activeCampaign.title);
    setRepurposeList(items);
    onNotify('Đã chuyển đổi bài gốc sang 3 định dạng phân phối.');
  };

  // Quick-Drop Task Inbox handlers
  const handleExtractQuickTasks = async () => {
    if (!quickDropNotes.trim()) {
      onNotify('Dán biên bản họp hoặc đoạn ghi chú để trích xuất việc cần làm.');
      return;
    }
    const extracted = extractQuickTasksFromText(
      quickDropNotes,
      activeProjectId ?? null,
      'Quick-Drop trích xuất tự động',
    );
    if (extracted.length === 0) {
      onNotify('Chưa thấy dòng dạng gạch đầu dòng (- / 1. / TODO:) để trích xuất.');
      return;
    }
    await db.quick_tasks.bulkPut(extracted);
    setQuickDropNotes('');
    onNotify(`Đã trích xuất & đẩy ${extracted.length} việc vào Quick-Drop Task Inbox.`);
  };

  const handleAddManualQuickTask = async () => {
    if (!newTaskTitle.trim()) return;
    const now = Date.now();
    const item: QuickDropTask = {
      id: createId('qtask'),
      title: newTaskTitle.trim(),
      priority: newTaskPriority,
      dueDate: newTaskDue.trim() || 'Tuần này',
      projectId: activeProjectId ?? null,
      sourceLabel: 'Tạo thủ công',
      status: 'todo',
      createdAt: now,
      updatedAt: now,
    };
    await db.quick_tasks.put(item);
    setNewTaskTitle('');
    onNotify('Đã thêm việc vào Hộp việc nhanh.');
  };

  const totalHoursSaved = useMemo(
    () => Number(agents.reduce((s, a) => s + a.hoursSavedEstimate, 0).toFixed(1)),
    [agents],
  );
  const totalTasksCompleted = useMemo(
    () => agents.reduce((s, a) => s + a.tasksCompleted, 0),
    [agents],
  );
  const avgSuccessRate = useMemo(() => {
    if (agents.length === 0) return 100;
    return Math.round(agents.reduce((s, a) => s + a.successRatePct, 0) / agents.length);
  }, [agents]);

  return (
    <div
      data-testid="custom-agents-series-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Clean Single-Row Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-5 py-3">
        <div className="min-w-0">
          <h1 className="truncate text-[16px] font-semibold tracking-tight">
            AgentOS · Nhân dạng 3 tầng &amp; Series Studio
          </h1>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            {agents.length} Agent · {pendingKnowledge.length} tri thức chờ duyệt · {campaigns.length} Series · {quickTasks.filter((t) => t.status !== 'done').length} việc mở
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importFileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportTemplateFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importFileRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Nhập Template .json</span>
          </button>
          <button
            type="button"
            data-testid="open-conversational-hire-btn"
            onClick={() => {
              setHiringOpen(true);
              setHiringMode('conversational');
            }}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-[var(--accent-primary)] px-3 text-[12px] font-medium text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo Bot / Agent mới</span>
          </button>
        </div>
      </div>

      {/* 4 Structured Studio Tabs */}
      <div
        role="tablist"
        aria-label="Phân hệ AgentOS và Series Studio"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)] px-5 py-2"
      >
        {(
          [
            { id: 'agents', label: `AgentOS & Tuyển Bot (${agents.length})`, icon: <Bot className="h-3.5 w-3.5" /> },
            {
              id: 'identity',
              label: `Nhân dạng & Tri thức (${pendingKnowledge.length} chờ duyệt)`,
              icon: <Brain className="h-3.5 w-3.5" />,
            },
            { id: 'series', label: `Series Studio (${campaigns.length})`, icon: <Layers className="h-3.5 w-3.5" /> },
            {
              id: 'inbox_analytics',
              label: `Hộp việc nhanh & Analytics (${quickTasks.filter((t) => t.status !== 'done').length})`,
              icon: <BarChart3 className="h-3.5 w-3.5" />,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            data-testid={`agents-studio-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              activeTab === tab.id
                ? 'border border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'border border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Conversational Bot Hiring Modal */}
      {hiringOpen && (
        <div
          data-testid="conversational-hire-drawer"
          className="border-b border-[var(--border-strong)] bg-[var(--bg-elevated)] px-5 py-4"
        >
          <div className="mx-auto max-w-3xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold">
                  Tuyển nhân sự AI bằng hội thoại (One-Bot-One-Job)
                </h2>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Mô tả 1 công việc cụ thể bằng tiếng Việt — hệ thống tự đặt tên, tạo @handle, Avatar và lịch trình phù hợp.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHiringMode('conversational')}
                  className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium ${
                    hiringMode === 'conversational'
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Hội thoại nhanh
                </button>
                <button
                  type="button"
                  onClick={() => setHiringMode('advanced')}
                  className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium ${
                    hiringMode === 'advanced'
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Cấu hình chi tiết
                </button>
                <button
                  type="button"
                  aria-label="Đóng khung tuyển Bot"
                  onClick={() => setHiringOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <textarea
              data-testid="conversational-hire-input"
              rows={2}
              value={hiringBrief}
              onChange={(e) => setHiringBrief(e.target.value)}
              placeholder="VD: Mỗi sáng 7 giờ quét biên bản họp trong dự án Vận hành Tháng 12, rút danh sách việc gấp và nhắc hạn chót..."
              className="w-full rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] focus:border-[var(--accent-primary)] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="conversational-hire-preview-btn"
                onClick={handlePreviewHire}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Tóm tắt &amp; Dựng hồ sơ</span>
              </button>
              <button
                type="button"
                data-testid="conversational-hire-confirm-btn"
                onClick={() => void handleConfirmHire()}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent-primary)] px-3.5 text-[12px] font-medium text-white hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Tuyển &amp; Kích hoạt Online</span>
              </button>
            </div>

            {draftedAgent && (
              <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="text-[16px]">{draftedAgent.avatarEmoji}</span>
                    <span>{draftedAgent.name}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {draftedAgent.handle}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-400">· Online</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Chế độ mặc định: {AGENT_OS_MODES.find((m) => m.id === draftedAgent.defaultMode)?.label}
                  </span>
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{draftedAgent.oneJobStatement}</p>

                {hiringMode === 'advanced' && (
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={draftedAgent.name}
                      onChange={(e) => setDraftedAgent({ ...draftedAgent, name: e.target.value })}
                      placeholder="Tên Bot"
                      className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px]"
                    />
                    <input
                      type="text"
                      value={draftedAgent.handle}
                      onChange={(e) => setDraftedAgent({ ...draftedAgent, handle: e.target.value })}
                      placeholder="@handle"
                      className="rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-[12px]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Body */}
      <div className="flex min-h-0 flex-1 overflow-y-auto p-5">
        {/* TAB 1: AGENTOS BUILDER */}
        {activeTab === 'agents' && (
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
            {/* Left Roster */}
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Đội ngũ Custom Agent ({agents.length})
              </div>
              {agents.map((ag) => {
                const active = activeAgent?.id === ag.id;
                return (
                  <button
                    key={ag.id}
                    type="button"
                    data-testid={`custom-agent-item-${ag.id}`}
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`w-full rounded-[10px] border p-3 text-left transition-colors ${
                      active
                        ? 'border-[var(--border-strong)] bg-[var(--bg-active)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold">
                        {ag.avatarEmoji} {ag.name}
                      </span>
                      <span className="shrink-0 text-[11px] text-emerald-400">
                        {ag.online ? 'Online' : 'Nghỉ'}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {ag.handle} · {ag.triggerKind}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--text-secondary)]">
                      {ag.roleSummary}
                    </p>
                  </button>
                );
              })}

              {/* Synced Global Style Guide */}
              <div className="mt-4 space-y-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-3">
                <div className="text-[12px] font-semibold">
                  Synced Tone-of-Voice &amp; Style Guide
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Sửa 1 lần ở đây để đồng bộ giọng văn cho toàn bộ Bot/Agent.
                </p>
                <textarea
                  rows={4}
                  value={styleGuideDraft}
                  onChange={(e) => setStyleGuideDraft(e.target.value)}
                  className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-[11.5px] leading-relaxed"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveGlobalStyleGuide()}
                  className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                >
                  Đồng bộ tới mọi Agent
                </button>
              </div>
            </div>

            {/* Right AgentOS Configurator */}
            {activeAgent ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[18px]">{activeAgent.avatarEmoji}</span>
                      <h2 className="text-[16px] font-semibold">{activeAgent.name}</h2>
                      <span className="font-mono text-[12px] text-[var(--text-muted)]">
                        {activeAgent.handle}
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                      {activeAgent.oneJobStatement}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="agent-run-7am-btn"
                      onClick={() => void handleRunProactiveCheckin()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-active)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Chạy 7 AM Check-in</span>
                    </button>
                    <button
                      type="button"
                      data-testid="agent-batch-pages-btn"
                      onClick={() => void handleMultiPageBatchDigest()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      <span>Tổng hợp Đa trang</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTemplate}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Xuất .json</span>
                    </button>
                  </div>
                </div>

                {/* Multi-Mode Auto-Picker + Triggers + GP-07 Verifier */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold">Multi-Mode Auto-Picker (AgentOS)</span>
                      <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={activeAgent.autoPickMode}
                          onChange={(e) => void handleUpdateAgent({ autoPickMode: e.target.checked })}
                        />
                        Tự nhận diện ý định
                      </label>
                    </div>
                    <select
                      value={activeAgent.defaultMode}
                      onChange={(e) =>
                        void handleUpdateAgent({ defaultMode: e.target.value as AgentOsModeId })
                      }
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                    >
                      {AGENT_OS_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} — {m.shortHint}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={modeProbeText}
                      onChange={(e) => setModeProbeText(e.target.value)}
                      placeholder="Thử gõ câu hỏi để kiểm tra Auto-Picker chọn chế độ nào..."
                      className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                    />
                    {modePreview && (
                      <div className="text-[11.5px] text-[var(--text-secondary)]">
                        Tự chọn: <strong className="text-[var(--text-primary)]">{modePreview.label}</strong>
                        {modePreview.matchedKeyword ? ` (khớp "${modePreview.matchedKeyword}")` : ' (mặc định)'}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-4">
                    <div className="text-[12.5px] font-semibold">Triggers, Data Scope &amp; GP-07 Verifier</div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={activeAgent.triggerKind}
                        onChange={(e) =>
                          void handleUpdateAgent({ triggerKind: e.target.value as AgentTriggerKind })
                        }
                        className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="manual">Thủ công (Manual)</option>
                        <option value="schedule">Lịch định kỳ (Cron)</option>
                        <option value="page_created">Khi có trang mới</option>
                        <option value="webhook">Webhook</option>
                      </select>
                      <input
                        type="text"
                        value={activeAgent.scheduleCron ?? ''}
                        onChange={(e) => void handleUpdateAgent({ scheduleCron: e.target.value })}
                        placeholder="0 7 * * *"
                        className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 text-[12px]">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={activeAgent.reviewForMeGp07}
                          onChange={(e) =>
                            void handleUpdateAgent({ reviewForMeGp07: e.target.checked })
                          }
                        />
                        <span>Review-for-Me (GP-07 Verifier)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={activeAgent.proactive7amCheckin}
                          onChange={(e) =>
                            void handleUpdateAgent({ proactive7amCheckin: e.target.checked })
                          }
                        />
                        <span>7 AM Proactive Check-in</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Live Instructions Page (Notion 3.0 Standard) */}
                <div className="space-y-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold">
                        Trang Hướng dẫn sống (Instructions Page)
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)]">
                        Chỉnh sửa trực tiếp Markdown — hành vi của Agent cập nhật tức thì mà không cần viết code.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeAgent.instructionsPageId && onOpenPage ? (
                        <button
                          type="button"
                          onClick={() => onOpenPage(activeAgent.instructionsPageId!)}
                          className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] hover:bg-[var(--bg-hover)]"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>Mở trang trong Workspace</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleCreateLiveInstructionsPage()}
                          className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] hover:bg-[var(--bg-hover)]"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          <span>Gắn thành Trang Tài liệu</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            buildIdentitySystemPrompt(activeAgent, '', styleGuideDraft),
                          );
                          onNotify('Đã sao chép System Prompt tổng hợp (Identity + 3-Tier Memory).');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] hover:bg-[var(--bg-hover)]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Chép System Prompt</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={6}
                    value={activeAgent.instructionsMarkdown}
                    onChange={(e) => void handleUpdateAgent({ instructionsMarkdown: e.target.value })}
                    className="w-full rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-[12px] leading-relaxed"
                  />
                </div>

                {/* Routine Continuity Log (Last 3 runs) */}
                {activeAgent.recentRoutineRuns.length > 0 && (
                  <div className="space-y-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-4">
                    <div className="text-[12.5px] font-semibold">
                      Routine Continuity (Đối chiếu 3 lần chạy gần nhất)
                    </div>
                    <div className="space-y-2">
                      {activeAgent.recentRoutineRuns.slice(0, 3).map((run) => (
                        <div
                          key={run.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2 text-[12px] first:border-t-0 first:pt-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-medium">{run.summary}</div>
                            {run.deltaFromPrevious && (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {run.deltaFromPrevious}
                              </div>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                            {formatViDateTime(run.startedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 2: PERSISTENT IDENTITY / SOUL CARD + 3-TIER MEMORY + KNOWLEDGE APPROVAL QUEUE */}
        {activeTab === 'identity' && activeAgent && (
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Soul Card */}
            <div className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4">
              <div>
                <h2 className="text-[14.5px] font-semibold">
                  Identity / Soul Card — {activeAgent.name}
                </h2>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Tầng 1 (Core Identity): Giữ nguyên sứ mệnh, Voice DNA, khóa phong cách hình ảnh và ranh giới cấm qua hàng trăm phiên.
                </p>
              </div>
              <div className="space-y-2.5 text-[12px]">
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-secondary)]">Sứ mệnh dài hạn</span>
                  <input
                    type="text"
                    value={activeAgent.identityCard.mission}
                    onChange={(e) =>
                      void handleUpdateAgent({
                        identityCard: { ...activeAgent.identityCard, mission: e.target.value },
                      })
                    }
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-secondary)]">Giọng văn (Voice DNA)</span>
                  <input
                    type="text"
                    value={activeAgent.identityCard.voiceDna}
                    onChange={(e) =>
                      void handleUpdateAgent({
                        identityCard: { ...activeAgent.identityCard, voiceDna: e.target.value },
                      })
                    }
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Character / Visual Style Lock (Khóa phong cách hình ảnh xuyên suốt Tập 1..N)
                  </span>
                  <input
                    type="text"
                    value={activeAgent.identityCard.visualStyleLock}
                    onChange={(e) =>
                      void handleUpdateAgent({
                        identityCard: { ...activeAgent.identityCard, visualStyleLock: e.target.value },
                      })
                    }
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--text-secondary)]">Độc giả mục tiêu</span>
                  <input
                    type="text"
                    value={activeAgent.identityCard.targetAudience}
                    onChange={(e) =>
                      void handleUpdateAgent({
                        identityCard: { ...activeAgent.identityCard, targetAudience: e.target.value },
                      })
                    }
                    className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5"
                  />
                </label>
                <div>
                  <span className="font-medium text-[var(--text-secondary)]">
                    Ranh giới cấm (Hard Guardrails)
                  </span>
                  <ul className="mt-1.5 space-y-1 text-[12px] text-[var(--text-secondary)]">
                    {activeAgent.identityCard.hardGuardrails.map((g, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span>{g}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Right: Bot Knowledge Approval Queue + Tier 2 & 3 Memory */}
            <div className="space-y-4">
              <div
                data-testid="knowledge-approval-queue"
                className="space-y-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-[13.5px] font-semibold">
                    Hàng đợi duyệt tri thức (Knowledge Approval Queue)
                  </h3>
                  <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {pendingKnowledge.length} chờ duyệt
                  </span>
                </div>
                {pendingKnowledge.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Không có quy tắc chờ duyệt. Dùng lệnh <code className="font-mono">/learn &lt;quy tắc&gt;</code> trong Chat để đẩy bài học mới vào đây.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pendingKnowledge.map((item) => (
                      <div
                        key={item.id}
                        data-testid={`knowledge-item-${item.id}`}
                        className="space-y-2 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[12px]"
                      >
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {item.agentName} · Nguồn: {item.source} · Tầng: {item.tier}
                        </div>
                        {editingKnowledgeId === item.id ? (
                          <textarea
                            rows={2}
                            value={editingKnowledgeText}
                            onChange={(e) => setEditingKnowledgeText(e.target.value)}
                            className="w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[12px]"
                          />
                        ) : (
                          <div className="text-[var(--text-primary)]">{item.ruleText}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`knowledge-approve-${item.id}`}
                            onClick={() => void handleResolveKnowledge(item, 'approved')}
                            className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--accent-primary)] px-2.5 text-[11.5px] font-medium text-white"
                          >
                            <Check className="h-3 w-3" />
                            <span>Duyệt lưu</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKnowledgeId(item.id);
                              setEditingKnowledgeText(item.ruleText);
                            }}
                            className="inline-flex h-7 items-center rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            data-testid={`knowledge-reject-${item.id}`}
                            onClick={() => void handleResolveKnowledge(item, 'rejected')}
                            className="inline-flex h-7 items-center rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] text-red-400 hover:bg-red-500/10"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tier 2 & Tier 3 Memory */}
              <div className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4">
                <h3 className="text-[13px] font-semibold">
                  Tầng 2 &amp; 3 · Episodic Log ({activeAgent.episodicLog.length}) &amp; Fact Ledger ({activeAgent.factLedger.length})
                </h3>
                <div className="space-y-1.5 text-[12px]">
                  {activeAgent.factLedger.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5 last:border-b-0"
                    >
                      <div>
                        <div>{f.claim}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Nguồn: {f.source}</div>
                      </div>
                      <span className="shrink-0 text-[11px] text-emerald-400">Verified</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px_auto]">
                  <input
                    type="text"
                    value={newFactClaim}
                    onChange={(e) => setNewFactClaim(e.target.value)}
                    placeholder="Thêm dữ kiện đã kiểm chứng..."
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                  />
                  <input
                    type="text"
                    value={newFactSource}
                    onChange={(e) => setNewFactSource(e.target.value)}
                    placeholder="Nguồn dẫn chứng"
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddFactEvidence()}
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                  >
                    + Lưu Fact
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SERIES / CAMPAIGN STUDIO */}
        {activeTab === 'series' && (
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold">Chuỗi Series / Campaign</span>
                <button
                  type="button"
                  onClick={() => setCreatingSeries((v) => !v)}
                  className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2 text-[11.5px] hover:bg-[var(--bg-hover)]"
                >
                  <Plus className="h-3 w-3" />
                  <span>Series mới</span>
                </button>
              </div>
              {creatingSeries && (
                <div className="space-y-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                  <input
                    type="text"
                    value={newSeriesTitle}
                    onChange={(e) => setNewSeriesTitle(e.target.value)}
                    placeholder="Tên Series / Chiến dịch..."
                    className="w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                  />
                  <textarea
                    rows={2}
                    value={newSeriesArc}
                    onChange={(e) => setNewSeriesArc(e.target.value)}
                    placeholder="Dàn ý tổng (Master Arc)..."
                    className="w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateCampaign()}
                    className="w-full rounded-[7px] bg-[var(--accent-primary)] py-1.5 text-[12px] font-medium text-white"
                  >
                    Khởi tạo Series
                  </button>
                </div>
              )}

              {campaigns.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-[10px] border p-3 ${
                    activeCampaign?.id === c.id
                      ? 'border-[var(--border-strong)] bg-[var(--bg-active)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCampaignId(c.id);
                      setSelectedEpisodeId(c.episodes[0]?.id ?? null);
                      setContinuityReport(null);
                      setRepurposeList([]);
                    }}
                    className="w-full text-left"
                  >
                    <div className="text-[13px] font-semibold">{c.title}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {c.episodes.length} tập · Master Arc
                    </div>
                  </button>
                  {activeCampaign?.id === c.id && (
                    <div className="mt-2.5 space-y-1 border-t border-[var(--border-hairline)] pt-2">
                      {c.episodes.map((ep) => (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => {
                            setSelectedEpisodeId(ep.id);
                            setContinuityReport(null);
                            setRepurposeList([]);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-1.5 text-left text-[12px] ${
                            activeEpisode?.id === ep.id
                              ? 'bg-[var(--bg-canvas)] font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="truncate">{ep.title}</span>
                          <span className={`shrink-0 text-[10.5px] ${EPISODE_STATUS_META[ep.status].tone}`}>
                            {EPISODE_STATUS_META[ep.status].label}
                          </span>
                        </button>
                      ))}
                      <button
                        type="button"
                        data-testid="series-auto-brief-btn"
                        onClick={() => void handleAutoBriefNextEpisode()}
                        className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)]"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Auto-Brief tập tiếp theo</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {activeCampaign && activeEpisode ? (
              <div className="space-y-4">
                <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Master Arc: {activeCampaign.masterArc}
                      </div>
                      <input
                        type="text"
                        value={activeEpisode.title}
                        onChange={(e) => void handleUpdateEpisode({ title: e.target.value })}
                        className="mt-1 w-full bg-transparent text-[16px] font-semibold focus:outline-none"
                      />
                      <div className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                        Visual Style Lock: {activeCampaign.visualStyleLock}
                      </div>
                    </div>
                    <select
                      value={activeEpisode.status}
                      onChange={(e) =>
                        void handleUpdateEpisode({ status: e.target.value as EpisodeStatus })
                      }
                      className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px]"
                    >
                      <option value="idea">Ý tưởng</option>
                      <option value="writing">Đang viết</option>
                      <option value="gp07_review">Phản biện GP-07</option>
                      <option value="published">Đã xuất bản</option>
                    </select>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    <label className="block space-y-1 text-[12px]">
                      <span className="font-medium text-[var(--text-secondary)]">Đề cương Tập {activeEpisode.number}</span>
                      <textarea
                        rows={2}
                        value={activeEpisode.brief}
                        onChange={(e) => void handleUpdateEpisode({ brief: e.target.value })}
                        className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[12px]"
                      />
                    </label>
                    <label className="block space-y-1 text-[12px]">
                      <span className="font-medium text-[var(--text-secondary)]">Nội dung bản nháp</span>
                      <textarea
                        rows={7}
                        value={activeEpisode.draftContent}
                        onChange={(e) => void handleUpdateEpisode({ draftContent: e.target.value })}
                        placeholder="Viết nội dung tập tại đây rồi bấm Continuity Check để kiểm tra nhất quán với Tập 1..N-1..."
                        className="w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[13px] leading-relaxed"
                      />
                    </label>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="series-continuity-check-btn"
                      onClick={handleRunContinuityCheck}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent-primary)] px-3.5 text-[12px] font-medium text-white hover:opacity-90"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      <span>Kiểm tra nhất quán (Continuity Check)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="series-repurpose-btn"
                      onClick={handleRunRepurposer}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Content Repurposer (3 định dạng)</span>
                    </button>
                  </div>
                </div>

                {continuityReport && (
                  <div
                    data-testid="continuity-check-result"
                    className={`rounded-[12px] border p-4 text-[12.5px] ${
                      continuityReport.passed
                        ? 'border-emerald-500/35 bg-emerald-500/10'
                        : 'border-amber-500/40 bg-amber-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {continuityReport.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-400" />
                        )}
                        <span>
                          Kết quả Continuity Check: {continuityReport.score}/100 (đối chiếu {continuityReport.checkedAgainstEpisodes} tập trước)
                        </span>
                      </span>
                    </div>
                    {continuityReport.findings.length === 0 ? (
                      <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">
                        Không phát hiện mâu thuẫn dữ kiện, lệch Voice DNA hay vi phạm Hard Guardrails.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1 text-[12px]">
                        {continuityReport.findings.map((f, idx) => (
                          <li key={idx}>
                            • [{f.severity === 'conflict' ? 'Mâu thuẫn' : 'Cảnh báo'}] {f.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {repurposeList.length > 0 && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {repurposeList.map((item) => (
                      <div
                        key={item.format}
                        className="flex flex-col justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-3 text-[12px]"
                      >
                        <div>
                          <div className="font-semibold">{item.format}</div>
                          <p className="mt-1.5 whitespace-pre-wrap text-[11.5px] text-[var(--text-secondary)]">
                            {item.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(item.content);
                            onNotify(`Đã sao chép bản ${item.format}.`);
                          }}
                          className="mt-3 inline-flex h-7 items-center justify-center gap-1 rounded-[7px] border border-[var(--border-hairline)] text-[11.5px] hover:bg-[var(--bg-hover)]"
                        >
                          <Copy className="h-3 w-3" />
                          <span>Sao chép</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 4: QUICK-DROP TASK INBOX & TEAM BOT ANALYTICS */}
        {activeTab === 'inbox_analytics' && (
          <div className="mx-auto w-full max-w-6xl space-y-5">
            {/* Team Bot Analytics Summary Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
                <div className="text-[11.5px] text-[var(--text-muted)]">Số giờ tiết kiệm ước tính</div>
                <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums">
                  {totalHoursSaved} giờ
                </div>
              </div>
              <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
                <div className="text-[11.5px] text-[var(--text-muted)]">Nhiệm vụ Agent đã xử lý</div>
                <div className="mt-1 font-mono text-[24px] font-semibold tabular-nums">
                  {totalTasksCompleted} tác vụ
                </div>
              </div>
              <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
                <div className="text-[11.5px] text-[var(--text-muted)]">Tỷ lệ hoàn thành trung bình</div>
                <div className="mt-1 font-mono text-[24px] font-semibold text-emerald-400 tabular-nums">
                  {avgSuccessRate}%
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              {/* Quick-Drop Task Inbox */}
              <div
                data-testid="quick-drop-task-inbox"
                className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListTodo className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h2 className="text-[14px] font-semibold">Hộp việc nhanh (Quick-Drop Task Inbox)</h2>
                  </div>
                  <select
                    value={taskProjectFilter}
                    onChange={(e) => setTaskProjectFilter(e.target.value)}
                    className="h-7 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11.5px]"
                  >
                    <option value="all">Tất cả Dự án</option>
                    <option value="none">Độc lập</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Auto-extract from meeting notes */}
                <div className="space-y-2 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <textarea
                    data-testid="quick-drop-extract-input"
                    rows={2}
                    value={quickDropNotes}
                    onChange={(e) => setQuickDropNotes(e.target.value)}
                    placeholder="Dán biên bản họp / danh sách gạch đầu dòng (VD: - [Cao] Chốt kế hoạch Q1 hạn: 15/12)..."
                    className="w-full bg-transparent text-[12px] focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="quick-drop-extract-btn"
                      onClick={() => void handleExtractQuickTasks()}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--accent-primary)] px-3 text-[11.5px] font-medium text-white"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Trích xuất việc tự động</span>
                    </button>
                  </div>
                </div>

                {/* Quick manual add */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_100px_auto]">
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAddManualQuickTask();
                    }}
                    placeholder="Thêm nhanh 1 việc cần làm..."
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
                  />
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as QuickTaskPriority)}
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[12px]"
                  >
                    <option value="high">Ưu tiên Cao</option>
                    <option value="medium">Trung bình</option>
                    <option value="low">Thấp</option>
                  </select>
                  <input
                    type="text"
                    value={newTaskDue}
                    onChange={(e) => setNewTaskDue(e.target.value)}
                    placeholder="Hạn chót"
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddManualQuickTask()}
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                  >
                    Thêm
                  </button>
                </div>

                {/* Task Rows */}
                <div className="divide-y divide-[var(--border-hairline)]">
                  {filteredQuickTasks.map((t) => {
                    const projName = projects.find((p) => p.id === t.projectId)?.name ?? 'Độc lập';
                    return (
                      <div key={t.id} className="flex items-start justify-between gap-2 py-2.5 text-[12.5px]">
                        <button
                          type="button"
                          onClick={() =>
                            void db.quick_tasks.update(t.id, {
                              status: t.status === 'done' ? 'todo' : 'done',
                              updatedAt: Date.now(),
                            })
                          }
                          className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[var(--border-strong)]"
                          aria-label={`Đánh dấu hoàn thành ${t.title}`}
                        >
                          {t.status === 'done' && <Check className="h-3 w-3 text-emerald-400" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className={t.status === 'done' ? 'line-through opacity-55' : 'font-medium'}>
                            {t.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                            <span className={PRIORITY_META[t.priority].tone}>
                              Ưu tiên {PRIORITY_META[t.priority].label}
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="h-3 w-3" /> {t.dueDate}
                            </span>
                            <span>·</span>
                            <span>{projName}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Xóa việc ${t.title}`}
                          onClick={() => void db.quick_tasks.delete(t.id)}
                          className="text-[var(--text-muted)] hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Per-Bot Activity Log & Analytics Breakdown */}
              <div className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/35 p-4">
                <h2 className="text-[14px] font-semibold">
                  Hiệu suất từng Bot &amp; Activity Log chi tiết
                </h2>
                <div className="space-y-2">
                  {agents.map((ag) => (
                    <div
                      key={ag.id}
                      className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {ag.avatarEmoji} {ag.name}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {ag.messagesHandled} tin nhắn · {ag.tasksCompleted} việc · {ag.successRatePct}% thành công
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[12px] font-semibold text-emerald-400 tabular-nums">
                        +{ag.hoursSavedEstimate}g
                      </span>
                    </div>
                  ))}
                </div>

                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <div className="mb-2 text-[12px] font-semibold text-[var(--text-secondary)]">
                    Nhật ký hoạt động gần đây ({auditLogs.length})
                  </div>
                  <div className="max-h-[260px] space-y-1.5 overflow-y-auto text-[11.5px]">
                    {auditLogs.slice(0, 12).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-1.5 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)]">
                            {log.action} · {log.target}
                          </div>
                          <div className="truncate text-[var(--text-muted)]">{log.detail}</div>
                        </div>
                        <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                          {new Date(log.timestamp).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CustomAgentsSeriesView;
