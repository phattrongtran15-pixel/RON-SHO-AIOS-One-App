import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUp,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { streamAiResponse } from '../core/aiGateway';
import { createId, db, logAudit } from '../core/db';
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
import type { AppSettings } from '../core/types';

interface MobileProactiveCompanionProps {
  settings: AppSettings;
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
  serverGeminiConfigured,
  masterInstructions,
  onOpenLiveVoice,
  onOpenLocalAgent,
  onNotify,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [profile, setProfile] = useState<CompanionProfile>(() => loadCompanionProfile());
  const [draft, setDraft] = useState('');
  const [inlineNameDraft, setInlineNameDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const pcTasks = useLiveQuery(() => db.local_agent_tasks.toArray(), []) ?? [];
  const pendingApprovalCards = pcTasks.flatMap((task) =>
    (task.batchedApprovals ?? [])
      .filter((item) => item.status === 'pending')
      .map((item) => ({ task, item })),
  );

  useEffect(() => {
    saveCompanionProfile(profile);
  }, [profile]);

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
      {/* Compact Companion Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
            <Sparkles className="h-4 w-4" strokeWidth={1.85} />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {profile.name}
            </div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              Trợ lý chủ động · Persistent Identity
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenLocalAgent}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Terminal className="h-3.5 w-3.5" />
          <span>PC ({pcTasks.length})</span>
        </button>
      </header>

      {/* Scrollable Conversation + PC Approval Stack */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-md space-y-3.5">
          {/* Live PC Approval Stack Card (1-Tap Approve/Reject from Phone) */}
          {pendingApprovalCards.length > 0 && (
            <div
              data-testid="companion-pc-approval-stack"
              className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs"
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
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                  >
                    <div className="font-medium text-[var(--text-primary)]">{task.title}</div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                      {item.command}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolvePcApproval(task.id, 'approved')}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-full bg-emerald-600 px-3 text-[11.5px] font-medium text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Duyệt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolvePcApproval(task.id, 'rejected')}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-3 text-[11.5px] font-medium text-red-400"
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
                className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap ${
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

              {/* Inline Naming Bar inside the very first bubble if still default name */}
              {idx === 0 && msg.role === 'assistant' && profile.name === 'RON Companion' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRenameInline(inlineNameDraft);
                  }}
                  className="mt-2 flex w-full max-w-[86%] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 pl-3"
                >
                  <input
                    type="text"
                    data-testid="companion-inline-name-input"
                    value={inlineNameDraft}
                    onChange={(e) => setInlineNameDraft(e.target.value)}
                    placeholder="Đặt tên cho em (VD: Dot, Nova)…"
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

          {/* Proactive Check-in Prompts */}
          {profile.messages.length <= 2 && (
            <div className="space-y-1.5 pt-2">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Gợi ý chủ động
              </div>
              {PROACTIVE_SUGGESTIONS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSend(prompt)}
                  className="block w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left text-[12.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Minimal Bottom Rounded Pill Composer: [+ | Nhắn cho Trợ lý... | Micro Voice] */}
      <div className="shrink-0 px-4 pt-2 pb-[82px] md:pb-4">
        {quickActionsOpen && (
          <div className="mx-auto mb-2 flex max-w-md flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void handleSend('Kiểm tra nhanh mục tiêu hôm nay và đề xuất 1 bước làm ngay')}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              Check-in mục tiêu
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickActionsOpen(false);
                onOpenLocalAgent();
              }}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              Mở Local PC Agent
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="mx-auto flex max-w-md items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-sm"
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
            placeholder={`Nhắn cho ${profile.name}…`}
            aria-label={`Nhắn cho ${profile.name}`}
            className="min-h-[40px] min-w-0 flex-1 bg-transparent px-1 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />

          {draft.trim() ? (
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
          ) : (
            <button
              type="button"
              data-testid="companion-voice-btn"
              onClick={onOpenLiveVoice}
              aria-label="Đàm thoại giọng nói Live Voice"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-canvas)] text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Mic className="h-4 w-4" strokeWidth={1.9} />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
