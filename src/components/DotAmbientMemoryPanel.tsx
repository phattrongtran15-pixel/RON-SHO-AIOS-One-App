import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  buildDotProactiveCards,
  fetchAmbientFeedHonest,
  filterAmbientFeedItems,
  toggleAmbientOnBridge,
} from '../core/bridgeLiveClient';
import { db, logAudit } from '../core/db';
import { formatViDateTime } from '../core/logic';
import type {
  AmbientFeedItem,
  AmbientSourcePlatform,
  BridgeDataOrigin,
  BridgeStatusBadge,
  DotProactiveCard,
} from '../types/bridgeContract';

interface DotAmbientMemoryPanelProps {
  bridgeBaseUrl: string;
  bridgeToken: string;
  bridgeConnected: boolean | null;
  ambientEnabled: boolean;
  onToggleAmbient: (nextEnabled: boolean) => void;
  onNotify?: (msg: string) => void;
}

const PLATFORM_LABELS: Record<AmbientSourcePlatform | 'all', string> = {
  all: 'Tất cả nguồn',
  vscode: 'VS Code',
  browser: 'Browser',
  terminal: 'Terminal',
  bridge_pc: 'Bridge PC',
  meeting: 'Meeting',
};

export const DotAmbientMemoryPanel: React.FC<DotAmbientMemoryPanelProps> = ({
  bridgeBaseUrl,
  bridgeToken,
  bridgeConnected,
  ambientEnabled,
  onToggleAmbient,
  onNotify,
}) => {
  const [items, setItems] = useState<AmbientFeedItem[]>([]);
  const [statusBadge, setStatusBadge] = useState<BridgeStatusBadge>('BRIDGE_OFFLINE');
  const [dataOrigin, setDataOrigin] = useState<BridgeDataOrigin>('SANDBOX_MOCK');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<AmbientSourcePlatform | 'all'>('all');
  const [timeWindow, setTimeWindow] = useState<'1h' | '24h' | 'all'>('24h');
  const [cardDecisions, setCardDecisions] = useState<Record<string, 'approved' | 'dismissed'>>({});

  const evolutionRuns =
    useLiveQuery(() => db.gen_automation_runs.orderBy('createdAt').reverse().limit(25).toArray(), []) ?? [];
  const artifacts = useLiveQuery(() => db.artifacts.toArray(), []) ?? [];

  const staleArtifactCount = useMemo(
    () => artifacts.filter((a) => Boolean(a.staleNeedsRecheck)).length,
    [artifacts],
  );

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetchAmbientFeedHonest({
        baseUrl: bridgeBaseUrl,
        token: bridgeToken,
        bridgeConnected,
        enabled: ambientEnabled,
      });
      setItems(resp.items);
      setStatusBadge(resp.statusBadge);
      setDataOrigin(resp.dataOrigin);
      setLastSyncedAt(resp.syncedAt);
    } finally {
      setLoading(false);
    }
  }, [bridgeBaseUrl, bridgeToken, bridgeConnected, ambientEnabled]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  // Periodic 20s refresh when Ambient capture is active
  useEffect(() => {
    if (!ambientEnabled) return;
    const timer = window.setInterval(() => {
      void loadFeed();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [ambientEnabled, loadFeed]);

  const handleToggleScan = async () => {
    const next = !ambientEnabled;
    onToggleAmbient(next);
    const resp = await toggleAmbientOnBridge({
      baseUrl: bridgeBaseUrl,
      token: bridgeToken,
      bridgeConnected,
      enabled: next,
    });
    setStatusBadge(resp.statusBadge);
    setDataOrigin(resp.dataOrigin);
    onNotify?.(
      next
        ? `Đã bật Humantiny Ambient 20s (pHash >15%) [${resp.statusBadge}].`
        : `Đã tắt quét Ambient 20s [${resp.statusBadge}].`,
    );
  };

  const filteredItems = useMemo(
    () =>
      filterAmbientFeedItems(items, {
        query: searchQuery,
        platform: platformFilter,
        timeWindow,
      }),
    [items, searchQuery, platformFilter, timeWindow],
  );

  const proactiveCards: DotProactiveCard[] = useMemo(
    () =>
      buildDotProactiveCards({
        ambientItems: items,
        evolutionRuns,
        staleArtifactCount,
        dataOrigin,
      }).map((c) => ({
        ...c,
        status: cardDecisions[c.id] ?? c.status,
      })),
    [items, evolutionRuns, staleArtifactCount, dataOrigin, cardDecisions],
  );

  const handleProactiveDecision = async (
    card: DotProactiveCard,
    decision: 'approved' | 'dismissed',
  ) => {
    setCardDecisions((prev) => ({ ...prev, [card.id]: decision }));
    await logAudit({
      action: 'dot_proactive_decision',
      target: card.title,
      decision: decision === 'approved' ? 'approved' : 'denied',
      detail: `${card.kind} (${card.dataOrigin}) — ${decision}`,
    });
    onNotify?.(
      decision === 'approved'
        ? `Anh Ron đã duyệt đề xuất chủ động từ Dot: "${card.title}".`
        : `Đã bỏ qua gợi ý: "${card.title}".`,
    );
  };

  return (
    <div data-testid="dot-ambient-memory-panel" className="mx-auto max-w-2xl space-y-4">
      {/* Control Header & GP-02 Honest Origin Badge */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-[var(--accent-primary)]" />
            <span className="font-semibold text-[var(--text-primary)]">
              Humantiny 20s Ambient Memory &amp; Root-Cause Trace
            </span>
          </div>
          <span
            data-testid="ambient-origin-badge"
            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
              dataOrigin === 'LIVE_BRIDGE'
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {dataOrigin === 'LIVE_BRIDGE'
              ? 'LIVE_BRIDGE · 20s Daemon'
              : `${statusBadge} · SANDBOX_MOCK`}
          </span>
        </div>

        <p className="mt-1.5 text-[11.5px] text-[var(--text-secondary)]">
          {dataOrigin === 'LIVE_BRIDGE'
            ? 'Đang nhận luồng ngữ cảnh thật 20s/lần từ PC Daemon (lọc pHash diff >15%, OCR cục bộ, tự hủy ảnh gốc).'
            : 'GP-02: Bridge PC chưa kết nối — hiển thị dữ liệu mẫu SANDBOX_MOCK (không giả lập luồng PC thật).'}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="ambient-panel-toggle-btn"
              onClick={() => void handleToggleScan()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
                ambientEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{ambientEnabled ? 'Đang quét 20s (Bấm tắt)' : 'Bật quét ngữ cảnh 20s'}</span>
            </button>
            <button
              type="button"
              data-testid="ambient-refresh-btn"
              disabled={loading}
              onClick={() => void loadFeed()}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
          {lastSyncedAt && (
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              Đồng bộ: {formatViDateTime(lastSyncedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Dot Proactive Loop: Reminders, Issue Proposals & Upgrade Demands */}
      <section data-testid="dot-proactive-cards" className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            Vòng lặp Chủ động của Dot (Chờ Ron duyệt)
          </span>
          <span className="font-mono normal-case">{proactiveCards.length} thẻ</span>
        </div>

        <div className="space-y-2">
          {proactiveCards.map((card) => (
            <div
              key={card.id}
              data-testid={`dot-proactive-card-${card.id}`}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/55 p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  {card.kind === 'issue_proposal' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  ) : card.kind === 'upgrade_demand' ? (
                    <Activity className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                  )}
                  <span>{card.title}</span>
                </div>
                <span className="shrink-0 rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                  {card.dataOrigin}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">{card.summary}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  Nguồn: {card.evidenceSource}
                </span>
                {card.status === 'pending_ron_approval' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`dot-proactive-approve-${card.id}`}
                      onClick={() => void handleProactiveDecision(card, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Duyệt đề xuất</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleProactiveDecision(card, 'dismissed')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Bỏ qua</span>
                    </button>
                  </div>
                ) : (
                  <span className="font-mono text-[10.5px] text-emerald-400">
                    {card.status === 'approved' ? 'Đã trình duyệt' : 'Đã bỏ qua'}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Root-Cause Trace Search + Platform & Time Filters */}
      <section className="space-y-2.5">
        <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Truy vết Gốc rễ Đa nền tảng (Ambient Feed · pHash &gt;15%)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              data-testid="ambient-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm truy vết gốc rễ (VD: tailscale, gp-07, vite)…"
              className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
          <select
            aria-label="Lọc theo nền tảng"
            data-testid="ambient-platform-filter"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as AmbientSourcePlatform | 'all')}
            className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:outline-none"
          >
            {Object.entries(PLATFORM_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Lọc theo thời gian"
            data-testid="ambient-time-filter"
            value={timeWindow}
            onChange={(e) => setTimeWindow(e.target.value as '1h' | '24h' | 'all')}
            className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:outline-none"
          >
            <option value="1h">1 giờ qua</option>
            <option value="24h">24 giờ qua</option>
            <option value="all">Toàn bộ</option>
          </select>
        </div>

        {/* Feed Items */}
        <div className="space-y-2">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              data-testid={`ambient-item-${item.id}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/45 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-[var(--text-primary)]">
                  {item.appTitle}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                  pHash Δ{item.phashDiffPct}%
                </span>
              </div>
              <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">{item.ocrSummary}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                <div className="flex flex-wrap gap-1">
                  {item.rootCauseTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[var(--text-secondary)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <span>
                  {formatViDateTime(item.capturedAt)} · {item.dataOrigin}
                </span>
              </div>
            </div>
          ))}
          {filteredItems.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-5 text-center text-xs text-[var(--text-muted)]">
              Không tìm thấy mục truy vết nào khớp bộ lọc hiện tại.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
