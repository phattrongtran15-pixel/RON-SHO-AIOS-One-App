import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  CheckCircle2,
  Download,
  FlaskConical,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { createId, db, logAudit } from '../../core/db';
import { PILLAR_METADATA, type RonShoPillarId } from '../../core/experienceSkillTree';
import {
  computeEvidenceHash,
  computeGenMaturityMetrics,
  exportAiosDbCompatibleLedgerJson,
  promoteFailureToGdplPattern,
  runGdplMachineCheck,
  type GdplEnforcement,
  type GdplPattern,
  type GenAutomationRun,
} from '../../core/genAutomationLedger';

interface GenAutomationLedgerPanelProps {
  onNotify?: (msg: string) => void;
}

export const GenAutomationLedgerPanel: React.FC<GenAutomationLedgerPanelProps> = ({
  onNotify,
}) => {
  const runs = useLiveQuery(() => db.gen_automation_runs.orderBy('createdAt').reverse().toArray(), []) || [];
  const patterns = useLiveQuery(() => db.gdpl_patterns.orderBy('createdAt').reverse().toArray(), []) || [];
  const ledgerEntries = useLiveQuery(() => db.experience_ledger.orderBy('createdAt').reverse().toArray(), []) || [];
  const triggers = useLiveQuery(() => db.triggers.toArray(), []) || [];
  const hooks = useLiveQuery(() => db.json_hooks.toArray(), []) || [];

  const [auditBusy, setAuditBusy] = useState(false);
  const [auditSummary, setAuditSummary] = useState<string | null>(null);
  const [probeInput, setProbeInput] = useState('cat .env && git push --force');
  const [probeResult, setProbeResult] = useState<ReturnType<typeof runGdplMachineCheck> | null>(null);

  // Promote Failure -> GDPL form state
  const failEntries = useMemo(
    () => ledgerEntries.filter((e) => e.kind === 'fail'),
    [ledgerEntries],
  );
  const [selectedFailId, setSelectedFailId] = useState<string>('');
  const [newPatternId, setNewPatternId] = useState('GP-10');
  const [newTitleVi, setNewTitleVi] = useState('');
  const [newGeneralForm, setNewGeneralForm] = useState('');
  const [newNeverRule, setNewNeverRule] = useState('');
  const [newRegex, setNewRegex] = useState('');
  const [newEnforcement, setNewEnforcement] = useState<GdplEnforcement>('BLOCK');
  const [promoteError, setPromoteError] = useState<string | null>(null);

  const metrics = useMemo(() => computeGenMaturityMetrics(runs), [runs]);

  const handleRunMachineAudit = async () => {
    setAuditBusy(true);
    setAuditSummary(null);
    const t0 = performance.now();
    try {
      // Scan active triggers & hooks against all enabled GDPL patterns
      const combinedSurface = [
        ...triggers.map((t) => `${t.name} ${t.url} ${t.headersJson} ${t.bodyJson}`),
        ...hooks.map((h) => `${h.name} ${h.commandPattern} ${h.message}`),
      ].join('\n');

      const check = runGdplMachineCheck(combinedSurface, patterns);
      const durationMs = Math.max(8, Math.round(performance.now() - t0));
      const runId = createId('gen_audit');
      const status: GenAutomationRun['status'] = check.blocked ? 'BLOCKED' : 'VERIFIED';
      const oraclePassed = !check.blocked;
      const title = check.blocked
        ? `Machine Audit phát hiện ${check.findings.length} vi phạm GDPL cần chặn`
        : `Machine Audit vượt qua ${check.checkedPatternsCount} luật GDPL (${triggers.length} Trigger · ${hooks.length} Hook)`;
      const evidenceHash = await computeEvidenceHash({
        run_id: runId,
        source: 'machine_audit',
        status,
        oracle_passed: oraclePassed,
        title,
      });

      await db.gen_automation_runs.put({
        run_id: runId,
        source: 'machine_audit',
        title,
        pillar: 'CAPABILITY_GENESIS',
        difficulty_tier: 'D4',
        status,
        duration_ms: durationMs,
        oracle_passed: oraclePassed,
        evidence_hash: evidenceHash,
        note: check.blocked
          ? check.findings.map((f) => `${f.pattern_id}: ${f.never_rule_vi}`).join(' | ')
          : 'Không phát hiện rò rỉ bí mật, lệnh phá hủy hoặc token trong URL/Hook.',
        createdAt: Date.now(),
      });

      await logAudit({
        action: 'gen_machine_audit',
        target: runId,
        decision: check.blocked ? 'denied' : 'executed',
        detail: `${title} · hash=${evidenceHash.slice(0, 12)}`,
      });

      setAuditSummary(`${title} · Bằng chứng SHA-256: ${evidenceHash.slice(0, 14)}…`);
      onNotify?.(
        check.blocked
          ? 'Machine Audit phát hiện cấu hình vi phạm GDPL — đã ghi nhận trạng thái BLOCKED.'
          : 'Machine Audit PASS — đã ghi sổ Gen Automation với bằng chứng SHA-256.',
      );
    } finally {
      setAuditBusy(false);
    }
  };

  const handleTogglePattern = async (pat: GdplPattern) => {
    await db.gdpl_patterns.update(pat.pattern_id, { enabled: !pat.enabled });
  };

  const handleProbeGdpl = () => {
    setProbeResult(runGdplMachineCheck(probeInput, patterns));
  };

  const handlePromoteFail = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoteError(null);
    const chosen = failEntries.find((f) => f.id === selectedFailId) || failEntries[0];
    if (!chosen) {
      setPromoteError('Chưa có bản ghi Fail nào trong Sổ Kinh nghiệm để tổng quát hóa.');
      return;
    }
    const res = promoteFailureToGdplPattern(chosen, {
      pattern_id: newPatternId,
      title_vi: newTitleVi || chosen.action,
      general_form: newGeneralForm,
      never_rule_vi: newNeverRule,
      enforcement: newEnforcement,
      detector_regex: newRegex,
    });
    if (!res.ok) {
      setPromoteError(res.error);
      return;
    }
    await db.gdpl_patterns.put(res.pattern);
    setNewTitleVi('');
    setNewGeneralForm('');
    setNewNeverRule('');
    setNewRegex('');
    onNotify?.(`Đã nâng cấp Fail → Luật GDPL ${res.pattern.pattern_id} (quy tắc 1 + 2 = 3 → n + (n + 1)).`);
  };

  const handleExportAiosDbJson = () => {
    const jsonText = exportAiosDbCompatibleLedgerJson({
      runs,
      patterns,
      experienceLedger: ledgerEntries,
    });
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ronsho-aios-db-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify?.('Đã xuất tệp JSON tương thích AIOS.db (s06_maturity_ledger & GDPL).');
  };

  // Build polyline points for inline SVG evolution chart
  const chartPoints = useMemo(() => {
    const pts = metrics.timeline;
    if (pts.length === 0) return '';
    const w = 360;
    const h = 96;
    return pts
      .map((pt, i) => {
        const x = pts.length === 1 ? w / 2 : (i / (pts.length - 1)) * (w - 24) + 12;
        const y = h - 14 - (pt.scorePct / 100) * (h - 28);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [metrics.timeline]);

  return (
    <div className="space-y-5" data-testid="gen-automation-ledger-panel">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Sổ tay Gen Automation &amp; Khung Tự học GDPL
            </h2>
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            Điểm trưởng thành tính thuần bằng máy (Read-only, không cho chỉnh tay) kết hợp quy tắc
            tổng quát hóa lỗi <strong>1 + 2 = 3 → n + (n + 1)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={auditBusy}
            onClick={handleRunMachineAudit}
            data-testid="run-machine-audit-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-[12px] font-medium text-white hover:opacity-95 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {auditBusy ? 'Đang quét máy...' : 'Chạy Quét Kiểm tra bằng Máy'}
          </button>
          <button
            type="button"
            onClick={handleExportAiosDbJson}
            data-testid="export-aios-db-json-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất JSON tương thích AIOS.db
          </button>
        </div>
      </div>

      {auditSummary && (
        <div
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-[12px] text-emerald-300"
          data-testid="machine-audit-result-banner"
        >
          {auditSummary}
        </div>
      )}

      {/* Machine-Computed Read-Only KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Automation Score (Máy tính)</div>
          <div
            className="mt-1 text-[24px] font-semibold tabular-nums text-[var(--text-primary)]"
            data-testid="gen-automation-score"
          >
            {metrics.automationScorePct}%
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-muted)]">60% Qualified + 40% D1–D5</div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Lượt đạt chuẩn (QUALIFIED / TOTAL)</div>
          <div
            className="mt-1 text-[24px] font-semibold tabular-nums text-emerald-400"
            data-testid="gen-qualified-ratio"
          >
            {metrics.qualifiedRatioLabel}
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-muted)]">
            FAIL: {metrics.failedRuns} · BLOCKED: {metrics.blockedRuns}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Điểm Trọng số Độ khó (D1–D5)</div>
          <div className="mt-1 text-[24px] font-semibold tabular-nums text-[var(--text-primary)]">
            {metrics.weightedMaturityPoints}
            <span className="text-[13px] font-normal text-[var(--text-muted)]">
              {' '}
              / {metrics.maxPossiblePoints}
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-muted)]">D1=1 · D2=2 · D3=5 · D4=10 · D5=20</div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--text-muted)]">Luật GDPL đang bảo vệ</div>
          <div className="mt-1 text-[24px] font-semibold tabular-nums text-[var(--accent)]">
            {patterns.filter((p) => p.enabled).length}
            <span className="text-[13px] font-normal text-[var(--text-muted)]"> / {patterns.length}</span>
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-muted)]">Gắn vào PreToolUse &amp; Audit</div>
        </div>
      </div>

      {/* SVG Evolution Chart & Pillar Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold">Biểu đồ tiến hóa tỷ lệ Qualified theo thời gian</div>
            <span className="text-[11px] text-[var(--text-muted)]">{metrics.timeline.length} lượt gần nhất</span>
          </div>
          <svg
            viewBox="0 0 360 100"
            className="w-full h-28 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
            role="img"
            aria-label="Biểu đồ tiến hóa Gen Automation Score"
            data-testid="gen-evolution-svg"
          >
            <line x1="12" y1="20" x2="348" y2="20" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
            <line x1="12" y1="53" x2="348" y2="53" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
            <line x1="12" y1="86" x2="348" y2="86" stroke="currentColor" strokeOpacity="0.15" />
            {chartPoints && (
              <polyline
                fill="none"
                stroke="var(--accent, #3b82f6)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={chartPoints}
              />
            )}
            {metrics.timeline.map((pt, i) => {
              const x =
                metrics.timeline.length === 1
                  ? 180
                  : (i / (metrics.timeline.length - 1)) * 336 + 12;
              const y = 86 - (pt.scorePct / 100) * 68;
              return (
                <circle
                  key={pt.index}
                  cx={x}
                  cy={y}
                  r="3.2"
                  fill={pt.status === 'BLOCKED' || pt.status === 'FAIL' ? '#f59e0b' : '#10b981'}
                />
              );
            })}
          </svg>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <div className="text-[13px] font-semibold">Phân bổ 4 Trụ cột năng lực RON-SHO</div>
          <div className="space-y-2">
            {(Object.keys(PILLAR_METADATA) as RonShoPillarId[]).map((pillarId) => {
              const p = metrics.byPillar[pillarId];
              const pct = p.total === 0 ? 0 : Math.round((p.qualified / p.total) * 100);
              return (
                <div key={pillarId} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {PILLAR_METADATA[pillarId].labelVi}
                    </span>
                    <span className="text-[var(--text-muted)] tabular-nums">
                      {p.qualified}/{p.total} đạt · {p.points}đ
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* GDPL Patterns & Live Detector Sandbox */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[13px] font-semibold">
              Sổ Mẫu Lỗi Tổng Quát GDPL (Generalized Defect Pattern Ledger)
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Quy tắc 1 + 2 = 3 → n + (n + 1): không vá triệu chứng đơn lẻ — luôn tổng quát hóa thành luật tự kiểm máy
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {patterns.map((pat) => (
            <div
              key={pat.pattern_id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 space-y-1.5"
              data-testid={`gdpl-pattern-${pat.pattern_id}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                    {pat.pattern_id}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      pat.enforcement === 'BLOCK'
                        ? 'bg-red-500/15 text-red-400'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {pat.enforcement}
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pat.enabled}
                    onChange={() => void handleTogglePattern(pat)}
                  />
                  {pat.enabled ? 'Đang bật' : 'Tạm tắt'}
                </label>
              </div>
              <div className="text-[12px] font-medium text-[var(--text-primary)]">{pat.title_vi}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{pat.never_rule_vi}</div>
              <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                regex: /{pat.detector_regex}/i
              </div>
            </div>
          ))}
        </div>

        {/* Live GDPL Detector Tester */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[12px] font-medium">
            <FlaskConical className="w-3.5 h-3.5 text-[var(--accent)]" />
            Kiểm thử bộ quét GDPL trực tiếp
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={probeInput}
              onChange={(e) => setProbeInput(e.target.value)}
              data-testid="gdpl-probe-input"
              className="flex-1 min-w-[200px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[12px]"
            />
            <button
              type="button"
              onClick={handleProbeGdpl}
              data-testid="gdpl-probe-btn"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
            >
              Quét thử GDPL
            </button>
          </div>
          {probeResult && (
            <div
              className={`rounded-lg border px-3 py-2 text-[12px] ${
                probeResult.blocked
                  ? 'border-red-500/30 bg-red-500/10 text-red-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
              data-testid="gdpl-probe-result"
            >
              {probeResult.blocked ? (
                <div className="space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    BỊ CHẶN ({probeResult.findings.length} luật khớp):
                  </div>
                  {probeResult.findings.map((f) => (
                    <div key={f.pattern_id} className="text-[11px]">
                      • <strong>{f.pattern_id}</strong>: {f.never_rule_vi}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Đạt chuẩn — không khớp luật chặn nào trong {probeResult.checkedPatternsCount} luật GDPL đang bật.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Promote Failure to GDPL Pattern */}
        <form
          onSubmit={handlePromoteFail}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 p-3 space-y-2.5"
        >
          <div className="text-[12px] font-semibold">
            Nâng cấp Lỗi Fail → Luật GDPL mới (1 + 2 = 3 → n + (n + 1))
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={selectedFailId || failEntries[0]?.id || ''}
              onChange={(e) => setSelectedFailId(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px]"
            >
              {failEntries.length === 0 ? (
                <option value="">Chưa có lỗi Fail nào</option>
              ) : (
                failEntries.map((f) => (
                  <option key={f.id} value={f.id}>
                    [{f.failure_class || 'FAIL'}] {f.action.slice(0, 42)}
                  </option>
                ))
              )}
            </select>
            <input
              type="text"
              value={newPatternId}
              onChange={(e) => setNewPatternId(e.target.value)}
              placeholder="Mã luật (VD: GP-10)"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] font-mono"
            />
            <select
              value={newEnforcement}
              onChange={(e) => setNewEnforcement(e.target.value as GdplEnforcement)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px]"
            >
              <option value="BLOCK">BLOCK (Chặn cứng)</option>
              <option value="WARN">WARN (Cảnh báo)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newTitleVi}
              onChange={(e) => setNewTitleVi(e.target.value)}
              placeholder="Tên lớp lỗi tổng quát..."
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px]"
            />
            <input
              type="text"
              value={newRegex}
              onChange={(e) => setNewRegex(e.target.value)}
              placeholder="detector_regex (VD: dangerous_cmd|bypass)"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] font-mono"
            />
          </div>
          <input
            type="text"
            value={newNeverRule}
            onChange={(e) => setNewNeverRule(e.target.value)}
            placeholder="Quy tắc NEVER (KHÔNG bao giờ lặp lại lớp lỗi này...)"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px]"
          />
          {promoteError && <div className="text-[11px] text-red-400">{promoteError}</div>}
          <button
            type="submit"
            disabled={failEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Lưu luật GDPL mới
          </button>
        </form>
      </div>

      {/* Recent Machine-Verified Automation Runs */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
        <div className="text-[13px] font-semibold">
          Nhật ký các lượt chạy đã kiểm chứng ({runs.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                <th className="py-2 pr-3">Lượt chạy</th>
                <th className="py-2 pr-3">Trụ cột / Độ khó</th>
                <th className="py-2 pr-3">Trạng thái</th>
                <th className="py-2 pr-3">Thời lượng</th>
                <th className="py-2">Evidence Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/60">
              {runs.slice(0, 12).map((run) => (
                <tr key={run.run_id}>
                  <td className="py-2 pr-3">
                    <div className="font-medium text-[var(--text-primary)]">{run.title}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{run.source}</div>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap text-[11px]">
                    <span className="font-mono">{run.pillar}</span> · <strong>{run.difficulty_tier}</strong>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                        run.oracle_passed
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : run.status === 'BLOCKED'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      {run.oracle_passed && <CheckCircle2 className="w-3 h-3" />}
                      {run.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums text-[11px] text-[var(--text-muted)]">
                    {run.duration_ms}ms
                  </td>
                  <td className="py-2 font-mono text-[10px] text-[var(--text-muted)]">
                    {run.evidence_hash.slice(0, 14)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
