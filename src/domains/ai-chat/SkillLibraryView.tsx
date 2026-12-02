import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
  GraduationCap,
  Search,
  Settings,
  Shield,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { TeachTaskStudio } from './TeachTaskStudio';
import { SpecSkillTreeTab } from './SpecSkillTreeTab';
import type {
  AuditLog,
  PipelineRun,
  SkillGroupId,
} from '../../core/types';
import {
  CAPABILITY_GROUPS,
  deriveRuntimeCapabilityMatrix,
  resolveSkillCatalog,
  type ResolvedSkillCard,
  type RuntimeCapabilityItem,
  type RuntimeProbeSnapshot,
} from '../../core/workspaceV3';

interface SkillLibraryViewProps {
  runtime: RuntimeProbeSnapshot;
  auditLogs: AuditLog[];
  pipelineRuns: PipelineRun[];
  activeSkillId: string | null;
  activeProjectId?: string | null;
  openTeachNonce?: number;
  onActivateSkill: (skillId: string | null) => void;
  onJumpToWorkspace?: (pageId?: string) => void;
  onOpenSettings: () => void;
  onOpenNotebook: () => void;
  onNotify?: (msg: string) => void;
}

const RUNTIME_STATUS_STYLE: Record<RuntimeCapabilityItem['status'], string> = {
  ready: 'text-[var(--accent-primary)]',
  approval_required: 'text-[var(--accent-rust)]',
  unconfigured: 'text-[var(--text-muted)]',
  offline: 'text-red-500',
};

const READINESS_STYLE: Record<ResolvedSkillCard['readinessStatus'], string> = {
  ready: 'text-[var(--accent-primary)]',
  needs_config: 'text-[var(--accent-rust)]',
  offline_limited: 'text-red-500',
};

