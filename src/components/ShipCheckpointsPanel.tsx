import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  fetchBackendCheckpoints,
  fetchServerAutomationJobs,
  issueServerApprovalReceipt,
} from '../core/aiGateway';
import {
  buildShipCheckpointMatrix,
  summarizeShipCheckpoints,
  type BackendCheckpointsPayload,
  type CheckpointPillar,
} from '../core/shipCheckpoints';
import type { AppSettings } from '../core/types';

interface ShipCheckpointsPanelProps {
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  authSignedIn: boolean;
  authDisplayName?: string | null;
  onNotify?: (msg: string) => void;
}

const PILLAR_LABELS: Record<CheckpointPillar, string> = {
  chat: 'Khung Chat',
  editor: 'Soạn thảo',
  sidebar: 'Sidebar & Team',
  backend: 'Backend Automation',
};

export const ShipCheckpointsPanel: React.FC<ShipCheckpointsPanelProps> = ({
  settings,
  serverGeminiConfigured,
  authSignedIn,
  authDisplayName,
  onNotify,
}) => {
  const [backendHealth, setBackendHealth] = useState<BackendCheckpointsPayload | null>(null);
  const [liveProbes, setLiveProbes] = useState<{
    bridgeApprovalOk?: boolean;
    privateWebhookBlocked?: boolean;
    automationJobsReachable?: boolean;
  }>({});
  const [runningSelfTest, setRunningSelfTest] = useState(false);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);
  const [pillarFilter, setPillarFilter] = useState<'all' | CheckpointPillar>('all');

  const runLiveSelfTest = useCallback(async (silent = false) => {
    setRunningSelfTest(true);
    try {
      const [health, bridgeProbe, jobsProbe] = await Promise.all([
        fetchBackendCheckpoints(),
        issueServerApprovalReceipt({
          url: 'http://localhost:8080/api/v2/chatbot/health',
          method: 'GET',
          targetKind: 'bridge_action',
          allowedBridgeOrigin: 'http://localhost:8080',
        }),
        fetchServerAutomationJobs(),
      ]);

      setBackendHealth(health);
      setLiveProbes({
        bridgeApprovalOk: Boolean(bridgeProbe.ok && bridgeProbe.receipt),
        privateWebhookBlocked: Boolean(health?.dnsRebindingGuard),
        automationJobsReachable: Boolean(jobsProbe.ok),
      });
      setLastTestedAt(new Date().toLocaleTimeString('vi-VN'));
      if (!silent) {
        onNotify?.('Đã hoàn tất kiểm tra trực tiếp 30 điểm chốt Ship Readiness.');
      }
    } finally {
      setRunningSelfTest(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void runLiveSelfTest(true);
  }, [runLiveSelfTest]);

  const items = useMemo(
    () =>
      buildShipCheckpointMatrix({
        settings,
        serverGeminiConfigured: backendHealth?.serverGeminiConfigured ?? serverGeminiConfigured,
        authSignedIn,
        authDisplayName,
        backendHealth,
        liveProbeResults: liveProbes,
      }),
    [settings, serverGeminiConfigured, authSignedIn, authDisplayName, backendHealth, liveProbes],
  );

  const summary = useMemo(() => summarizeShipCheckpoints(items), [items]);

  const filteredItems = useMemo(
    () => (pillarFilter === 'all' ? items : items.filter((i) => i.pillar === pillarFilter)),
    [items, pillarFilter],
  );

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
              summary.shipReady
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
            }`}
          >
            <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Bảng Kiểm Tra Ship Readiness — 30 Điểm Chốt
              </h2>
              <span
                data-testid="ship-honest-summary"
                className={`font-mono text-xs font-semibold tabular-nums ${
                  summary.shipReady
                    ? 'text-emerald-400'
                    : summary.failed > 0
                      ? 'text-red-400'
                      : 'text-amber-400'
                }`}
              >
                {summary.verifiedCount} ĐÃ XÁC MINH · {summary.localPassCount} PASS (Cục bộ)
                {summary.awaitingConfigCount > 0
                  ? ` · ${summary.awaitingConfigCount} Chờ Key / OAuth`
                  : ''}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Đối soát trung thực (GP-07) toàn bộ 18 chốt giao diện và 12 chốt Backend Automation — chỉ gắn nhãn ĐÃ XÁC MINH khi live probe thành công.
              {lastTestedAt ? ` Kiểm tra gần nhất lúc ${lastTestedAt}.` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="run-live-selftest-btn"
          disabled={runningSelfTest}
          onClick={() => void runLiveSelfTest(false)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap md:min-h-0"
        >
          {runningSelfTest ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
          ) : (
            <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          <span>{runningSelfTest ? 'Đang chạy tự kiểm…' : 'Chạy kiểm tra trực tiếp'}</span>
        </button>
      </div>

      {/* 4 Pillar KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(['chat', 'editor', 'sidebar', 'backend'] as CheckpointPillar[]).map((pillar) => {
          const stats = summary.byPillar[pillar];
          const allGood = stats.passed === stats.total && stats.total > 0;
          const active = pillarFilter === pillar;
          return (
            <button
              key={pillar}
              type="button"
              onClick={() => setPillarFilter(active ? 'all' : pillar)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-[var(--border-strong)] bg-[var(--bg-active)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <div className="text-xs text-[var(--text-muted)]">{PILLAR_LABELS[pillar]}</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {stats.passed}/{stats.total}
                </span>
                <span
                  className={`font-mono text-[11px] font-medium ${
                    allGood ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {allGood ? 'ĐẠT' : 'CHỜ CẤU HÌNH'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Neutral Segmented Filter Bar (keeps single primary CTA hygiene) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
          {(
            [
              { id: 'all', label: `Tất cả (${summary.total})` },
              { id: 'chat', label: `Khung Chat (${summary.byPillar.chat.total})` },
              { id: 'editor', label: `Soạn thảo (${summary.byPillar.editor.total})` },
              { id: 'sidebar', label: `Sidebar & Team (${summary.byPillar.sidebar.total})` },
              { id: 'backend', label: `Backend Automation (${summary.byPillar.backend.total})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPillarFilter(tab.id)}
              className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                pillarFilter === tab.id
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          Hiển thị {filteredItems.length} điểm kiểm tra
        </span>
      </div>

      {/* Structured Checkpoints Table */}
      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <div className="divide-y divide-[var(--border-hairline)]">
          {filteredItems.map((cp) => {
            const tier =
              cp.verificationTier ??
              (cp.status === 'pass' ? 'local_pass' : 'awaiting_config');
            const statusLabel =
              cp.status === 'fail'
                ? 'FAIL'
                : tier === 'verified'
                  ? 'ĐÃ XÁC MINH'
                  : tier === 'local_pass'
                    ? 'PASS (Cục bộ)'
                    : 'Chờ Key / OAuth';
            const statusColor =
              cp.status === 'fail'
                ? 'text-red-400'
                : tier === 'verified'
                  ? 'text-emerald-400'
                  : tier === 'local_pass'
                    ? 'text-[var(--text-secondary)]'
                    : 'text-amber-400';

            return (
              <div
                key={cp.id}
                className="grid grid-cols-1 gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-hover)] md:grid-cols-12 md:items-start"
              >
                {/* ID & Status */}
                <div className="flex items-center gap-2.5 md:col-span-3">
                  {cp.status === 'fail' ? (
                    <XCircle className="h-4 w-4 shrink-0 text-red-400" strokeWidth={2} />
                  ) : tier === 'verified' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={2} />
                  ) : tier === 'local_pass' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={2} />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={2} />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {cp.id}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          cp.priority === 'P0' ? 'text-amber-400' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {cp.priority}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {PILLAR_LABELS[cp.pillar]}
                    </div>
                  </div>
                </div>

                {/* Title + Before/After */}
                <div className="space-y-1 md:col-span-6">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {cp.title}
                  </div>
                  <div className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Trước: {cp.beforeDefect}
                  </div>
                  <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Đã sửa: {cp.fixSummary}
                  </div>
                </div>

                {/* Live Evidence */}
                <div className="flex flex-col justify-between gap-1 md:col-span-3 md:items-end md:text-right">
                  <span className={`font-mono text-[11px] font-semibold ${statusColor}`}>
                    {statusLabel}
                  </span>
                  <span className="text-[11px] leading-snug text-[var(--text-muted)]">
                    {cp.evidence}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
