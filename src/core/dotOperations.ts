export interface DotHighlightCard {
  id: string;
  createdAt: number;
  timeLabel: string;
  isNewDivider?: boolean;
  recommendationBold: string;
  evidenceSummary: string;
  evidenceRefLabel: string;
  evidenceRefPath: string;
  transparentLimits: string;
  gp07SafetyStatement: string;
  linkedActivityId?: string;
}

export type DotActivityStatus = 'completed' | 'needs_info' | 'monitoring';
export type DotActivityFilter = 'all' | DotActivityStatus;

export interface DotActivityItem {
  id: string;
  title: string;
  group: 'today' | 'recurring';
  isScheduled: boolean;
  scheduleLabel?: string;
  lastRunLabel: string;
  status: DotActivityStatus;
  note: string;
  evidenceDetail: string;
  linkedHighlightId?: string;
}

export type UserDeviceAccessState = 'readonly_connected' | 'no_access' | 'offline';

export interface DotEnvironmentAwareness {
  assistantSandbox: {
    name: string;
    statusLabel: string;
    ready: boolean;
  };
  userDevice: {
    deviceName: string;
    accessState: UserDeviceAccessState;
    lastCheckedLabel: string;
  };
  quota: {
    dotDirectUsed: number;
    dotDirectLimit: number;
    workerPoolTasks: number;
    localPcAgentTasks: number;
  };
}

export interface SignalOverNoisePolicy {
  onlyNotifyOnNewEvidenceOrBlocker: true;
  readOnlyStructuralMode: true;
  requireHumanApprovalBeforeWrite: true;
}

export const DEFAULT_SIGNAL_OVER_NOISE_POLICY: SignalOverNoisePolicy = {
  onlyNotifyOnNewEvidenceOrBlocker: true,
  readOnlyStructuralMode: true,
  requireHumanApprovalBeforeWrite: true,
};

export function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getUserDeviceStatusMeta(state: UserDeviceAccessState): {
  label: string;
  shortTag: string;
  dotColorClass: string;
  textColorClass: string;
  limitationNote: string;
} {
  if (state === 'readonly_connected') {
    return {
      label: 'Đang kết nối chỉ-đọc',
      shortTag: 'READ-ONLY',
      dotColorClass: 'bg-emerald-400',
      textColorClass: 'text-emerald-400',
      limitationNote: 'Đã kết nối ở chế độ chỉ-đọc (Read-only); mọi thao tác ghi/xóa đều chờ anh Ron duyệt.',
    };
  }
  if (state === 'no_access') {
    return {
      label: 'Không có quyền truy cập',
      shortTag: 'NO ACCESS',
      dotColorClass: 'bg-amber-400',
      textColorClass: 'text-amber-400',
      limitationNote: 'Thiết bị hiện diện nhưng chưa cấp quyền đọc cấu hình hệ thống (GP-02: không suy đoán trạng thái đĩa/lịch).',
    };
  }
  return {
    label: 'Offline',
    shortTag: 'OFFLINE',
    dotColorClass: 'bg-neutral-500',
    textColorClass: 'text-neutral-400',
    limitationNote: 'LAPTOP-RON-SPACE đang offline nên chưa thể xác minh cấu hình lịch Windows hay dung lượng ổ đĩa thực tế.',
  };
}

export function createInitialDotHighlights(): DotHighlightCard[] {
  const now = Date.now();
  return [
    {
      id: 'hl_disk_sentinel_initial',
      createdAt: now - 1000 * 60 * 12,
      timeLabel: 'Hôm nay 18:18',
      isNewDivider: true,
      recommendationBold:
        'Anh Ron nên để Disk Sentinel ở chế độ chỉ kiểm tra (--mode check) trước khi cho chạy tự động.',
      evidenceSummary:
        'Đã đọc mã nguồn trên kho lưu trữ: nếu không chỉ định tham số chế độ, script mặc định dọn thật khi ổ C còn dưới 25 GB và có thể làm trống Thùng rác hoặc xóa trình duyệt Playwright.',
      evidenceRefLabel: 'Mã Disk Sentinel · Ảnh chụp 08:07 VN (ổ C còn 3,67 GB)',
      evidenceRefPath: 'scripts/RON_SHO_Disk_Sentinel_AutoHygiene.ps1',
      transparentLimits:
        'Ảnh chụp lúc 08:07 giờ VN là trước commit mới nhất. Chưa đọc được cấu hình lịch Windows nên chưa biết tác vụ đã bật hay đã dọn gì trên máy thật.',
      gp07SafetyStatement:
        'Chưa tự thay đổi gì trên máy · Không chạm production · Không tự ACCEPT (GP-07).',
      linkedActivityId: 'act_disk_sentinel',
    },
  ];
}

