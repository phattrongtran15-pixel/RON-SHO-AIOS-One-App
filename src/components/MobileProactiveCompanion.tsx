import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUp,
  CheckCircle2,
  Eye,
  Loader2,
  Mic,
  MicOff,
  MoreHorizontal,
  PanelRight,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { streamAiResponse } from '../core/aiGateway';
import { createId, db, logAudit } from '../core/db';
import { FeatureExplainerButton } from './FeatureExplainerModal';
import {
  createInitialDotActivities,
  createInitialDotHighlights,
  createInitialEnvironmentAwareness,
  createRecurringReviewActivity,
  createSimulatedRiskHighlight,
  getUserDeviceStatusMeta,
  type DotActivityItem,
  type DotEnvironmentAwareness,
  type DotHighlightCard,
  type UserDeviceAccessState,
} from '../core/dotOperations';
import { repairVoiceTranscriptWithMemory } from '../core/smartOperations';
import { DotRightOperationsDrawer } from './DotRightOperationsDrawer';
import { DotFloatingVoiceCallPill } from './DotFloatingVoiceCallPill';
import { resolveBatchedApprovals } from '../core/localPcAgent';
import {
  buildMasterInstructionsBlock,
  type MasterInstructionsConfig,
} from '../core/masterInstructions';
import {
  extractCompanionNameCandidate,
  loadCompanionProfile,
  saveCompanionProfile,
  type CompanionMessage,
  type CompanionProfile,
} from '../core/mobileNative';
import {
  AMBIENT_CONFIG_STORAGE_KEY,
  getDefaultAmbientMemoryConfig,
  type AmbientMemoryConfig,
} from '../core/v5ConvergenceRuntime';
import { DotAmbientMemoryPanel } from './DotAmbientMemoryPanel';
import type { AppSettings } from '../core/types';

interface MobileProactiveCompanionProps {
  settings: AppSettings;
  bridgeConnected?: boolean | null;
  serverGeminiConfigured: boolean;
  masterInstructions: MasterInstructionsConfig;
  onOpenLiveVoice: () => void;
  onOpenLocalAgent: () => void;
  onOpenDrawer: () => void;
  onNotify: (msg: string) => void;
}

const PROACTIVE_SUGGESTIONS = [
  'Tóm tắt 3 việc ưu tiên nhất hôm nay của anh Ron',
  'Kiểm tra nhanh trạng thái Local PC Agent & các lệnh chờ duyệt',
  'Gợi ý bước tiếp theo cho mục tiêu Quý hiện tại',
];

