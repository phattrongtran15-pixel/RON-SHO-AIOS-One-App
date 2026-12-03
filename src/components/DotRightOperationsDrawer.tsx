import React, { useMemo, useState } from 'react';
import { Clock, Laptop, Plus, Server, ShieldCheck, X } from 'lucide-react';
import {
  DEFAULT_SIGNAL_OVER_NOISE_POLICY,
  filterDotActivities,
  getUserDeviceStatusMeta,
  type DotActivityFilter,
  type DotActivityItem,
  type DotEnvironmentAwareness,
  type UserDeviceAccessState,
} from '../core/dotOperations';

interface DotRightOperationsDrawerProps {
  open: boolean;
  onClose: () => void;
  activities: DotActivityItem[];
  selectedActivityId: string | null;
  onSelectActivity: (item: DotActivityItem) => void;
  onCreateRecurringSchedule: (title: string, scheduleLabel: string) => void;
  envAwareness: DotEnvironmentAwareness;
  onChangeDeviceState: (nextState: UserDeviceAccessState) => void;
}

const STATUS_BADGE_MAP: Record<
  DotActivityItem['status'],
  { label: string; textClass: string; badgeClass: string }
> = {
  completed: {
    label: 'Đã hoàn thành',
    textClass: 'text-neutral-300',
    badgeClass: 'border-neutral-600/60 bg-neutral-800/80 text-neutral-200',
  },
  needs_info: {
    label: 'Cần thông tin',
    textClass: 'text-amber-400',
    badgeClass: 'border-amber-500/45 bg-amber-950/60 text-amber-300',
  },
  monitoring: {
    label: 'Đang theo dõi',
    textClass: 'text-sky-400',
    badgeClass: 'border-sky-500/40 bg-sky-950/60 text-sky-300',
  },
};

