import React, { useMemo, useState } from 'react';
import {
  formatTacticalPlanForChat,
  getRecordLanes,
  runTacticalAutoPlanner,
  type AiEraDataset,
  type AiEraRecord,
  type TacticalBudgetTier,
  type TacticalMissionType,
  type TacticalPlannerConstraints,
  type TacticalSensitivity,
  type TacticalUrgency,
} from '../../core/aiEraMatrix';

interface AiEraTacticalBattleTabProps {
  dataset: AiEraDataset;
  onInspectRecord: (record: AiEraRecord) => void;
  onJumpToLane: (laneId: string) => void;
  onSendPlanToChat: (title: string, content: string) => void;
  onNotify: (msg: string) => void;
}

const MISSION_OPTIONS: { value: TacticalMissionType; label: string }[] = [
  { value: 'research', label: 'Nghiên cứu' },
  { value: 'software', label: 'Lập trình' },
  { value: 'operations', label: 'Vận hành' },
  { value: 'media', label: 'Media' },
  { value: 'business', label: 'Kinh doanh' },
];

const BUDGET_OPTIONS: { value: TacticalBudgetTier; label: string }[] = [
  { value: 'zero_free_local', label: '0 đồng (Ưu tiên Free/Local)' },
  { value: 'saving', label: 'Tiết kiệm' },
  { value: 'max_quality', label: 'Tối đa chất lượng' },
];

const SENSITIVITY_OPTIONS: { value: TacticalSensitivity; label: string }[] = [
  { value: 'local_only', label: 'Nội bộ tuyệt đối (Chỉ Local/Ollama)' },
  { value: 'hybrid', label: 'Lai (Hybrid)' },
  { value: 'cloud_open', label: 'Cloud tự do' },
];

const URGENCY_OPTIONS: { value: TacticalUrgency; label: string }[] = [
  { value: 'standard', label: 'Tiêu chuẩn' },
  { value: 'urgent', label: 'Gấp (Ưu tiên độ trễ thấp, hạn mức rộng)' },
];