export const MobileProactiveCompanion: React.FC<MobileProactiveCompanionProps> = ({
  settings,
  bridgeConnected = null,
  serverGeminiConfigured,
  masterInstructions,
  onOpenLiveVoice,
  onOpenLocalAgent,
  onNotify,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [profile, setProfile] = useState<CompanionProfile>(() => loadCompanionProfile());
  const [dotTab, setDotTab] = useState<'chat' | 'ambient'>('chat');
  const [draft, setDraft] = useState('');
  const [inlineNameDraft, setInlineNameDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [lifecycleMenuOpen, setLifecycleMenuOpen] = useState(false);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerNameDraft, setHeaderNameDraft] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [dotPaused, setDotPaused] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ronsho_dot_paused_v1') === '1';
    } catch {
      return false;
    }
  });
  const [ambientConfig, setAmbientConfig] = useState<AmbientMemoryConfig>(() => {
    try {
      const raw = localStorage.getItem(AMBIENT_CONFIG_STORAGE_KEY);
      if (raw) return { ...getDefaultAmbientMemoryConfig(), ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return getDefaultAmbientMemoryConfig();
  });
  const bottomRef = useRef<HTMLDivElement>(null);

  const pcTasks = useLiveQuery(() => db.local_agent_tasks.toArray(), []) ?? [];
  const pendingApprovalCards = pcTasks.flatMap((task) =>
    (task.batchedApprovals ?? [])
      .filter((item) => item.status === 'pending')
      .map((item) => ({ task, item })),
  );

  // V5.4 Dot Operational Workspace States (Highlights, Right Activity/Device Drawer, Floating Voice Call)
  const [rightDrawerOpen, setRightDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [highlights, setHighlights] = useState<DotHighlightCard[]>(() =>
    createInitialDotHighlights(),
  );
  const [activities, setActivities] = useState<DotActivityItem[]>(() =>
    createInitialDotActivities(),
  );
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [focusedHighlightId, setFocusedHighlightId] = useState<string | null>(null);
  const [simRiskCount, setSimRiskCount] = useState(0);
  const [floatingCallActive, setFloatingCallActive] = useState(false);
  const [envAwareness, setEnvAwareness] = useState<DotEnvironmentAwareness>(() =>
    createInitialEnvironmentAwareness(bridgeConnected, 0),
  );
  const [dotVoiceRecording, setDotVoiceRecording] = useState(false);
  const [dotVoiceOriginal, setDotVoiceOriginal] = useState<string | null>(null);
  const dotSpeechRef = useRef<{ stop: () => void } | null>(null);
  const highlightRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setEnvAwareness((prev) => ({
      ...prev,
      quota: {
        ...prev.quota,
        localPcAgentTasks: pcTasks.length,
      },
    }));
  }, [pcTasks.length]);

  const handleSimulateRiskScan = () => {
    const { highlight, activity } = createSimulatedRiskHighlight(
      envAwareness.userDevice.accessState,
      simRiskCount,
    );
    setSimRiskCount((c) => c + 1);
    setHighlights((prev) => [...prev, highlight]);
    setActivities((prev) => [activity, ...prev]);
    setFocusedHighlightId(highlight.id);
    setSelectedActivityId(activity.id);
    setDotTab('chat');
    onNotify('Đã đẩy thẻ cảnh báo chủ động [HIGHLIGHT] mới kèm giới hạn minh bạch GP-02/GP-07.');
    requestAnimationFrame(() => {
      highlightRefs.current[highlight.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleSelectActivity = (item: DotActivityItem) => {
    setSelectedActivityId(item.id);
    if (item.linkedHighlightId) {
      setDotTab('chat');
      setFocusedHighlightId(item.linkedHighlightId);
      requestAnimationFrame(() => {
        highlightRefs.current[item.linkedHighlightId!]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    }
  };

  const handleChangeDeviceState = (nextState: UserDeviceAccessState) => {
    const meta = getUserDeviceStatusMeta(nextState);
    setEnvAwareness((prev) => ({
      ...prev,
      userDevice: {
        ...prev.userDevice,
        accessState: nextState,
        lastCheckedLabel: new Date().toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    }));
    const noteMsg: CompanionMessage = {
      id: createId('cmp_dev'),
      role: 'assistant',
      content: `[Trạng thái thiết bị · ${envAwareness.userDevice.deviceName}] Đã chuyển sang: **${meta.label}** (${meta.shortTag}). ${meta.limitationNote}`,
      createdAt: Date.now(),
    };
    setProfile((prev) => ({
      ...prev,
      messages: [...prev.messages, noteMsg],
      updatedAt: Date.now(),
    }));
    onNotify(`LAPTOP-RON-SPACE → ${meta.label} (${meta.shortTag}).`);
  };

  const handleCreateRecurringSchedule = (title: string, scheduleLabel: string) => {
    const { activity } = createRecurringReviewActivity(title, scheduleLabel);
    setActivities((prev) => [activity, ...prev]);
    setSelectedActivityId(activity.id);
    onNotify(`Đã tạo lịch rà soát định kỳ Read-only: "${activity.title}" (${scheduleLabel}).`);
  };

  const handleToggleDotVoiceStt = () => {
    if (dotVoiceRecording && dotSpeechRef.current) {
      dotSpeechRef.current.stop();
      dotSpeechRef.current = null;
      setDotVoiceRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      if (draft.trim()) {
        const res = repairVoiceTranscriptWithMemory(draft);
        if (res.changed) {
          setDotVoiceOriginal(draft);
          setDraft(res.repairedText);
          onNotify('Đã hiệu đính bản nháp theo từ điển ngữ cảnh RON-SHO.');
          return;
        }
      }
      setFloatingCallActive(true);
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'vi-VN';
      rec.continuous = false;
      rec.interimResults = true;
      let latestRaw = '';
      rec.onresult = (event) => {
        let acc = '';
        for (let i = 0; i < event.results.length; i += 1) {
          acc += event.results[i][0].transcript;
        }
        latestRaw = acc.trim();
        setDraft(latestRaw);
      };
      rec.onend = () => {
        setDotVoiceRecording(false);
        dotSpeechRef.current = null;
        if (latestRaw) {
          const repaired = repairVoiceTranscriptWithMemory(latestRaw);
          if (repaired.changed) {
            setDotVoiceOriginal(latestRaw);
            setDraft(repaired.repairedText);
          }
        }
      };
      rec.onerror = () => {
        setDotVoiceRecording(false);
        dotSpeechRef.current = null;
      };
      dotSpeechRef.current = rec;
      rec.start();
      setDotVoiceRecording(true);
    } catch {
      setFloatingCallActive(true);
    }
  };

  useEffect(() => {
    saveCompanionProfile(profile);
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem('ronsho_dot_paused_v1', dotPaused ? '1' : '0');
    } catch {
      // ignore
    }
  }, [dotPaused]);

  useEffect(() => {
    try {
      localStorage.setItem(AMBIENT_CONFIG_STORAGE_KEY, JSON.stringify(ambientConfig));
    } catch {
      // ignore
    }
  }, [ambientConfig]);

  const handleToggleAmbient = () => {
    const nextEnabled = !ambientConfig.enabled;
    const next: AmbientMemoryConfig = {
      ...ambientConfig,
      enabled: nextEnabled,
      lastScanAt: Date.now(),
    };
    setAmbientConfig(next);
    onNotify(
      next.enabled
        ? `Đã bật Ký ức Chủ động Ambient (${next.intervalSec}s · pHash > ${next.phashThresholdPct}% · TTL ${next.rawImageTtlMinutes} phút).`
        : 'Đã tắt Ký ức Chủ động Ambient.',
    );
  };

  const handleRestartDot = () => {
    const freshMsg: CompanionMessage = {
      id: createId('cmp_restart'),
      role: 'assistant',
      content: `${profile.name} đã khởi động lại phiên hội thoại sạch. Danh tính và ký ức cốt lõi của anh Ron vẫn được giữ nguyên.`,
      createdAt: Date.now(),
    };
    setProfile((prev) => ({
      ...prev,
      messages: [freshMsg],
      updatedAt: Date.now(),
    }));
    setDotPaused(false);
    setLifecycleMenuOpen(false);
    onNotify(`Đã khởi động lại ${profile.name}.`);
  };

  const handleDeleteDot = () => {
    const freshMsg: CompanionMessage = {
      id: createId('cmp_init'),
      role: 'assistant',
      content:
        'Chào anh Ron! Em là Trợ lý chủ động mới khởi tạo lại. Anh muốn gọi em là gì?',
      createdAt: Date.now(),
    };
    setProfile({
      name: 'RON Companion',
      onboarded: false,
      messages: [freshMsg],
      updatedAt: Date.now(),
    });
    setDotPaused(false);
    setConfirmDeleteOpen(false);
    setLifecycleMenuOpen(false);
    onNotify('Đã xóa và đặt lại Trợ lý chủ động về trạng thái ban đầu.');
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [profile.messages.length, sending]);

  const handleRenameInline = (rawName: string) => {
    const clean = extractCompanionNameCandidate(rawName);
    if (!clean) return;
    const confirmMsg: CompanionMessage = {
      id: createId('cmp'),
      role: 'assistant',
      content: `Tuyệt vời! Từ giờ anh cứ gọi em là **${clean}**. Em đã lưu danh tính này và sẵn sàng đồng hành cùng anh Ron trên cả điện thoại lẫn PC.`,
      createdAt: Date.now(),
    };
    setProfile((prev) => ({
      ...prev,
      name: clean,
      onboarded: true,
      messages: [...prev.messages, confirmMsg],
      updatedAt: Date.now(),
    }));
    setInlineNameDraft('');
    onNotify(`Đã đặt tên Trợ lý chủ động thành “${clean}”.`);
  };

  const handleResolvePcApproval = async (
    taskId: string,
    decision: 'approved' | 'rejected',
  ) => {
    const task = pcTasks.find((t) => t.id === taskId);
    if (!task) return;
    const pendingIds = (task.batchedApprovals ?? [])
      .filter((b) => b.status === 'pending')
      .map((b) => b.id);
    const updated = resolveBatchedApprovals(task, pendingIds, decision);
    await db.local_agent_tasks.put(updated);
    await logAudit({
      action: 'companion_mobile_approval',
      target: task.title,
      decision: decision === 'approved' ? 'approved' : 'denied',
      detail: `Xử lý thẻ Approval Stack từ Mobile Companion (${decision})`,
    });
    onNotify(
      decision === 'approved'
        ? `Đã duyệt lệnh cho tác vụ PC “${task.title}”.`
        : `Đã từ chối lệnh trong tác vụ PC “${task.title}”.`,
    );
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;
    setDraft('');
    setQuickActionsOpen(false);

    // Check if user is naming the companion right inside the first reply
    const userTurnsCount = profile.messages.filter((m) => m.role === 'user').length;
    const userMsg: CompanionMessage = {
      id: createId('cmp_u'),
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };

    const parsedName =
      userTurnsCount === 0 && /(gọi|đặt tên|tên là|name is)/i.test(text)
        ? extractCompanionNameCandidate(text)
        : null;

    const assistantId = createId('cmp_a');
    const nextName = parsedName ?? profile.name;
    const nextMessages: CompanionMessage[] = [
      ...profile.messages,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', createdAt: Date.now() },
    ];

    setProfile((prev) => ({
      ...prev,
      name: nextName,
      onboarded: true,
      messages: nextMessages,
      updatedAt: Date.now(),
    }));

    setSending(true);
    try {
      const masterBlock = buildMasterInstructionsBlock(masterInstructions);
      const systemInstruction = [
        `Bạn là ${nextName} — Trợ lý Đồng hành Chủ động (Proactive Companion) của anh Ron trên di động.`,
        'Trả lời gọn, ấm áp, thẳng thắn, ưu tiên hành động tiếp theo (2-5 dòng, tối ưu đọc trên màn hình điện thoại).',
        pendingApprovalCards.length > 0
          ? `Hiện có ${pendingApprovalCards.length} lệnh PC đang chờ anh Ron phê duyệt trên điện thoại.`
          : '',
        masterBlock,
      ]
        .filter(Boolean)
        .join('\n\n');

      let acc = '';
      const reply = await streamAiResponse({
        settings,
        serverGeminiConfigured,
        model: settings.defaultModel,
        systemInstruction,
        messages: nextMessages
          .filter((m) => m.id !== assistantId)
          .slice(-10)
          .map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            createdAt: m.createdAt,
          })),
        enableWebSearch: false,
        enableTools: false,
        onChunk: (delta) => {
          acc += delta;
          setProfile((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === assistantId ? { ...m, content: acc } : m,
            ),
          }));
        },
      });

      setProfile((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  reply.trim() ||
                  acc.trim() ||
                  `${nextName} đã ghi nhận tin nhắn của anh Ron.`,
              }
            : m,
        ),
        updatedAt: Date.now(),
      }));
    } catch (err) {
      const fallbackText =
        err instanceof Error
          ? `${nextName} đã ghi nhận cục bộ (${err.message}). Khi kết nối Gemini/Bridge sẵn sàng, em sẽ phản hồi trực tiếp.`
          : `${nextName} đã ghi nhận cục bộ.`;
      setProfile((prev) => ({
        ...prev,
        messages: prev.messages.map((m) =>
          m.id === assistantId ? { ...m, content: fallbackText } : m,
        ),
        updatedAt: Date.now(),
      }));
    } finally {
      setSending(false);
    }
  };

  // First-time Dot-inspired minimalist onboarding welcome screen
  if (!profile.onboarded) {
    return (
      <div
        data-testid="mobile-companion-welcome"
        className="flex h-full min-h-0 w-full flex-col items-center justify-between bg-[var(--bg-canvas)] px-6 pt-12 pb-[96px] text-center"
      >
        <div className="flex flex-1 flex-col items-center justify-center">
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : { scale: [1, 1.05, 1], opacity: [0.92, 1, 0.92] }
            }
            transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }}
            className="flex h-24 w-24 items-center justify-center rounded-full border border-[var(--accent-primary)]/35 bg-gradient-to-br from-[var(--accent-primary)]/25 via-[var(--bg-elevated)] to-emerald-500/20 shadow-lg"
          >
            <Sparkles className="h-10 w-10 text-[var(--accent-primary)]" strokeWidth={1.6} />
          </motion.div>

          <h1 className="mt-7 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {profile.name}
          </h1>
          <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-[var(--text-secondary)]">
            Trợ lý đồng hành chủ động nhớ bối cảnh công việc, nhắc mục tiêu và giúp anh duyệt lệnh từ PC ngay trên điện thoại.
          </p>
        </div>

        <button
          type="button"
          data-testid="mobile-companion-continue-btn"
          onClick={() =>
            setProfile((prev) => ({
              ...prev,
              onboarded: true,
              updatedAt: Date.now(),
            }))
          }
          className="min-h-[48px] w-full max-w-xs rounded-full bg-[var(--btn-primary-bg)] px-6 text-sm font-semibold text-[var(--btn-primary-fg)] shadow-sm transition-opacity hover:opacity-92"
        >
          Tiếp tục
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="mobile-companion-view"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Compact Companion Header with Dot (Sherry) Lifecycle Menu */}
      <header className="relative flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
            <Sparkles className="h-4 w-4" strokeWidth={1.85} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                data-testid="dot-companion-name"
                className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]"
              >
                {profile.name}
              </span>
              {dotPaused && (
                <span
                  data-testid="dot-paused-badge"
                  className="shrink-0 whitespace-nowrap rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-400"
                >
                  Tạm ngừng
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              {ambientConfig.enabled
                ? `Ambient ${ambientConfig.intervalSec}s · pHash >${ambientConfig.phashThresholdPct}%`
                : 'Trợ lý chủ động'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            data-testid="dot-simulate-highlight-btn"
            onClick={handleSimulateRiskScan}
            className="inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-500/45 bg-amber-950/50 px-2.5 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-900/60"
          >
            <span>Giả lập quét rủi ro mới</span>
          </button>
          <button
            type="button"
            data-testid="dot-start-call-btn"
            aria-pressed={floatingCallActive}
            onClick={() => setFloatingCallActive((v) => !v)}
            className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
              floatingCallActive
                ? 'border-emerald-500/55 bg-emerald-950/60 text-emerald-300'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span>{floatingCallActive ? 'Đang gọi thoại' : 'Gọi thoại'}</span>
          </button>
          <button
            type="button"
            data-testid="dot-toggle-drawer-btn"
            aria-pressed={rightDrawerOpen}
            onClick={() => setRightDrawerOpen((v) => !v)}
            className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
              rightDrawerOpen
                ? 'border-white/35 bg-white/12 text-white'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-white'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Hoạt động</span>
          </button>
          <div className="hidden xl:block">
            <FeatureExplainerButton featureId="dot_ambient" compact />
          </div>
          <button
            type="button"
            data-testid="dot-ambient-toggle-btn"
            onClick={handleToggleAmbient}
            title="Ký ức Chủ động Ambient (20s · pHash >15% · FTS5 · tự hủy ảnh gốc)"
            aria-label="Bật tắt Ký ức Chủ động Ambient"
            className={`hidden min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition-colors sm:inline-flex ${
              ambientConfig.enabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5 shrink-0" />
            <span>{ambientConfig.enabled ? 'ON' : 'Ambient'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenLocalAgent}
            aria-label={`Mở Local PC Agent (${pcTasks.length})`}
            className="hidden min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:inline-flex"
          >
            <Terminal className="h-3.5 w-3.5 shrink-0" />
            <span>{pcTasks.length}</span>
          </button>
          <button
            type="button"
            data-testid="dot-lifecycle-menu-btn"
            onClick={() => setLifecycleMenuOpen((v) => !v)}
            aria-label="Menu vòng đời Trợ lý"
            aria-expanded={lifecycleMenuOpen}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Dot (Sherry) 4-Action Floating Lifecycle Dropdown */}
        {lifecycleMenuOpen && (
          <div
            data-testid="dot-lifecycle-menu"
            role="menu"
            className="absolute top-14 right-4 z-30 w-52 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 text-xs shadow-xl"
          >
            <button
              type="button"
              role="menuitem"
              data-testid="dot-action-rename"
              onClick={() => {
                setHeaderNameDraft(profile.name);
                setRenamingHeader(true);
                setLifecycleMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Đặt lại tên</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="dot-action-pause"
              onClick={() => {
                const next = !dotPaused;
                setDotPaused(next);
                setLifecycleMenuOpen(false);
                onNotify(
                  next
                    ? `Đã tạm ngừng ${profile.name} (ngắt chủ động).`
                    : `Đã kích hoạt lại ${profile.name}.`,
                );
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              {dotPaused ? (
                <Play className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Pause className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>{dotPaused ? 'Tiếp tục hoạt động' : 'Tạm ngừng (Pause)'}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="dot-action-restart"
              onClick={handleRestartDot}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-sky-400" />
              <span>Khởi động lại (Restart)</span>
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
            <button
              type="button"
              role="menuitem"
              data-testid="dot-action-delete"
              onClick={() => {
                setConfirmDeleteOpen(true);
                setLifecycleMenuOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa (Delete)</span>
            </button>
          </div>
        )}
      </header>

      {/* Inline Rename / Delete Confirm / Paused Strip */}
      {renamingHeader && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (headerNameDraft.trim()) {
              handleRenameInline(headerNameDraft.trim());
              setRenamingHeader(false);
            }
          }}
          className="flex shrink-0 items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-xs"
        >
          <input
            type="text"
            data-testid="dot-header-rename-input"
            value={headerNameDraft}
            onChange={(e) => setHeaderNameDraft(e.target.value)}
            placeholder="Nhập tên mới cho Trợ lý (VD: Dot, Sherry)…"
            className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <button
            type="submit"
            data-testid="dot-header-rename-save"
            className="min-h-[36px] rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-medium text-[var(--btn-primary-fg)]"
          >
            Lưu
          </button>
          <button
            type="button"
            onClick={() => setRenamingHeader(false)}
            className="min-h-[36px] px-2 text-xs text-[var(--text-muted)]"
          >
            Hủy
          </button>
        </form>
      )}

      {confirmDeleteOpen && (
        <div
          data-testid="dot-delete-confirm-bar"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs"
        >
          <span className="text-red-300">Xác nhận xóa lịch sử &amp; đặt lại {profile.name}?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]"
            >
              Hủy
            </button>
            <button
              type="button"
              data-testid="dot-delete-confirm-btn"
              onClick={handleDeleteDot}
              className="rounded-lg bg-red-600 px-3 py-1 font-medium text-white"
            >
              Xóa ngay
            </button>
          </div>
        </div>
      )}

      {dotPaused && (
        <div
          data-testid="dot-paused-banner"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-300"
        >
          <span>{profile.name} đang tạm ngừng nhắc việc chủ động.</span>
          <button
            type="button"
            onClick={() => setDotPaused(false)}
            className="rounded-md border border-amber-400/50 px-2 py-0.5 text-[11px] font-medium text-amber-200"
          >
            Tiếp tục
          </button>
        </div>
      )}

      {/* Dot Segmented Switch: Trò chuyện vs Humantiny Ambient & Truy vết */}
      <div className="flex shrink-0 items-center justify-center border-b border-[var(--border-hairline)] px-4 py-2">
        <div
          role="tablist"
          aria-label="Không gian Trợ lý Dot"
          className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            data-testid="dot-tab-chat"
            aria-selected={dotTab === 'chat'}
            onClick={() => setDotTab('chat')}
            className={`rounded-full px-3.5 py-1 font-medium transition-colors ${
              dotTab === 'chat'
                ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Trò chuyện Dot
          </button>
          <button
            type="button"
            role="tab"
            data-testid="dot-tab-ambient"
            aria-selected={dotTab === 'ambient'}
            onClick={() => setDotTab('ambient')}
            className={`rounded-full px-3.5 py-1 font-medium transition-colors ${
              dotTab === 'ambient'
                ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Ambient &amp; Truy vết
          </button>
        </div>
      </div>

      {/* 2-Column Operational Workspace: Left Proactive Chat + Right Activity & Device Drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Column: Proactive Highlight Feed + Conversation + Composer */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Non-blocking Floating Live Voice Call Pill (anchored inside chat pane so right drawer stays 100% unobstructed) */}
          <DotFloatingVoiceCallPill
            active={floatingCallActive}
            assistantName={profile.name}
            onHangup={() => {
              setFloatingCallActive(false);
              onNotify('Đã kết thúc cuộc gọi thoại song song.');
            }}
            onSendVoiceTranscript={(text) => void handleSend(text)}
            onNotify={onNotify}
          />
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            {dotTab === 'ambient' ? (
              <DotAmbientMemoryPanel
                bridgeBaseUrl={settings.bridgeBaseUrl}
                bridgeToken={settings.bridgeToken}
                bridgeConnected={bridgeConnected}
                ambientEnabled={ambientConfig.enabled}
                onToggleAmbient={(nextEnabled) =>
                  setAmbientConfig((prev) => ({
                    ...prev,
                    enabled: nextEnabled,
                    lastScanAt: Date.now(),
                  }))
                }
                onNotify={onNotify}
              />
            ) : (
              <div className="mx-auto max-w-2xl space-y-4">
                {/* Live PC Approval Stack Card */}
                {pendingApprovalCards.length > 0 && (
                  <div
                    data-testid="companion-pc-approval-stack"
                    className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-amber-400">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4" />
                        <span>Approval Stack từ PC ({pendingApprovalCards.length})</span>
                      </span>
                    </div>
                    <div className="mt-2 space-y-2">
                      {pendingApprovalCards.slice(0, 3).map(({ task, item }) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                        >
                          <div className="font-medium text-[var(--text-primary)]">{task.title}</div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                            {item.command}
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleResolvePcApproval(task.id, 'approved')}
                              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11.5px] font-medium text-white"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Duyệt</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolvePcApproval(task.id, 'rejected')}
                              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 text-[11.5px] font-medium text-red-400"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Chat Bubbles */}
                {profile.messages.map((msg, idx) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                          : 'border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {msg.content || (
                        <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Đang suy nghĩ…</span>
                        </span>
                      )}
                    </div>

                    {idx === 0 && msg.role === 'assistant' && profile.name === 'RON Companion' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameInline(inlineNameDraft);
                        }}
                        className="mt-2 flex w-full max-w-[88%] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 pl-3"
                      >
                        <input
                          type="text"
                          data-testid="companion-inline-name-input"
                          value={inlineNameDraft}
                          onChange={(e) => setInlineNameDraft(e.target.value)}
                          placeholder="Đặt tên cho em (VD: Dot, Sherry)…"
                          className="min-h-[34px] min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          data-testid="companion-inline-name-save"
                          disabled={!inlineNameDraft.trim()}
                          className="min-h-[34px] rounded-full bg-[var(--accent-primary)] px-3 text-[11.5px] font-medium text-white disabled:opacity-40"
                        >
                          Đặt tên
                        </button>
                      </form>
                    )}
                  </div>
                ))}

                {/* Proactive Evidence-Backed [HIGHLIGHT] Feed */}
                {highlights.map((hl) => {
                  const isFocused = focusedHighlightId === hl.id;
                  return (
                    <div
                      key={hl.id}
                      ref={(el) => {
                        highlightRefs.current[hl.id] = el;
                      }}
                      data-testid={`dot-highlight-card-${hl.id}`}
                      className="space-y-2.5"
                    >
                      <div className="text-center text-[11px] text-[var(--text-muted)]">
                        {hl.timeLabel}
                      </div>
                      {hl.isNewDivider && (
                        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                          <span>Tin nhắn mới</span>
                          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
                        </div>
                      )}
                      <article
                        className={`rounded-2xl border p-4 text-[13px] leading-relaxed transition-colors ${
                          isFocused
                            ? 'border-amber-400/70 bg-[#1b1c22]'
                            : 'border-[var(--border-strong)] bg-[#161820]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-amber-500/45 bg-amber-950/70 px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wide text-amber-300">
                            [HIGHLIGHT]
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {hl.evidenceRefPath}
                          </span>
                        </div>

                        {/* 1. Bold Action Recommendation */}
                        <p className="mt-2 font-semibold text-white">{hl.recommendationBold}</p>

                        {/* 2. Evidence Read */}
                        <p className="mt-2 text-[12.5px] text-[var(--text-secondary)]">
                          {hl.evidenceSummary}{' '}
                          <span className="underline decoration-neutral-500 underline-offset-2 text-neutral-200">
                            {hl.evidenceRefLabel}
                          </span>
                        </p>

                        {/* 3. Transparent Limitations */}
                        <p className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[#101218] px-3 py-2 text-[12px] text-neutral-300">
                          <span className="font-semibold text-neutral-100">Giới hạn minh bạch: </span>
                          {hl.transparentLimits}
                        </p>

                        {/* 4. GP-07 Safety Guarantee */}
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-emerald-300/90">
                          <span>{hl.gp07SafetyStatement}</span>
                          {hl.linkedActivityId && (
                            <button
                              type="button"
                              onClick={() => {
                                setRightDrawerOpen(true);
                                setSelectedActivityId(hl.linkedActivityId ?? null);
                              }}
                              className="text-[11px] font-medium text-sky-400 hover:underline"
                            >
                              Xem trong Hoạt động
                            </button>
                          )}
                        </div>
                      </article>
                    </div>
                  );
                })}

                {/* Proactive Check-in Prompts */}
                {profile.messages.length <= 2 && (
                  <div className="space-y-1.5 pt-2">
                    <div className="text-[11px] font-medium text-[var(--text-muted)]">
                      Gợi ý kiểm tra nhanh
                    </div>
                    {PROACTIVE_SUGGESTIONS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="block w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-left text-[12.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* Bottom Composer with 2-Tier Voice Repair */}
          <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 pt-2.5 pb-[82px] md:pb-4">
            {dotVoiceOriginal && (
              <div className="mx-auto mb-2 flex max-w-2xl items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1 text-[11px]">
                <span className="text-emerald-400">Đã hiệu đính theo ngữ cảnh RON-SHO</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(dotVoiceOriginal);
                    setDotVoiceOriginal(null);
                  }}
                  className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Hoàn tác bản gốc
                </button>
              </div>
            )}

            {quickActionsOpen && (
              <div className="mx-auto mb-2 flex max-w-2xl flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleSend('Kiểm tra nhanh mục tiêu hôm nay và đề xuất 1 bước làm ngay')}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  Check-in mục tiêu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickActionsOpen(false);
                    onOpenLocalAgent();
                  }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  Mở Local PC Agent
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickActionsOpen(false);
                    onOpenLiveVoice();
                  }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  Mở Live Voice toàn màn hình
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDotVoiceOriginal(null);
                void handleSend();
              }}
              className="mx-auto flex max-w-2xl items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-sm"
            >
              <button
                type="button"
                onClick={() => setQuickActionsOpen((v) => !v)}
                aria-label="Hành động nhanh"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
              </button>

              <input
                type="text"
                data-testid="companion-composer-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Nhắn cho ${profile.name} (song song cuộc gọi & ngăn kéo Hoạt động)…`}
                aria-label={`Nhắn cho ${profile.name}`}
                className="min-h-[40px] min-w-0 flex-1 bg-transparent px-1 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />

              <button
                type="button"
                data-testid="companion-voice-btn"
                onClick={handleToggleDotVoiceStt}
                aria-label={dotVoiceRecording ? 'Dừng thu âm giọng nói' : 'Thu âm giọng nói 2 tầng'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  dotVoiceRecording
                    ? 'bg-rose-950/70 text-rose-300'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-white'
                }`}
              >
                {dotVoiceRecording ? (
                  <MicOff className="h-4 w-4" strokeWidth={1.9} />
                ) : (
                  <Mic className="h-4 w-4" strokeWidth={1.9} />
                )}
              </button>

              {draft.trim() && (
                <button
                  type="submit"
                  data-testid="companion-send-btn"
                  disabled={sending}
                  aria-label="Gửi tin nhắn cho Trợ lý"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] disabled:opacity-40"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
                  )}
                </button>
              )}
            </form>
          </div>
        </div>

        {/* Right Column: Activity Drawer & Device Awareness (Responsive overlay on narrow screens, docked on lg+) */}
        {rightDrawerOpen && (
          <div className="fixed inset-y-0 right-0 z-40 w-[320px] max-w-[90vw] shadow-2xl lg:static lg:z-auto lg:w-auto lg:max-w-none lg:shadow-none">
            <DotRightOperationsDrawer
              open={rightDrawerOpen}
              onClose={() => setRightDrawerOpen(false)}
              activities={activities}
              selectedActivityId={selectedActivityId}
              onSelectActivity={handleSelectActivity}
              onCreateRecurringSchedule={handleCreateRecurringSchedule}
              envAwareness={envAwareness}
              onChangeDeviceState={handleChangeDeviceState}
            />
          </div>
        )}
      </div>
    </div>
  );
};