export const SkillLibraryView: React.FC<SkillLibraryViewProps> = ({
  runtime,
  auditLogs,
  pipelineRuns,
  activeSkillId,
  activeProjectId = null,
  openTeachNonce = 0,
  onActivateSkill,
  onJumpToWorkspace,
  onOpenSettings,
  onOpenNotebook,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'skills' | 'skill_tree' | 'runtime' | 'teach'>('skills');
  const [selectedGroup, setSelectedGroup] = useState<SkillGroupId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (openTeachNonce > 0) {
      setActiveTab('teach');
    }
  }, [openTeachNonce]);

  const skills = useMemo(
    () => resolveSkillCatalog(runtime, auditLogs, pipelineRuns),
    [runtime, auditLogs, pipelineRuns],
  );

  const runtimeMatrix = useMemo(
    () => deriveRuntimeCapabilityMatrix(runtime),
    [runtime],
  );

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (selectedGroup !== 'all' && s.groupId !== selectedGroup) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.purpose.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
      );
    });
  }, [skills, selectedGroup, query]);

  const toggleExpand = (id: string) => {
    setExpandedCardIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      data-testid="skill-library-view"
      className="h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <div className="mx-auto max-w-5xl px-6 py-8 md:px-10">
        {/* Editorial Header */}
        <header className="border-b border-[var(--border-hairline)] pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-rust)]">
                RON-SHO E2E A2A · 7 nhóm năng lực
              </div>
              <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)] md:text-3xl">
                Thư viện Kỹ năng và Năng lực Runtime
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                Kỹ năng được nạp lười theo đúng nhu cầu — không nhồi đồng loạt vào mọi cuộc trò chuyện.
                Mọi trạng thái sẵn sàng phản ánh đúng runtime thật và phân biệt rõ Định nghĩa kỹ năng
                với Quyền thực thi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="skill-header-teach-btn"
                onClick={() => setActiveTab('teach')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Dạy AI một công việc</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Cấu hình Runtime</span>
              </button>
            </div>
          </div>

          {/* Primary Tabs */}
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <button
              type="button"
              data-testid="skill-tab-catalog"
              onClick={() => setActiveTab('skills')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'skills'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.75} />
              <span>Kỹ năng 01–07</span>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {skills.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="skill-tab-tree"
              onClick={() => setActiveTab('skill_tree')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'skill_tree'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GitBranch className="h-4 w-4" strokeWidth={1.75} />
              <span>Cây Kỹ năng (L1–L5) &amp; Fail/Win</span>
            </button>

            <button
              type="button"
              data-testid="skill-tab-teach"
              onClick={() => setActiveTab('teach')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'teach'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GraduationCap className="h-4 w-4" strokeWidth={1.75} />
              <span>Dạy AI (Teach Mode)</span>
            </button>

            <button
              type="button"
              data-testid="skill-tab-runtime"
              onClick={() => setActiveTab('runtime')}
              className={`inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'runtime'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Cpu className="h-4 w-4" strokeWidth={1.75} />
              <span>Ma trận Runtime & Tích hợp</span>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {runtimeMatrix.length}
              </span>
            </button>
          </div>
        </header>

        {/* TAB 1: Skill Catalog (01-07) */}
        {activeTab === 'skills' && (
          <section className="mt-6 space-y-5">
            {/* Filter Controls */}
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedGroup('all')}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedGroup === 'all'
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Tất cả (01–07)
                </button>
                {CAPABILITY_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroup(g.id)}
                    title={g.summary}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedGroup === g.id
                        ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="font-mono">{g.code}</span> · {g.name}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-64">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm kỹ năng hoặc từ khóa…"
                  aria-label="Tìm kiếm trong thư viện kỹ năng"
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            {/* Skill Cards Grid */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredSkills.map((skill) => {
                const isActive = activeSkillId === skill.id;
                const isExpanded = Boolean(expandedCardIds[skill.id]);

                return (
                  <article
                    key={skill.id}
                    data-testid={`skill-card-${skill.id}`}
                    className={`flex flex-col justify-between rounded-xl border bg-[var(--bg-elevated)] p-5 transition-colors ${
                      isActive
                        ? 'border-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Top Meta Line (zero-pill typography, wrap-safe) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px]">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[var(--text-muted)]">
                            <span className="font-semibold text-[var(--accent-rust)]">
                              {skill.groupName}
                            </span>
                            <span>·</span>
                            <span>v{skill.version}</span>
                            <span>·</span>
                            <span>Bằng chứng: {skill.evidenceStatus}</span>
                          </div>

                          <span
                            className={`font-medium ${READINESS_STYLE[skill.readinessStatus]}`}
                          >
                            {skill.readinessLabel}
                          </span>
                        </div>

                        <h2 className="font-editorial text-lg font-semibold leading-snug text-[var(--text-primary)]">
                          {skill.name}
                        </h2>
                      </div>

                      {/* Purpose & Demand */}
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {skill.purpose}
                      </p>

                      <dl className="grid grid-cols-1 gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs">
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            Nhu cầu & Điểm kích hoạt
                          </dt>
                          <dd className="mt-0.5 text-[var(--text-primary)]">
                            {skill.demandAndTrigger}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            Đầu ra kỳ vọng
                          </dt>
                          <dd className="mt-0.5 text-[var(--text-primary)]">
                            {skill.expectedOutput}
                          </dd>
                        </div>
                      </dl>

                      {/* Progressive Disclosure for Full 12-Field Contract */}
                      {isExpanded && (
                        <dl className="space-y-2 border-t border-[var(--border-hairline)] pt-3 text-xs">
                          <div>
                            <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Đầu vào bắt buộc
                            </dt>
                            <dd className="mt-0.5 text-[var(--text-secondary)]">
                              {skill.requiredInputs.join(' · ')}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Phương pháp chuyên gia
                            </dt>
                            <dd className="mt-0.5 text-[var(--text-secondary)]">
                              {skill.expertMethodology}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Công cụ & Runtime
                            </dt>
                            <dd className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                              {skill.toolsAndRuntime.join(', ')}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Tương thích môi trường
                            </dt>
                            <dd className="mt-0.5 text-[var(--text-secondary)]">
                              {skill.compatibility}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              Quyền hạn & Giới hạn trung thực
                            </dt>
                            <dd className="mt-0.5 text-[var(--text-secondary)]">
                              <span className="font-medium text-[var(--text-primary)]">Quyền:</span>{' '}
                              {skill.permissions}.{' '}
                              <span className="font-medium text-[var(--text-primary)]">Giới hạn:</span>{' '}
                              {skill.limitations}
                            </dd>
                          </div>
                        </dl>
                      )}
                    </div>

                    {/* Card Footer Actions */}
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                      <button
                        type="button"
                        onClick={() => toggleExpand(skill.id)}
                        className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Thu gọn hồ sơ</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Chi tiết hợp đồng (12 mục)</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid={`activate-skill-${skill.id}`}
                        onClick={() => onActivateSkill(isActive ? null : skill.id)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'border border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25'
                            : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:opacity-90'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Đang bật · Gỡ</span>
                          </>
                        ) : (
                          <span>Kích hoạt trong Co-Pilot</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: Honest Runtime & Integration Availability Matrix */}
        {activeTab === 'runtime' && (
          <section data-testid="runtime-capability-matrix" className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-xs text-[var(--text-secondary)]">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
              <p className="leading-relaxed">
                Bảng dưới đây phản ánh trạng thái vận hành thực tế của môi trường hiện tại. Hệ thống
                không hiển thị giả trạng thái sẵn sàng cho các dịch vụ chưa kết nối và luôn giữ cổng
                phê duyệt của con người đối với hành động ra ngoài trình duyệt.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              {runtimeMatrix.map((item) => (
                <div
                  key={item.id}
                  data-testid={`runtime-row-${item.id}`}
                  className="grid grid-cols-1 gap-3 px-4 py-4 md:grid-cols-12 md:items-start"
                >
                  <div className="md:col-span-4">
                    <div className="flex items-center gap-2">
                      <Wrench className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.capability}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px]">
                      <span className={`font-semibold ${RUNTIME_STATUS_STYLE[item.status]}`}>
                        {item.statusLabel}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)]">{item.executionSurface}</span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs md:col-span-5">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Hành động hỗ trợ:{' '}
                      </span>
                      <span className="text-[var(--text-secondary)]">{item.supportedActions}</span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Quyền yêu cầu:{' '}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {item.requiredPermission}
                      </span>
                    </div>
                    <div className="flex items-start gap-1 text-[var(--text-muted)]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{item.limitation}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-start justify-between gap-2 md:col-span-3 md:items-end">
                    <p className="text-[11px] text-[var(--text-muted)] md:text-right">
                      {item.recoveryAction}
                    </p>
                    <button
                      type="button"
                      onClick={item.id === 'cap_notebook' ? onOpenNotebook : onOpenSettings}
                      className="inline-flex h-8 items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      {item.id === 'cap_notebook' ? 'Mở Notebook' : 'Mở Cài đặt'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 2B: Spec Skill Tree (4 Pillars L1-L5) & Fail/Win Ledger */}
        {activeTab === 'skill_tree' && (
          <SpecSkillTreeTab onNotify={(msg) => onNotify?.(msg)} />
        )}

        {/* TAB 3: Teach a Task & Capability Learning v0.4 */}
        {activeTab === 'teach' && (
          <TeachTaskStudio
            activeProjectId={activeProjectId}
            onJumpToWorkspace={(pageId) => onJumpToWorkspace?.(pageId)}
            onNotify={(msg) => onNotify?.(msg)}
          />
        )}
      </div>
    </div>
  );
};