export const DotRightOperationsDrawer: React.FC<DotRightOperationsDrawerProps> = ({
  open,
  onClose,
  activities,
  selectedActivityId,
  onSelectActivity,
  onCreateRecurringSchedule,
  envAwareness,
  onChangeDeviceState,
}) => {
  const [activeTab, setActiveTab] = useState<'activities' | 'devices'>('activities');
  const [statusFilter, setStatusFilter] = useState<DotActivityFilter>('all');
  const [scheduleFormOpen, setScheduleFormOpen] = useState(false);
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleCadence, setScheduleCadence] = useState('Thứ Tư · 09:00 VN');

  const filteredActivities = useMemo(
    () => filterDotActivities(activities, statusFilter),
    [activities, statusFilter],
  );

  const todayItems = useMemo(
    () => filteredActivities.filter((a) => a.group === 'today'),
    [filteredActivities],
  );
  const recurringItems = useMemo(
    () => filteredActivities.filter((a) => a.group === 'recurring'),
    [filteredActivities],
  );

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) ?? null,
    [activities, selectedActivityId],
  );

  if (!open) return null;

  const deviceMeta = getUserDeviceStatusMeta(envAwareness.userDevice.accessState);
  const dotPct = Math.min(
    100,
    Math.round((envAwareness.quota.dotDirectUsed / Math.max(1, envAwareness.quota.dotDirectLimit)) * 100),
  );

  const handleSubmitSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRecurringSchedule(
      scheduleTitle.trim() || 'Rà soát mốc vận hành & kiểm tra cấu trúc chỉ-đọc',
      scheduleCadence.trim() || 'Thứ Tư · 09:00 VN',
    );
    setScheduleTitle('');
    setScheduleFormOpen(false);
  };

  return (
    <aside
      data-testid="dot-right-operations-drawer"
      aria-label="Ngăn kéo Hoạt động và Thiết bị Trợ lý Dot"
      className="flex h-full w-full shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[#111318] text-[var(--text-primary)] lg:w-[340px] xl:w-[368px]"
    >
      {/* Top Tabs: Hoạt động | Thiết bị & Kết nối */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-2.5">
        <div
          role="tablist"
          aria-label="Chuyển đổi cột phải Trợ lý Dot"
          className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[#181b22] p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            data-testid="dot-drawer-tab-activities"
            aria-selected={activeTab === 'activities'}
            onClick={() => setActiveTab('activities')}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              activeTab === 'activities'
                ? 'bg-[#262b36] text-white'
                : 'text-[var(--text-secondary)] hover:text-white'
            }`}
          >
            Hoạt động ({activities.length})
          </button>
          <button
            type="button"
            role="tab"
            data-testid="dot-drawer-tab-devices"
            aria-selected={activeTab === 'devices'}
            onClick={() => setActiveTab('devices')}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              activeTab === 'devices'
                ? 'bg-[#262b36] text-white'
                : 'text-[var(--text-secondary)] hover:text-white'
            }`}
          >
            Thiết bị &amp; Kết nối
          </button>
        </div>

        <button
          type="button"
          data-testid="dot-drawer-close-btn"
          onClick={onClose}
          aria-label="Đóng ngăn kéo Hoạt động"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Drawer Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
        {activeTab === 'activities' ? (
          <div className="space-y-4">
            {/* Status Filter Strip */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái hoạt động">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'needs_info', label: 'Cần thông tin' },
                  { id: 'monitoring', label: 'Đang theo dõi' },
                  { id: 'completed', label: 'Đã hoàn thành' },
                ] as Array<{ id: DotActivityFilter; label: string }>
              ).map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`dot-activity-filter-${f.id}`}
                    aria-pressed={active}
                    onClick={() => setStatusFilter(f.id)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? f.id === 'needs_info'
                          ? 'border-amber-400/60 bg-amber-950/70 text-amber-300'
                          : 'border-white/30 bg-white/12 text-white'
                        : 'border-[var(--border-hairline)] bg-[#161920] text-[var(--text-secondary)] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* Today Group */}
            {todayItems.length > 0 && (
              <section className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Hôm nay
                </div>
                <div className="space-y-2">
                  {todayItems.map((item) => {
                    const st = STATUS_BADGE_MAP[item.status];
                    const selected = selectedActivityId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`dot-activity-item-${item.id}`}
                        onClick={() => onSelectActivity(item)}
                        className={`block w-full rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-white/40 bg-[#1c212c]'
                            : 'border-[var(--border-hairline)] bg-[#161920] hover:border-[var(--border-strong)] hover:bg-[#1a1e28]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug text-white">
                            {item.title}
                          </div>
                          {item.isScheduled && (
                            <Clock
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                              aria-label="Tác vụ theo lịch"
                            />
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className={`font-semibold ${st.textClass}`}>{st.label}</span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                            {item.lastRunLabel}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                          {item.note}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Recurring Group */}
            {recurringItems.length > 0 && (
              <section className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Định kỳ (Signal-over-Noise)
                </div>
                <div className="space-y-2">
                  {recurringItems.map((item) => {
                    const st = STATUS_BADGE_MAP[item.status];
                    const selected = selectedActivityId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`dot-activity-item-${item.id}`}
                        onClick={() => onSelectActivity(item)}
                        className={`block w-full rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-white/40 bg-[#1c212c]'
                            : 'border-[var(--border-hairline)] bg-[#161920] hover:border-[var(--border-strong)] hover:bg-[#1a1e28]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug text-white">
                            {item.title}
                          </div>
                          <Clock
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400"
                            aria-label="Tác vụ định kỳ"
                          />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className={`font-semibold ${st.textClass}`}>{st.label}</span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                            {item.scheduleLabel || item.lastRunLabel}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                          {item.note}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {filteredActivities.length === 0 && (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
                Không có mục hoạt động nào khớp bộ lọc hiện tại.
              </div>
            )}

            {/* Selected Activity Evidence Inspector */}
            {selectedActivity && (
              <div
                data-testid="dot-activity-evidence-card"
                className="rounded-xl border border-[var(--border-strong)] bg-[#171b24] p-3 text-xs"
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Chi tiết bằng chứng
                </div>
                <div className="mt-1 font-semibold text-white">{selectedActivity.title}</div>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
                  {selectedActivity.evidenceDetail}
                </p>
              </div>
            )}

            {/* Signal-over-Noise Recurring Schedule Creator */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[#151821] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-white">Tạo lịch rà soát định kỳ</div>
                <button
                  type="button"
                  data-testid="dot-open-schedule-form-btn"
                  onClick={() => setScheduleFormOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-white/10"
                >
                  <Plus className="h-3 w-3" />
                  <span>{scheduleFormOpen ? 'Đóng' : 'Tạo lịch'}</span>
                </button>
              </div>

              {/* 3 Always-On Signal-over-Noise Policy Gates */}
              <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                <li className="flex items-start gap-1.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>
                    {DEFAULT_SIGNAL_OVER_NOISE_POLICY.onlyNotifyOnNewEvidenceOrBlocker
                      ? 'Chỉ báo khi có bằng chứng mới, blocker mở hoặc đề xuất đo được.'
                      : ''}
                  </span>
                </li>
                <li className="flex items-start gap-1.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Chế độ mặc định: Chỉ đọc &amp; kiểm tra cấu trúc (Read-only).</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>Bắt buộc chờ anh Ron duyệt trước mọi hành động ghi/xóa.</span>
                </li>
              </ul>

              {scheduleFormOpen && (
                <form
                  onSubmit={handleSubmitSchedule}
                  data-testid="dot-recurring-schedule-form"
                  className="mt-3 space-y-2 border-t border-[var(--border-hairline)] pt-2.5"
                >
                  <input
                    type="text"
                    data-testid="dot-schedule-title-input"
                    value={scheduleTitle}
                    onChange={(e) => setScheduleTitle(e.target.value)}
                    placeholder="Tên lịch (VD: Rà soát cấu hình Disk Sentinel)…"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#0f1117] px-2.5 py-1.5 text-xs text-white placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <input
                    type="text"
                    data-testid="dot-schedule-cadence-input"
                    value={scheduleCadence}
                    onChange={(e) => setScheduleCadence(e.target.value)}
                    placeholder="Chu kỳ (VD: Thứ Tư · 09:00 VN)…"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#0f1117] px-2.5 py-1.5 text-xs text-white placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="dot-schedule-submit-btn"
                    className="w-full rounded-lg bg-[var(--btn-primary-bg)] py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90"
                  >
                    Kích hoạt lịch Read-only
                  </button>
                </form>
              )}
            </section>
          </div>
        ) : (
          /* Tab 2: Thiết bị & Kết nối (Sandbox vs User Device Awareness + Quota) */
          <div className="space-y-4" data-testid="dot-devices-panel">
            {/* Layer 1: Assistant Cloud/Sandbox */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[#161920] p-3.5 text-xs">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Môi trường Trợ lý (Cloud / Sandbox)
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Server className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="truncate font-semibold text-white">
                    {envAwareness.assistantSandbox.name}
                  </span>
                </div>
                <span className="shrink-0 rounded border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  {envAwareness.assistantSandbox.statusLabel}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Tách biệt hoàn toàn khỏi máy thật của bạn; dùng để phân tích tài liệu, đối chiếu lịch sử và tổng hợp báo cáo.
              </p>
            </section>

            {/* Layer 2: User Real Device (LAPTOP-RON-SPACE) */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[#161920] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Thiết bị của người dùng
                </span>
                <span
                  data-testid="dot-device-status-tag"
                  className={`font-mono text-[10px] font-semibold ${deviceMeta.textColorClass}`}
                >
                  {deviceMeta.shortTag}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Laptop className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                  <span className="truncate font-mono text-xs font-semibold text-white">
                    {envAwareness.userDevice.deviceName}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${deviceMeta.dotColorClass}`} />
                  <span
                    data-testid="dot-device-status-label"
                    className={`text-[11px] font-medium ${deviceMeta.textColorClass}`}
                  >
                    {deviceMeta.label}
                  </span>
                </div>
              </div>

              <p className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[#101218] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {deviceMeta.limitationNote}
              </p>

              {/* Quick State Simulator for Testing Offline / No-Access / Read-only */}
              <div className="mt-3 space-y-1.5">
                <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                  Chuyển nhanh trạng thái kiểm thử GP-02:
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { id: 'readonly_connected', label: 'Đang kết nối chỉ-đọc (Read-only)' },
                      { id: 'no_access', label: 'Không có quyền truy cập' },
                      { id: 'offline', label: 'Offline (Ngắt kết nối)' },
                    ] as Array<{ id: UserDeviceAccessState; label: string }>
                  ).map((opt) => {
                    const active = envAwareness.userDevice.accessState === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`dot-device-state-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => onChangeDeviceState(opt.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] font-medium transition-colors ${
                          active
                            ? 'border-white/45 bg-white/12 text-white'
                            : 'border-[var(--border-hairline)] bg-[#101218] text-[var(--text-secondary)] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Quota Meter Separating Direct Dot vs Worker Pool / Local PC Agent */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[#161920] p-3.5 text-xs">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Hạn mức vận hành tách lớp
              </div>
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--text-secondary)]">Lượt chạy trực tiếp trong Dot</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {envAwareness.quota.dotDirectUsed}/{envAwareness.quota.dotDirectLimit}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-sky-400"
                    style={{ width: `${dotPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1.5">
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[#101218] p-2">
                    <div className="text-[10px] text-[var(--text-muted)]">Đẩy sang Worker Pool</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-white tabular-nums">
                      {envAwareness.quota.workerPoolTasks} tác vụ
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[#101218] p-2">
                    <div className="text-[10px] text-[var(--text-muted)]">Local PC Agent</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-white tabular-nums">
                      {envAwareness.quota.localPcAgentTasks} tác vụ
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