export function createInitialDotActivities(): DotActivityItem[] {
  return [
    {
      id: 'act_disk_sentinel',
      title: 'Đọc lại cấu hình Disk Sentinel trên LAPTOP-RON-SPACE',
      group: 'today',
      isScheduled: true,
      scheduleLabel: '19:18 VN',
      lastRunLabel: '19:18 VN',
      status: 'completed',
      note: 'Đã thử lúc 19:18 giờ VN; laptop offline nên chưa xác minh được Actions của lịch Windows.',
      evidenceDetail:
        'Nguồn đã kiểm: scripts/RON_SHO_Disk_Sentinel_AutoHygiene.ps1. Giới hạn: thiết bị LAPTOP-RON-SPACE chưa online lúc quét nên giữ nguyên trạng thái chưa xác minh.',
      linkedHighlightId: 'hl_disk_sentinel_initial',
    },
    {
      id: 'act_ronsho_ops_review',
      title: 'Hoàn thiện vận hành RON-SHO',
      group: 'today',
      isScheduled: false,
      lastRunLabel: '14:49 VN',
      status: 'needs_info',
      note: 'Cần anh Ron xác nhận cấu hình --mode check cho tác vụ dọn ổ đĩa và cấp quyền đọc log Bridge 8001.',
      evidenceDetail:
        'Review kiến trúc, kiểm thử có bằng chứng và theo dõi các chốt chặn an toàn GP-02 / GP-07 trước khi mở rộng lịch tự động.',
      linkedHighlightId: 'hl_disk_sentinel_initial',
    },
    {
      id: 'act_weekly_ops_watch',
      title: 'Rà soát mốc vận hành RON-SHO',
      group: 'recurring',
      isScheduled: true,
      scheduleLabel: 'Thứ Tư · 09:00 VN',
      lastRunLabel: 'Định kỳ hàng tuần',
      status: 'monitoring',
      note: 'Lịch rà soát tự động chỉ báo khi có bằng chứng mới, blocker đang mở hoặc sáng kiến có cách đo rõ ràng.',
      evidenceDetail:
        'Khóa kỷ luật Signal-over-Noise: Read-only, không ghi repo, không chạm production, bắt buộc chờ anh Ron duyệt.',
    },
  ];
}

export function createInitialEnvironmentAwareness(
  bridgeConnected: boolean | null,
  localPcTasksCount: number,
): DotEnvironmentAwareness {
  return {
    assistantSandbox: {
      name: 'Máy tính riêng của Trợ lý (Cloud / Sandbox)',
      statusLabel: 'Sẵn sàng',
      ready: true,
    },
    userDevice: {
      deviceName: 'LAPTOP-RON-SPACE',
      accessState: bridgeConnected ? 'readonly_connected' : 'no_access',
      lastCheckedLabel: 'Vừa đồng bộ',
    },
    quota: {
      dotDirectUsed: 14,
      dotDirectLimit: 100,
      workerPoolTasks: 3,
      localPcAgentTasks: localPcTasksCount,
    },
  };
}

const SIMULATED_RISK_TEMPLATES = [
  {
    recommendationBold:
      'Tạm khóa lịch đồng bộ Backup tự động cho tới khi kiểm tra lại đường dẫn xuất Credentials Vault.',
    evidenceSummary:
      'Rà soát nhật ký gần nhất phát hiện 1 mẫu cấu hình export đang để chế độ sao lưu toàn phần nhưng chưa có bộ lọc che bí mật DLP cho khóa Bridge.',
    evidenceRefLabel: 'Nhật ký Security Governance V5 · Đối chiếu Snapshot cục bộ',
    evidenceRefPath: 'src/core/securityGovernanceV5.ts',
    activityTitle: 'Kiểm tra bộ lọc DLP trên lịch Backup tự động',
  },
  {
    recommendationBold:
      'Ưu tiên xác minh 2 Artifact ở trạng thái STALE_NEEDS_RECHECK trước khi xuất gói bàn giao.',
    evidenceSummary:
      'Đối chiếu băm nguồn tài liệu cho thấy tài liệu gốc trong Notebook đã thay đổi nhưng Artifact sinh ra vẫn giữ phiên bản cũ.',
    evidenceRefLabel: 'Evolution Ledger · Kiểm tra Knowledge Freshness',
    evidenceRefPath: 'src/core/v5ConvergenceAuthority.ts',
    activityTitle: 'Đối chiếu Artifact lệch băm nguồn tài liệu',
  },
  {
    recommendationBold:
      'Giữ PreToolUse Guard ở mức hỏi duyệt thủ công đối với nhóm lệnh PowerShell/Shell trên Bridge 8001.',
    evidenceSummary:
      'Quét cấu trúc công cụ cho thấy một số tác vụ dọn tệp tạm có tham số ghi đệ quy nếu thiếu cờ kiểm tra trước.',
    evidenceRefLabel: 'Orca Code Runner Guard · Kiểm tra chính sách thực thi',
    evidenceRefPath: 'src/core/architectureConsolidation.ts',
    activityTitle: 'Rà soát chính sách PreToolUse Guard trên Bridge 8001',
  },
];

