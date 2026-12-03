import React, { useMemo, useState } from 'react';
import {
  normalizeSearchText,
  simulateTacticalDispatch,
  type AiEraDataset,
} from '../../core/aiEraMatrix';

interface AiEraStandardTabProps {
  dataset: AiEraDataset;
}

export const AiEraStandardTab: React.FC<AiEraStandardTabProps> = ({ dataset }) => {
  const [selectedArchId, setSelectedArchId] = useState<string>(
    dataset.resource.archetypes[0]?.archetype_id || 'ide_engine',
  );

  const activeArchetype =
    dataset.resource.archetypes.find((a) => a.archetype_id === selectedArchId) ||
    dataset.resource.archetypes[0];

  return (
    <div data-testid="ai-era-standard-tab" className="space-y-6">
      <div className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            05 · Thẻ chuẩn A2A v1.0.0 — 5 Archetype nội bộ vs 406 Product Cards
          </h2>
          <span className="font-mono text-xs text-amber-400 tabular-nums">
            0 chữ ký xác minh · READ_ONLY · CANDIDATE_ONLY
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          5 Archetype dưới đây đọc từ JSON nguồn của hệ RON-AIOS (chưa mang chữ ký số gốc và không
          đồng nhất trực tiếp với 406 Product Cards thị trường). Chuẩn tham chiếu:{' '}
          <span className="font-mono text-[var(--text-primary)]">{dataset.resource.standard}</span>
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {dataset.resource.archetypes.map((arch) => (
          <button
            key={arch.archetype_id}
            type="button"
            onClick={() => setSelectedArchId(arch.archetype_id)}
            className={`min-h-[36px] border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeArchetype?.archetype_id === arch.archetype_id
                ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                : 'border-[var(--border-hairline)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {arch.archetype_id} · {arch.scope}
          </button>
        ))}
      </div>

      {activeArchetype && (
        <div className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3 text-xs">
            <div>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {activeArchetype.archetype_id}
              </span>
              <span className="text-[var(--text-muted)]">
                {' '}
                · Scope: {activeArchetype.scope} · Gate: {activeArchetype.gate}
              </span>
            </div>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              SHA: {activeArchetype.blob_sha.slice(0, 12)}
            </span>
          </div>

          <div className="mt-3 text-xs text-[var(--text-muted)]">
            Tags tham chiếu: {activeArchetype.tags.join(' · ')}
          </div>

          <div className="mt-4 divide-y divide-[var(--border-hairline)]">
            {Object.entries(activeArchetype.fields).map(([fieldKey, entry]) => (
              <div key={fieldKey} className="grid grid-cols-1 gap-2 py-3 md:grid-cols-12">
                <div className="md:col-span-3">
                  <div className="font-mono text-xs font-medium text-[var(--text-primary)]">
                    {fieldKey}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-amber-400">
                    {entry.state}
                  </div>
                </div>
                <div className="md:col-span-9">
                  <div className="break-words font-mono text-xs text-[var(--text-secondary)]">
                    {typeof entry.value === 'string'
                      ? entry.value
                      : JSON.stringify(entry.value)}
                  </div>
                  {entry.note && (
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">{entry.note}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface AiEraResourceTabProps {
  dataset: AiEraDataset;
  onJumpToResourceFilter: (state: 'researched' | 'pending') => void;
}

export const AiEraResourceTab: React.FC<AiEraResourceTabProps> = ({
  dataset,
  onJumpToResourceFilter,
}) => {
  const [actorQuery, setActorQuery] = useState('');
  const [meterQuery, setMeterQuery] = useState('');

  const filteredActors = useMemo(() => {
    const q = normalizeSearchText(actorQuery);
    if (!q) return dataset.resource.actors;
    return dataset.resource.actors.filter((a) =>
      normalizeSearchText(
        `${a.actor_id} ${a.platform} ${a.runtime} ${a.archetype_candidate || ''} ${a.registry_status}`,
      ).includes(q),
    );
  }, [dataset.resource.actors, actorQuery]);

  const filteredMeters = useMemo(() => {
    const q = normalizeSearchText(meterQuery);
    if (!q) return dataset.research.meters;
    return dataset.research.meters.filter((m) =>
      normalizeSearchText(
        `${m.name} ${m.plan} ${m.metric} ${m.unit} ${m.kind} ${m.note || ''}`,
      ).includes(q),
    );
  }, [dataset.research.meters, meterQuery]);

  const rm = dataset.meta.resource_selection;
  const researchedPct = ((rm.research_count / Math.max(1, dataset.records.length)) * 100).toFixed(1);

  return (
    <div data-testid="ai-era-resource-tab" className="space-y-8">
      {/* Resource B05 Summary */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              Vault Snapshot 01/12/2026 · Authority: {dataset.resource.meta.authority} · Work ID:{' '}
              {rm.work_id}
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              06 · Nguồn lực thật &amp; Resource Capability Register ({rm.batch})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onJumpToResourceFilter('researched')}
              className="min-h-[34px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
            >
              Lọc {rm.research_count} thẻ đã nghiên cứu
            </button>
            <button
              type="button"
              onClick={() => onJumpToResourceFilter('pending')}
              className="min-h-[34px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Lọc {rm.pending_count} thẻ chờ nghiên cứu
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-[var(--border-hairline)] pt-4 md:grid-cols-4">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Resource đã nghiên cứu</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)] tabular-nums">
              {rm.research_count}/{dataset.records.length} ({researchedPct}%)
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Pool tài khoản thật xác minh</div>
            <div className="mt-1 font-mono text-lg font-semibold text-amber-400 tabular-nums">
              {rm.actual_pools_verified} (HOLD)
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Actors trong Vault</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)] tabular-nums">
              {dataset.resource.actors.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Quota Meters công bố</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)] tabular-nums">
              {dataset.research.meters.length}
            </div>
          </div>
        </div>
      </section>

      {/* 6 Historical Quotas (STALE / HOLD) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            6 Bản ghi Hạn mức Lịch sử (Vault Snapshot — STALE / HOLD)
          </h3>
          <span className="font-mono text-xs text-amber-400">
            Cảnh báo GP-02: Số liệu chụp cũ, không phải live telemetry
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {dataset.resource.quotas.map((q) => {
            const pct = q.quota_total > 0 ? Math.min(100, (q.quota_used / q.quota_total) * 100) : 0;
            return (
              <div
                key={q.item_id}
                className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {q.item_name}
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-amber-400">
                    {q.freshness} · HOLD
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  {q.item_id} · {q.category}
                </div>
                <div className="mt-3 flex items-baseline justify-between font-mono text-xs tabular-nums">
                  <span className="text-[var(--text-primary)]">
                    Đã dùng: {q.quota_used} / {q.quota_total} {q.unit}
                  </span>
                  <span className="text-[var(--text-secondary)]">{pct.toFixed(1)}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full bg-amber-400/80"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Cập nhật cuối: {q.updated_at.slice(0, 10)} · Reset: {q.reset_date}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 31 Actors Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Danh sách Actors trong Vault ({filteredActors.length}/{dataset.resource.actors.length})
          </h3>
          <input
            type="search"
            data-testid="ai-era-actor-search"
            value={actorQuery}
            onChange={(e) => setActorQuery(e.target.value)}
            placeholder="Lọc actor, platform, runtime..."
            aria-label="Tìm kiếm Actors trong Vault"
            className="min-h-[36px] w-full max-w-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        <div className="overflow-x-auto border border-[var(--border-hairline)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 text-[var(--text-muted)]">
                <th className="px-3 py-2 font-medium">Actor ID</th>
                <th className="px-3 py-2 font-medium">Platform</th>
                <th className="px-3 py-2 font-medium">Runtime</th>
                <th className="px-3 py-2 font-medium">Trạng thái ghi nhận</th>
                <th className="px-3 py-2 font-medium">Archetype ứng viên</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredActors.map((actor) => (
                <tr key={actor.actor_id} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="px-3 py-2 font-mono font-medium text-[var(--text-primary)]">
                    {actor.actor_id}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{actor.platform}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                    {actor.runtime}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                    {actor.registry_status} · {actor.recorded_liveness}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-muted)]">
                    {actor.archetype_candidate || 'UNKNOWN'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 106 Quota Meters */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Quota Meters B05 ({filteredMeters.length}/{dataset.research.meters.length})
          </h3>
          <input
            type="search"
            data-testid="ai-era-meter-search"
            value={meterQuery}
            onChange={(e) => setMeterQuery(e.target.value)}
            placeholder="Lọc theo sản phẩm, gói, đơn vị quota..."
            aria-label="Tìm kiếm Quota Meters B05"
            className="min-h-[36px] w-full max-w-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        <div className="max-h-[380px] overflow-auto border border-[var(--border-hairline)]">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="px-3 py-2 font-medium">Sản phẩm</th>
                <th className="px-3 py-2 font-medium">Gói / Plan</th>
                <th className="px-3 py-2 font-medium">Chỉ số công bố</th>
                <th className="px-3 py-2 text-right font-medium">Hạn mức</th>
                <th className="px-3 py-2 font-medium">Còn lại / Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredMeters.slice(0, 120).map((m, i) => (
                <tr key={`${m.record_key}-${m.plan}-${i}`} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{m.name}</td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{m.plan}</td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{m.metric}</td>
                  <td className="px-3 py-2 text-right font-mono text-[var(--text-primary)] tabular-nums">
                    {m.published_amount} {m.unit}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-amber-400">
                    {m.account_remaining} · Dispatch: {m.dispatch_usable}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

interface AiEraDispatchTabProps {
  dataset: AiEraDataset;
  onNotify: (msg: string) => void;
}

const PIPELINE_STAGES = [
  ['B02/B10', 'Tiếp nhận và phân rã DAG', 'Thiết kế nối tuyến, chưa tích hợp thực thi'],
  ['B01/B03', 'Xác thực actor và quyền', 'DENIED · READ_ONLY'],
  ['B07', 'Đọc trạng thái Vault & Quota', 'READ_ONLY SNAPSHOT (STALE)'],
  ['B10', 'Điều phối worker ra ngoài', 'NOT_RUN · HOLD'],
];

export const AiEraDispatchTab: React.FC<AiEraDispatchTabProps> = ({ dataset, onNotify }) => {
  const [mode, setMode] = useState<'live' | 'fixture'>('live');
  const [requested, setRequested] = useState<number>(60);
  const [poolA, setPoolA] = useState<number>(20);
  const [poolB, setPoolB] = useState<number>(0);
  const [poolC, setPoolC] = useState<number>(20);
  const [verifierReserve, setVerifierReserve] = useState<number>(40);

  const result = useMemo(
    () =>
      simulateTacticalDispatch(
        { mode, requested, poolA, poolB, poolC, verifierReserve },
        dataset.qc.live_plan.reason,
      ),
    [mode, requested, poolA, poolB, poolC, verifierReserve, dataset.qc.live_plan.reason],
  );

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai_era_dispatch_${result.mode.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Đã xuất kết quả mô phỏng điều phối JSON.');
  };

  return (
    <div data-testid="ai-era-dispatch-tab" className="space-y-8">
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              Live Tactical Plane · Module 03 · 0-AI Safe Staging &amp; HOLD Gate
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              07 · Điều phối nguồn lực (Live HOLD &amp; Mô phỏng 0-AI Fixture)
            </h2>
          </div>
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[34px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
          >
            Xuất JSON kế hoạch
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          <label className="block space-y-1.5 lg:col-span-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Chế độ kiểm tra
            </span>
            <select
              data-testid="dispatch-mode-select"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'live' | 'fixture')}
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="live">Chế độ Thực (VAULT_SNAPSHOT — Bắt buộc HOLD)</option>
              <option value="fixture">Chế độ Mô phỏng 0-AI (FIXTURE_ONLY)</option>
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Nhu cầu tác vụ
            </span>
            <input
              type="number"
              min={0}
              max={10000}
              data-testid="dispatch-requested-input"
              value={requested}
              onChange={(e) => setRequested(Math.max(0, Number(e.target.value) || 0))}
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] tabular-nums"
            />
          </label>

          {mode === 'fixture' && (
            <>
              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Pool A / B / C
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    aria-label="Hạn mức Pool A"
                    value={poolA}
                    onChange={(e) => setPoolA(Math.max(0, Number(e.target.value) || 0))}
                    className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    aria-label="Hạn mức Pool B"
                    value={poolB}
                    onChange={(e) => setPoolB(Math.max(0, Number(e.target.value) || 0))}
                    className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    aria-label="Hạn mức Pool C"
                    value={poolC}
                    onChange={(e) => setPoolC(Math.max(0, Number(e.target.value) || 0))}
                    className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] tabular-nums"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Dự trữ Verifier
                </span>
                <input
                  type="number"
                  min={0}
                  aria-label="Dự trữ Verifier"
                  value={verifierReserve}
                  onChange={(e) => setVerifierReserve(Math.max(0, Number(e.target.value) || 0))}
                  className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] tabular-nums"
                />
              </label>
            </>
          )}
        </div>

        {/* Result Panel */}
        <div
          data-testid="dispatch-result-panel"
          className="mt-5 grid grid-cols-2 gap-4 border-t border-[var(--border-hairline)] pt-4 md:grid-cols-5"
        >
          <div>
            <div className="text-xs text-[var(--text-muted)]">Trạng thái</div>
            <div className="mt-1 font-mono text-sm font-semibold text-amber-400">
              {result.state}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Yêu cầu</div>
            <div className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {result.requested}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Phân bổ</div>
            <div className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {result.allocated} (A:{result.allocation.A} · B:{result.allocation.B} · C:
              {result.allocation.C})
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Thiếu hụt (Gap)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {result.gap}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Lệnh AI thực / Dispatch</div>
            <div className="mt-1 font-mono text-sm font-semibold text-[var(--text-secondary)] tabular-nums">
              {result.actualAiCalls} · dispatch: false
            </div>
          </div>
        </div>

        <ul className="mt-4 space-y-1 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
          {result.reasons.map((reason, i) => (
            <li key={i}>• {reason}</li>
          ))}
        </ul>
      </section>

      {/* Pipeline Gates + Sandbox QC */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Cổng chặn điều phối (Pipeline Gates)
          </h3>
          <div className="mt-3 divide-y divide-[var(--border-hairline)]">
            {PIPELINE_STAGES.map(([code, name, status]) => (
              <div key={code} className="flex items-baseline justify-between gap-3 py-2.5 text-xs">
                <div>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">{code}</span>
                  <span className="text-[var(--text-secondary)]"> · {name}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-amber-400">{status}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Bằng chứng Sandbox QC 0-AI
            </h3>
            <span className="font-mono text-xs text-emerald-400 tabular-nums">
              {dataset.qc.passed}/{dataset.qc.total} PASS · {dataset.qc.state}
            </span>
          </div>
          <div className="mt-3 max-h-[220px] space-y-1.5 overflow-y-auto text-xs text-[var(--text-secondary)]">
            {dataset.qc.tests.map((t, idx) => (
              <div key={idx} className="flex items-baseline justify-between gap-2">
                <span className="truncate">{t.test}</span>
                <span
                  className={`shrink-0 font-mono text-[11px] ${
                    t.pass ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {t.pass ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