export const AiEraTacticalBattleTab: React.FC<AiEraTacticalBattleTabProps> = ({
  dataset,
  onInspectRecord,
  onJumpToLane,
  onSendPlanToChat,
  onNotify,
}) => {
  const [constraints, setConstraints] = useState<TacticalPlannerConstraints>({
    missionType: 'software',
    budget: 'zero_free_local',
    sensitivity: 'hybrid',
    urgency: 'standard',
  });

  const [manualPlaybookId, setManualPlaybookId] = useState<string>('software');
  const [manualSelections, setManualSelections] = useState<Record<string, string>>({});

  const autoPlan = useMemo(
    () => runTacticalAutoPlanner(dataset, constraints),
    [dataset, constraints],
  );

  const manualPlaybook = useMemo(
    () =>
      dataset.meta.playbooks.find((p) => p.id === manualPlaybookId) ||
      dataset.meta.playbooks[0],
    [dataset.meta.playbooks, manualPlaybookId],
  );

  const laneLabelMap = useMemo(
    () => new Map(dataset.meta.lanes.map((l) => [l.id, l.label])),
    [dataset.meta.lanes],
  );

  const laneCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of dataset.records) {
      for (const laneId of getRecordLanes(r)) {
        counts.set(laneId, (counts.get(laneId) || 0) + 1);
      }
    }
    return counts;
  }, [dataset.records]);

  const handleApplyAutoPlanToManual = () => {
    setManualPlaybookId(autoPlan.playbook.id);
    const next: Record<string, string> = {};
    for (const step of autoPlan.steps) {
      if (step.primary) {
        next[`${autoPlan.playbook.id}:${step.stepIndex}`] = step.primary.record.record_key;
      }
    }
    setManualSelections((prev) => ({ ...prev, ...next }));
    onNotify(
      `Đã áp dụng ${autoPlan.stepsCovered}/${autoPlan.steps.length} vị trí vào đội hình 4 bước (cờ HOLD giữ nguyên).`,
    );
  };

  const handleSendManualTeamToChat = () => {
    const lines = [
      `[AI ERA · Đội hình 4 bước thủ công — READ-ONLY / HOLD]`,
      `Kịch bản: ${manualPlaybook.title} (${manualPlaybook.outcome})`,
      '',
      ...manualPlaybook.steps.map(([stepTitle, laneId], idx) => {
        const key = manualSelections[`${manualPlaybook.id}:${idx + 1}`];
        const rec = dataset.records.find((r) => r.record_key === key);
        const laneName = laneLabelMap.get(laneId) || laneId;
        return `${idx + 1}. ${stepTitle} [${laneName}]: ${
          rec ? `${rec.name} (${rec.provider})` : 'CHƯA CHỌN (HOLD)'
        }`;
      }),
      '',
      'Kỷ luật GP-02/GP-07: Đội hình tham chiếu từ 406 hồ sơ tĩnh, chưa kết nối tài khoản thật.',
    ];
    onSendPlanToChat(`Đội hình ${manualPlaybook.title}`, lines.join('\n'));
  };

  return (
    <div data-testid="ai-era-battle-tab" className="space-y-8">
      {/* MODULE 1: AUTO-PLANNER THEO RANG BUOC */}
      <section
        aria-label="Auto-Planner theo ràng buộc"
        className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Live Tactical Plane · Module 01 · Thuần Frontend trên 406 thẻ
            </p>
            <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
              Auto-Planner theo ràng buộc
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="tactical-apply-plan-btn"
              onClick={handleApplyAutoPlanToManual}
              className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
            >
              Áp dụng vào đội hình 4 bước
            </button>
            <button
              type="button"
              data-testid="tactical-send-chat-btn"
              onClick={() =>
                onSendPlanToChat(
                  `Auto-Planner · ${autoPlan.playbook.title}`,
                  formatTacticalPlanForChat(autoPlan),
                )
              }
              className="min-h-[36px] bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Gửi đội hình sang Chat
            </button>
          </div>
        </div>

        {/* 4 Constraint Filters */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              1. Loại nhiệm vụ
            </span>
            <select
              data-testid="tactical-filter-mission"
              value={constraints.missionType}
              onChange={(e) =>
                setConstraints((c) => ({
                  ...c,
                  missionType: e.target.value as TacticalMissionType,
                }))
              }
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {MISSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              2. Ngân sách
            </span>
            <select
              data-testid="tactical-filter-budget"
              value={constraints.budget}
              onChange={(e) =>
                setConstraints((c) => ({
                  ...c,
                  budget: e.target.value as TacticalBudgetTier,
                }))
              }
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {BUDGET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              3. Độ nhạy dữ liệu
            </span>
            <select
              data-testid="tactical-filter-sensitivity"
              value={constraints.sensitivity}
              onChange={(e) =>
                setConstraints((c) => ({
                  ...c,
                  sensitivity: e.target.value as TacticalSensitivity,
                }))
              }
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {SENSITIVITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              4. Độ gấp
            </span>
            <select
              data-testid="tactical-filter-urgency"
              value={constraints.urgency}
              onChange={(e) =>
                setConstraints((c) => ({
                  ...c,
                  urgency: e.target.value as TacticalUrgency,
                }))
              }
              className="min-h-[38px] w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {URGENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Hard-Filter Audit Summary Strip */}
        <div
          data-testid="tactical-audit-strip"
          className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-[var(--border-hairline)] py-3 text-xs text-[var(--text-secondary)]"
        >
          <span>
            Tổng xét:{' '}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {autoPlan.totalEvaluated}
            </strong>
          </span>
          <span>
            Đạt lọc cứng:{' '}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {autoPlan.passedHardConstraints}
            </strong>
          </span>
          <span>
            Loại do độ nhạy:{' '}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {autoPlan.excludedBySensitivity}
            </strong>
          </span>
          <span>
            Loại do ngân sách:{' '}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {autoPlan.excludedByBudget}
            </strong>
          </span>
          <span>
            Phủ bước:{' '}
            <strong className="font-mono text-[var(--text-primary)] tabular-nums">
              {autoPlan.stepsCovered}/{autoPlan.steps.length}
            </strong>
          </span>
          <span className="font-mono text-amber-400">
            TRẠNG THÁI: {autoPlan.overallStatus}
          </span>
        </div>

        {/* 4-Step Recommended Lineup */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {autoPlan.steps.map((step) => (
            <div
              key={`${autoPlan.playbook.id}-${step.stepIndex}`}
              data-testid={`tactical-step-${step.stepIndex}`}
              className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xs text-[var(--text-muted)]">
                  Bước 0{step.stepIndex} · {step.laneLabel}
                </div>
                <div
                  className={`font-mono text-[11px] tabular-nums ${
                    step.primary ? 'text-amber-400' : 'text-rose-400'
                  }`}
                >
                  {step.primary
                    ? `HOLD · ${step.qualifiedCount} ứng viên`
                    : 'HOLD · 0 ứng viên đạt lọc cứng'}
                </div>
              </div>

              <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                {step.stepTitle}
              </h3>

              {step.primary ? (
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[var(--text-muted)]">Chính: </span>
                      <button
                        type="button"
                        onClick={() => onInspectRecord(step.primary!.record)}
                        className="font-semibold text-[var(--text-primary)] underline decoration-[var(--border-hairline)] underline-offset-4 hover:decoration-[var(--text-primary)]"
                      >
                        {step.primary.record.name}
                      </button>
                      <span className="text-[var(--text-muted)]">
                        {' '}
                        · {step.primary.record.provider}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {step.primary.localClass} · {step.primary.budgetClass}
                    </span>
                  </div>

                  {step.backup && (
                    <div className="text-[var(--text-secondary)]">
                      <span className="text-[var(--text-muted)]">Dự phòng: </span>
                      <button
                        type="button"
                        onClick={() => onInspectRecord(step.backup!.record)}
                        className="font-medium text-[var(--text-primary)] hover:underline"
                      >
                        {step.backup.record.name}
                      </button>
                      <span className="text-[var(--text-muted)]">
                        {' '}
                        · {step.backup.record.provider}
                      </span>
                    </div>
                  )}

                  <ul className="space-y-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--text-secondary)]">
                    {step.primary.evidenceSummary.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                    <li className="text-amber-400/90">• {step.primary.caveats[0]}</li>
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-rose-300">
                  {step.holdReason}
                </p>
              )}
            </div>
          ))}
        </div>

        <p className="mt-4 text-xs text-[var(--text-muted)]">{autoPlan.governanceNotice}</p>
      </section>

      {/* MANUAL 4-STEP PLAYBOOK TEAM BUILDER */}
      <section aria-label="Bộ ghép đội hình 4 bước thủ công" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Kịch bản nhiệm vụ &amp; Ghép đội hình thủ công 4 bước
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Đầu ra mục tiêu: {manualPlaybook.outcome}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSendManualTeamToChat}
            className="min-h-[34px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
          >
            Chuyển đội hình thủ công sang Chat
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {dataset.meta.playbooks.map((pb) => (
            <button
              key={pb.id}
              type="button"
              onClick={() => setManualPlaybookId(pb.id)}
              className={`min-h-[34px] border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                manualPlaybook.id === pb.id
                  ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                  : 'border-[var(--border-hairline)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {pb.title}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {manualPlaybook.steps.map(([stepTitle, laneId], idx) => {
            const slotKey = `${manualPlaybook.id}:${idx + 1}`;
            const candidates = dataset.records.filter((r) =>
              getRecordLanes(r).includes(laneId),
            );
            const selectedKey = manualSelections[slotKey] || '';
            return (
              <div
                key={slotKey}
                className="border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    Bước 0{idx + 1} · {laneLabelMap.get(laneId) || laneId}
                  </span>
                  <span className="font-mono tabular-nums">{candidates.length} thẻ</span>
                </div>
                <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                  {stepTitle}
                </div>
                <select
                  aria-label={`Chọn thẻ AI cho bước ${idx + 1}: ${stepTitle}`}
                  value={selectedKey}
                  onChange={(e) =>
                    setManualSelections((prev) => ({
                      ...prev,
                      [slotKey]: e.target.value,
                    }))
                  }
                  className="mt-2.5 min-h-[36px] w-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                >
                  <option value="">-- Chưa chọn (giữ cờ HOLD) --</option>
                  {candidates.map((c) => (
                    <option key={c.record_key} value={c.record_key}>
                      #{c.index} · {c.name} ({c.provider})
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </section>

      {/* 15-LANE MATRIX */}
      <section aria-label="Ma trận 15 dòng chuyên môn" className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Ma trận 15 dòng chuyên môn (bấm để lọc Kho thẻ AI)
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {dataset.meta.lanes.map((lane) => (
            <button
              key={lane.id}
              type="button"
              onClick={() => onJumpToLane(lane.id)}
              className="flex items-start justify-between gap-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {lane.label}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {lane.description}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {laneCounts.get(lane.id) || 0}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
