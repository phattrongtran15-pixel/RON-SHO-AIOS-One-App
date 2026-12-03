import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Compass,
  GitCommit,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AppArchitectureManifest } from '../../core/appManifest';
import {
  fetchLiveBridgeIntrospection,
  type LiveBridgeIntrospectionResult,
} from '../../core/bridgeLiveClient';
import { db, logAudit } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import { SKILL_CATALOG } from '../../core/workspaceV3';
import {
  DEFAULT_MCP_CONNECTORS,
  type McpConnectorRecord,
} from '../../core/securityGovernanceV5';
import {
  buildLiveCapabilityAtlas,
  runMetaCognitionAnalysis,
  type AutoEvolutionEntry,
  type MetaCognitionTicket,
} from '../../core/v5ConvergenceRuntime';
import type { BridgeDataOrigin } from '../../types/bridgeContract';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';
import { LivingSpecsTree } from '../../components/LivingSpecsTree';

interface CapabilityAtlasPanelProps {
  manifest: AppArchitectureManifest;
  bridgeBaseUrl?: string;
  bridgeToken?: string;
  bridgeConnected: boolean | null;
  onOpenSettings?: () => void;
  onNotify?: (msg: string) => void;
}

export const CapabilityAtlasPanel: React.FC<CapabilityAtlasPanelProps> = ({
  manifest,
  bridgeBaseUrl = '',
  bridgeToken = '',
  bridgeConnected,
  onOpenSettings,
  onNotify,
}) => {
  const mcpConnectors = useMemo<McpConnectorRecord[]>(() => {
    try {
      const raw = localStorage.getItem('ronsho_mcp_connectors_v5');
      if (raw) {
        const parsed = JSON.parse(raw) as McpConnectorRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_MCP_CONNECTORS.map((m) => ({ ...m }));
  }, []);
  const artifacts = useLiveQuery(() => db.artifacts.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];
  const genRuns =
    useLiveQuery(() => db.gen_automation_runs.orderBy('createdAt').reverse().limit(25).toArray(), []) ?? [];

  const [probeResults, setProbeResults] = useState<Record<string, string>>({});
  const [ticketDecisions, setTicketDecisions] = useState<
    Record<string, 'approved' | 'dismissed'>
  >({});
  const [bridgeSync, setBridgeSync] = useState<LiveBridgeIntrospectionResult | null>(null);
  const [syncingBridge, setSyncingBridge] = useState(false);
  const [showSpecsTree, setShowSpecsTree] = useState(true);

  const syncFromLiveBridge = useCallback(async () => {
    setSyncingBridge(true);
    try {
      const result = await fetchLiveBridgeIntrospection(bridgeBaseUrl, bridgeToken);
      setBridgeSync(result);
    } finally {
      setSyncingBridge(false);
    }
  }, [bridgeBaseUrl, bridgeToken]);

  useEffect(() => {
    void syncFromLiveBridge();
  }, [syncFromLiveBridge, bridgeConnected]);

  const atlasEntries = useMemo(() => {
    const base = buildLiveCapabilityAtlas({
      manifest,
      bridgeConnected: bridgeSync ? bridgeSync.connected : bridgeConnected,
      mcpConnectors,
      skillCount: SKILL_CATALOG.length,
    }).map((entry) => {
      const origin: BridgeDataOrigin =
        entry.id === 'bridge_8001' && (bridgeSync?.connected || bridgeConnected === true)
          ? 'LIVE_BRIDGE'
          : 'STATIC_DECLARATION';
      return { ...entry, dataOrigin: origin };
    });

    if (bridgeSync?.connected && bridgeSync.skills.length > 0) {
      for (const sk of bridgeSync.skills) {
        base.unshift({
          id: `bridge_skill_${sk.id}`,
          name: sk.name,
          category: 'skill',
          purpose: sk.purpose,
          status: sk.status,
          invocationHint: sk.invocationHint,
          permissionScope: sk.permissionScope,
          dataOrigin: 'LIVE_BRIDGE',
        });
      }
    }
    return base;
  }, [manifest, bridgeConnected, bridgeSync, mcpConnectors]);

  const staleArtifactsCount = useMemo(
    () => artifacts.filter((a) => Boolean(a.staleNeedsRecheck)).length,
    [artifacts],
  );

  const offlineConnectorsCount = useMemo(
    () => mcpConnectors.filter((c) => !c.enabled || c.status === 'offline').length,
    [mcpConnectors],
  );

  const failedRunsCount = useMemo(
    () => genRuns.filter((r) => r.status === 'FAIL' || r.status === 'BLOCKED').length,
    [genRuns],
  );

  const metaTickets: MetaCognitionTicket[] = useMemo(
    () =>
      runMetaCognitionAnalysis({
        staleArtifactsCount,
        failedRunsCount,
        offlineConnectorsCount,
        totalSessionsCount: sessions.length,
      }).map((t) => ({
        ...t,
        status: ticketDecisions[t.id] ?? t.status,
      })),
    [staleArtifactsCount, failedRunsCount, offlineConnectorsCount, sessions.length, ticketDecisions],
  );

  const evolutionLedger: AutoEvolutionEntry[] = useMemo(() => {
    return genRuns.slice(0, 12).map((run, idx) => ({
      id: run.run_id,
      workId: `W-${(genRuns.length - idx).toString().padStart(3, '0')}`,
      version: manifest.version,
      completedWorksDelta: run.oracle_passed ? 1 : 0,
      upgradeCountDelta: run.source === 'machine_audit' ? 1 : 0,
      changeSha256: run.evidence_hash,
      outcome: run.status === 'VERIFIED' || run.status === 'ACCEPTED' ? 'PASS' : run.status === 'BLOCKED' || run.status === 'HOLD' ? 'HOLD' : 'FAIL',
      executor: run.source,
      summary: run.title,
      createdAt: run.createdAt,
    }));
  }, [genRuns, manifest.version]);

  const handleQuickProbe = async (entryId: string, name: string) => {
    setProbeResults((prev) => ({ ...prev, [entryId]: 'Đang kiểm tra...' }));
    try {
      const targetUrl =
        entryId === 'sensory_api'
          ? '/api/v2/sensory/status'
          : entryId === 'bridge_8001'
            ? '/api/v2/jobs'
            : '/api/system/manifest';
      const resp = await fetch(targetUrl);
      const ok = resp.ok;
      const msg = ok ? `OK (${resp.status}) · Sống` : `HTTP ${resp.status}`;
      setProbeResults((prev) => ({ ...prev, [entryId]: msg }));
      onNotify?.(`Kiểm tra nhanh "${name}": ${msg}`);
    } catch {
      setProbeResults((prev) => ({ ...prev, [entryId]: 'Chế độ tĩnh / Offline' }));
      onNotify?.(`"${name}" đang chạy ở chế độ cục bộ không có Express Server.`);
    }
  };

  const handleTicketDecision = async (
    ticket: MetaCognitionTicket,
    decision: 'approved' | 'dismissed',
  ) => {
    setTicketDecisions((prev) => ({ ...prev, [ticket.id]: decision }));
    await logAudit({
      action: 'meta_cognition_decision',
      target: ticket.title,
      decision: decision === 'approved' ? 'approved' : 'denied',
      detail: `${ticket.kind} (${ticket.evidenceMetric}) — ${decision}`,
    });
    onNotify?.(
      decision === 'approved'
        ? `Thuyền trưởng Ron đã duyệt đề xuất: "${ticket.title}".`
        : `Đã bỏ qua đề xuất: "${ticket.title}".`,
    );
  };

  const isLiveBridge = Boolean(bridgeSync?.connected);

  return (
    <div data-testid="capability-atlas-panel" className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Compass className="h-4.5 w-4.5 text-[var(--accent-primary)]" />
            <span>Capability Atlas · Meta-Cognition &amp; Auto Evolution Ledger</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Ưu tiên đọc sống từ Bridge (/health, /traces/recent, /api/skills). Phân tách rạch ròi nguồn <strong>LIVE_BRIDGE</strong> và <strong>STATIC_DECLARATION</strong> (GP-02 / GP-07).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FeatureExplainerButton featureId="capability_atlas" compact />
          <button
            type="button"
            data-testid="atlas-toggle-specs-tree-btn"
            onClick={() => setShowSpecsTree((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
          >
            <span>{showSpecsTree ? 'Ẩn Cây Phả Hệ' : 'Hiện Cây Phả Hệ'}</span>
          </button>
          <span
            data-testid="atlas-origin-badge"
            className={`rounded-md px-2 py-1 font-mono text-[10.5px] font-semibold ${
              isLiveBridge
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {isLiveBridge ? 'LIVE_BRIDGE' : 'BRIDGE_OFFLINE · STATIC_DECLARATION'}
          </span>
          <button
            type="button"
            data-testid="atlas-sync-bridge-btn"
            disabled={syncingBridge}
            onClick={() => void syncFromLiveBridge()}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingBridge ? 'animate-spin' : ''}`} />
            <span>Đồng bộ Bridge</span>
          </button>
        </div>
      </div>

      {/* Embedded Living Specs Tree inside Capability Atlas */}
      {showSpecsTree && (
        <LivingSpecsTree
          bridgeConfigured={Boolean(bridgeBaseUrl.trim())}
          bridgeConnected={bridgeSync ? bridgeSync.connected : bridgeConnected}
          bridgeBaseUrl={bridgeBaseUrl}
          bridgeToken={bridgeToken}
          activeWorkerCount={0}
          artifactsCount={artifacts.length}
          verifiedArtifactsCount={artifacts.filter((a) => a.verificationState === 'VERIFIED' || a.acceptedByHuman === true).length}
          skillsCount={SKILL_CATALOG.length}
          compact
          onNotify={onNotify}
        />
      )}

      {/* GP-02 Honest Amber Warning Banner when falling back to static manifest */}
      {!isLiveBridge && (
        <div
          data-testid="atlas-static-fallback-warning"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="font-semibold text-amber-300">
                Cảnh báo GP-02: Đang hiển thị Manifest tĩnh (STATIC_DECLARATION)
              </div>
              <p className="mt-0.5 text-[11.5px] text-amber-200/90">
                {bridgeSync?.warning ||
                  'BRIDGE_OFFLINE — chưa kết nối tới RON-AIOS-Bridge-8001 nên không giả lập dữ liệu /api/skills hay /traces/recent thật.'}{' '}
                {bridgeSync?.syncedAt ? `· Kiểm tra gần nhất: ${formatViDateTime(bridgeSync.syncedAt)}` : ''}
              </p>
            </div>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11.5px] font-medium text-amber-100 hover:bg-amber-500/25"
            >
              Cấu hình Bridge 8001
            </button>
          )}
        </div>
      )}

      {/* Live Bridge Traces Strip (only rendered when genuinely connected to Bridge 8001) */}
      {isLiveBridge && bridgeSync && bridgeSync.traces.length > 0 && (
        <div
          data-testid="atlas-live-traces"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs"
        >
          <div className="flex items-center justify-between font-mono text-[11px] text-emerald-400">
            <span>LIVE_BRIDGE /traces/recent ({bridgeSync.traces.length})</span>
            <span>Đồng bộ: {formatViDateTime(bridgeSync.syncedAt)}</span>
          </div>
          <div className="mt-2 space-y-1">
            {bridgeSync.traces.slice(0, 4).map((t) => (
              <div key={t.traceId} className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="truncate text-[var(--text-primary)]">{t.action} — {t.summary}</span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                  {t.executor} · {t.durationMs}ms
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section 1: Live Capability Atlas */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          <span>1. Bản đồ Năng lực Sống (Capability Atlas — {atlasEntries.length} mục)</span>
          {bridgeSync?.syncedAt && (
            <span className="font-mono normal-case">
              Mốc đồng bộ cuối: {formatViDateTime(bridgeSync.syncedAt)}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {atlasEntries.map((entry) => (
            <div
              key={entry.id}
              data-testid={`atlas-entry-${entry.id}`}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-3.5"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {entry.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                        entry.dataOrigin === 'LIVE_BRIDGE'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {entry.dataOrigin}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                        entry.status === 'live'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : entry.status === 'degraded'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-red-500/12 text-red-400'
                      }`}
                    >
                      {entry.status === 'live'
                        ? 'SỐNG'
                        : entry.status === 'degraded'
                          ? 'CHỜ XÁC MINH'
                          : 'OFFLINE'}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{entry.purpose}</p>
                <div className="flex flex-wrap gap-2 pt-1 font-mono text-[10.5px] text-[var(--text-muted)]">
                  <span>Gọi: {entry.invocationHint}</span>
                  <span>· Quyền: {entry.permissionScope}</span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2">
                <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                  {probeResults[entry.id] ?? 'Chưa probe phiên này'}
                </span>
                <button
                  type="button"
                  data-testid={`atlas-probe-${entry.id}`}
                  onClick={() => void handleQuickProbe(entry.id, entry.name)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Play className="h-3 w-3" />
                  <span>Kiểm tra nhanh</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Meta-Cognition Loop */}
      <section className="space-y-2.5" data-testid="meta-cognition-section">
        <div className="flex items-center justify-between">
          <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            2. Vòng lặp Nhận thức Sâu (Meta-Cognition Loop — Trình Ron duyệt, không tự xóa cứng)
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-primary)]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Tự động quan sát</span>
          </span>
        </div>
        <div className="space-y-2">
          {metaTickets.map((ticket) => (
            <div
              key={ticket.id}
              data-testid={`meta-ticket-${ticket.id}`}
              className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-3.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {ticket.kind === 'issue_ticket' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Activity className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  )}
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {ticket.title}
                  </span>
                  <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {ticket.evidenceMetric}
                  </span>
                  {ticket.quarantineDays && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-400">
                      Cô lập {ticket.quarantineDays} ngày
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{ticket.detail}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {ticket.status === 'pending_ron_approval' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleTicketDecision(ticket, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-95"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Ron duyệt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTicketDecision(ticket, 'dismissed')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Bỏ qua</span>
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{ticket.status === 'approved' ? 'Đã duyệt' : 'Đã bỏ qua'}</span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Auto Evolution Ledger */}
      <section className="space-y-2.5" data-testid="auto-evolution-ledger">
        <div className="flex items-center justify-between">
          <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            3. Sổ tay Tiến hóa Tự động (Auto Evolution Ledger)
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--text-muted)]">
            <RefreshCw className="h-3 w-3" />
            <span>Tự ghi sau mỗi chu kỳ Work</span>
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[10.5px] text-[var(--text-muted)] uppercase">
              <tr>
                <th className="px-3 py-2">Work ID</th>
                <th className="px-3 py-2">Phiên bản</th>
                <th className="px-3 py-2">Biến động / Tác vụ</th>
                <th className="px-3 py-2">Hash SHA-256</th>
                <th className="px-3 py-2">Kết quả</th>
                <th className="px-3 py-2">Tác nhân</th>
                <th className="px-3 py-2">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {evolutionLedger.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-primary)]">
                    <span className="inline-flex items-center gap-1">
                      <GitCommit className="h-3 w-3 text-[var(--accent-primary)]" />
                      {row.workId}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-muted)]">
                    {row.version}
                  </td>
                  <td className="max-w-[260px] truncate px-3 py-2 text-[var(--text-primary)]">
                    {row.summary}
                  </td>
                  <td className="px-3 py-2 font-mono text-[10.5px] text-[var(--text-muted)]">
                    {row.changeSha256.slice(0, 12)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        row.outcome === 'PASS'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : row.outcome === 'HOLD'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      {row.outcome}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                    {row.executor}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-[var(--text-muted)]">
                    {formatViDateTime(row.createdAt)}
                  </td>
                </tr>
              ))}
              {evolutionLedger.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                    Chưa có chu kỳ tiến hóa nào được ghi nhận.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