export function createSimulatedRiskHighlight(
  deviceState: UserDeviceAccessState,
  sequenceIndex: number,
): { highlight: DotHighlightCard; activity: DotActivityItem } {
  const tpl = SIMULATED_RISK_TEMPLATES[sequenceIndex % SIMULATED_RISK_TEMPLATES.length];
  const deviceMeta = getUserDeviceStatusMeta(deviceState);
  const now = Date.now();
  const timeStr = new Date(now).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const hlId = `hl_sim_${now}_${sequenceIndex}`;
  const actId = `act_sim_${now}_${sequenceIndex}`;

  const highlight: DotHighlightCard = {
    id: hlId,
    createdAt: now,
    timeLabel: `Hôm nay ${timeStr}`,
    isNewDivider: true,
    recommendationBold: tpl.recommendationBold,
    evidenceSummary: tpl.evidenceSummary,
    evidenceRefLabel: tpl.evidenceRefLabel,
    evidenceRefPath: tpl.evidenceRefPath,
    transparentLimits: `Trạng thái thiết bị LAPTOP-RON-SPACE: ${deviceMeta.label}. ${deviceMeta.limitationNote}`,
    gp07SafetyStatement:
      'Chưa tự thay đổi gì trên máy · Không chạm production · Không tự ACCEPT (GP-07).',
    linkedActivityId: actId,
  };

  const activity: DotActivityItem = {
    id: actId,
    title: tpl.activityTitle,
    group: 'today',
    isScheduled: false,
    lastRunLabel: `${timeStr} VN`,
    status: deviceState === 'offline' ? 'completed' : 'needs_info',
    note:
      deviceState === 'offline'
        ? `Đã thử quét lúc ${timeStr}; LAPTOP-RON-SPACE offline nên chỉ kiểm chứng được ảnh chụp cục bộ.`
        : `Cần anh Ron xem xét khuyến nghị [HIGHLIGHT] và xác nhận hướng xử lý an toàn.`,
    evidenceDetail: `${tpl.evidenceRefLabel} (${tpl.evidenceRefPath}). ${highlight.transparentLimits}`,
    linkedHighlightId: hlId,
  };

  return { highlight, activity };
}

export function filterDotActivities(
  items: DotActivityItem[],
  filter: DotActivityFilter,
): DotActivityItem[] {
  if (filter === 'all') return items;
  return items.filter((item) => item.status === filter);
}

export function createRecurringReviewActivity(
  title: string,
  scheduleLabel: string,
): { activity: DotActivityItem; policy: SignalOverNoisePolicy } {
  const cleanTitle = title.trim() || 'Rà soát định kỳ chỉ-đọc hệ thống RON-SHO';
  const cleanSchedule = scheduleLabel.trim() || 'Thứ Tư · 09:00 VN';
  const policy: SignalOverNoisePolicy = { ...DEFAULT_SIGNAL_OVER_NOISE_POLICY };

  return {
    policy,
    activity: {
      id: `act_rec_${Date.now()}`,
      title: cleanTitle,
      group: 'recurring',
      isScheduled: true,
      scheduleLabel: cleanSchedule,
      lastRunLabel: `Lịch: ${cleanSchedule}`,
      status: 'monitoring',
      note: 'Chỉ gửi thông báo khi có bằng chứng mới, blocker đang mở hoặc đề xuất đo lường được (Read-only · chờ duyệt trước khi ghi/xóa).',
      evidenceDetail: `Kỷ luật Signal-over-Noise bật đủ 3 chốt chặn: (1) Chỉ báo khi có bằng chứng mới/blocker, (2) Chế độ mặc định Read-only, (3) Chờ người dùng duyệt trước mọi hành động ghi/xóa.`,
    },
  };
}
