import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { createId, db } from '../../core/db';
import {
  AUTONOMY_LEVEL_LABELS,
  createFailLedgerEntry,
  createWinLedgerEntry,
  DIFFICULTY_WEIGHTS,
  hydrateSkillTreeWithLedger,
  PILLAR_METADATA,
  type DifficultyTier,
  type RonShoPillarId,
} from '../../core/experienceSkillTree';

interface SpecSkillTreeTabProps {
  onNotify?: (msg: string) => void;
}

export const SpecSkillTreeTab: React.FC<SpecSkillTreeTabProps> = ({ onNotify }) => {
  const rawNodes = useLiveQuery(() => db.skill_tree_nodes.toArray(), []) || [];
  const ledger =
    useLiveQuery(() => db.experience_ledger.orderBy('createdAt').reverse().toArray(), []) || [];

  const [selectedPillar, setSelectedPillar] = useState<RonShoPillarId | 'ALL'>('ALL');
  const [logKind, setLogKind] = useState<'win' | 'fail'>('win');
  const [skillId, setSkillId] = useState('bridge_guard_exec');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('D3');
  const [actionText, setActionText] = useState('');
  const [detailText, setDetailText] = useState('');
  const [busy, setBusy] = useState(false);

  const hydratedNodes = useMemo(
    () => hydrateSkillTreeWithLedger(rawNodes, ledger),
    [rawNodes, ledger],
  );

  const visibleNodes = useMemo(
    () =>
      selectedPillar === 'ALL'
        ? hydratedNodes
        : hydratedNodes.filter((n) => n.pillar === selectedPillar),
    [hydratedNodes, selectedPillar],
  );

  const handleRecordExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionText.trim()) return;
    setBusy(true);
    try {
      const targetNode = hydratedNodes.find((n) => n.skill_id === skillId) || hydratedNodes[0];
      const pillar: RonShoPillarId = targetNode?.pillar ?? 'CORE_INFRA';
      if (logKind === 'win') {
        const entry = await createWinLedgerEntry({
          id: createId('exp_win'),
          pillar,
          difficulty_tier: difficulty,
          skill_id: targetNode?.skill_id ?? skillId,
          action: actionText.trim(),
          speed_gain: 'Kiểm chứng tự động nhanh',
          proven_success_path: detailText.trim() || 'Quy trình đã kiểm chứng thực tế',
          verification_oracle: 'unit-test + browser-check PASS',
          evidence_ref: `ledger:${Date.now()}`,
        });
        await db.experience_ledger.put(entry);
        onNotify?.(`Đã ghi nhận WIN (${difficulty}) kèm chữ ký SHA-256 vào Sổ Kinh nghiệm.`);
      } else {
        const entry = await createFailLedgerEntry({
          id: createId('exp_fail'),
          pillar,
          difficulty_tier: difficulty,
          skill_id: targetNode?.skill_id ?? skillId,
          failure_class: 'RUNTIME_REGRESSION',
          operation: targetNode?.skill_id ?? skillId,
          action: actionText.trim(),
          error: detailText.trim() || 'Lỗi phát hiện trong quá trình vận hành',
          fix_level: 2,
          root_cause: detailText.trim() || 'Cần nâng cấp thành quy tắc GDPL để không tái diễn',
        });
        await db.experience_ledger.put(entry);
        onNotify?.(`Đã ghi nhận FAIL (${difficulty}) kèm chữ ký SHA-256 — sẵn sàng nâng cấp lên GDPL.`);
      }
      setActionText('');
      setDetailText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 space-y-6" data-testid="spec-skill-tree-panel">
      {/* 4 Pillar Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedPillar('ALL')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            selectedPillar === 'ALL'
              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          Tất cả 4 Trụ cột ({hydratedNodes.length})
        </button>
        {(Object.keys(PILLAR_METADATA) as RonShoPillarId[]).map((pid) => (
          <button
            key={pid}
            type="button"
            onClick={() => setSelectedPillar(pid)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedPillar === pid
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            {PILLAR_METADATA[pid].labelVi}
          </button>
        ))}
      </div>

      {/* Spec Skill Tree Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visibleNodes.map((node) => {
          const levelPct = Math.min(100, node.level * 20);
          return (
            <div
              key={node.id}
              data-testid={`skill-tree-node-${node.skill_id}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[10.5px] text-[var(--accent-rust)]">
                    {node.pillar} · Độ khó {node.difficulty_tier} (×
                    {DIFFICULTY_WEIGHTS[node.difficulty_tier]})
                  </div>
                  <h3 className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                    {node.title}
                  </h3>
                </div>
                <span className="shrink-0 rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                  {AUTONOMY_LEVEL_LABELS[node.level]}
                </span>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">{node.description}</p>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <TrendingUp className="h-3 w-3 text-emerald-400" />
                    WIN: <strong className="text-emerald-400">{node.wins}</strong> · FAIL:{' '}
                    <strong className="text-amber-400">{node.fails}</strong>
                  </span>
                  <span>Trọng số tích lũy: {node.weightedPoints}đ</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                    style={{ width: `${levelPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{node.nextLevelCriteria}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Record Fail / Win Ledger Entry */}
      <form
        onSubmit={handleRecordExperience}
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-4 space-y-3"
        data-testid="experience-ledger-form"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Award className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>Ghi nhận Kinh nghiệm Thực chiến (Fail / Win SHA-256 Ledger)</span>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLogKind('win')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                logKind === 'win' ? 'bg-emerald-500/20 text-emerald-400' : 'text-[var(--text-muted)]'
              }`}
            >
              WIN (Thành công)
            </button>
            <button
              type="button"
              onClick={() => setLogKind('fail')}
              className={`rounded-md px-2.5 py-1 font-medium ${
                logKind === 'fail' ? 'bg-amber-500/20 text-amber-300' : 'text-[var(--text-muted)]'
              }`}
            >
              FAIL (Bài học lỗi)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={skillId}
            onChange={(e) => setSkillId(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            {hydratedNodes.map((n) => (
              <option key={n.skill_id} value={n.skill_id}>
                {n.title}
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as DifficultyTier)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            {(['D1', 'D2', 'D3', 'D4', 'D5'] as DifficultyTier[]).map((d) => (
              <option key={d} value={d}>
                Độ khó {d} (Trọng số ×{DIFFICULTY_WEIGHTS[d]})
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={actionText}
            onChange={(e) => setActionText(e.target.value)}
            placeholder={
              logKind === 'win'
                ? 'Mô tả thao tác đạt chuẩn...'
                : 'Mô tả lỗi phát sinh cần rút kinh nghiệm...'
            }
            data-testid="experience-action-input"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={detailText}
            onChange={(e) => setDetailText(e.target.value)}
            placeholder={
              logKind === 'win'
                ? 'Đường dẫn thành công / Bằng chứng kiểm chứng...'
                : 'Nguyên nhân gốc (Root cause) để tổng quát hóa lên GDPL...'
            }
            className="flex-1 min-w-[200px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="experience-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Lưu sổ SHA-256
          </button>
        </div>
      </form>

      {/* Recent Fail + Win Ledger Entries */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Nhật ký Kinh nghiệm Fail + Win gần đây ({ledger.length})
        </h3>
        <div className="space-y-2">
          {ledger.slice(0, 8).map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 px-3.5 py-2.5 text-xs"
            >
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  {item.kind === 'win' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  )}
                  <span>{item.action}</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {item.kind === 'win' ? item.proven_success_path : item.root_cause}
                </div>
              </div>
              <div className="shrink-0 text-right font-mono text-[10.5px] text-[var(--text-muted)]">
                <div>
                  {item.pillar} · {item.difficulty_tier}
                </div>
                <div>sha256:{item.signature.slice(0, 10)}…</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
