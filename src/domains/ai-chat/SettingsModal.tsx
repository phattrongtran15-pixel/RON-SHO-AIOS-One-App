import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Check,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Keyboard,
  LayoutTemplate,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserCircle2,
} from 'lucide-react';
import {
  GEMINI_MODELS,
  pingOllamaHealth,
} from '../../core/aiGateway';
import { db, exportAllData, importAllData, type FullBackupPayload } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type { MasterInstructionsConfig } from '../../core/masterInstructions';
import type { LocalPinLockRecord } from '../../core/pinAuthSecurity';
import {
  isDefaultSidebarLayout,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_SECTION_LABELS,
  type SidebarSectionId,
} from '../../core/sidebarLayout';
import { computeUsageQuotaSnapshot } from '../../core/securityGovernanceV5';
import {
  FALLBACK_MODEL_CHAIN,
  loadAutoFallbackConfig,
  saveAutoFallbackConfig,
  type AutoFallbackConfig,
} from '../../core/smartOperations';
import type {
  AccentPresetId,
  AppSettings,
  AuditLog,
  FontSizeScale,
  GeminiModelId,
  InterfaceLayoutMode,
  MessageQueueBehavior,
  MotionPreferenceSetting,
  PermissionPolicyMode,
  ProviderId,
  SendKeyBehavior,
  SurfaceThemeId,
  UiDensity,
  WorkspaceRole,
} from '../../core/types';
import { usePWAInstall } from '../../core/usePWAInstall';
import { EmailPasswordAuthPanel, PinLockSettingsCard } from '../../components/AuthPinLockControls';
import { BridgeConnectorSettingsCard } from '../../components/BridgeConnectorSettingsCard';
import { MasterInstructionsStudio } from '../../components/MasterInstructionsStudio';
import { MobileNativeSettings } from '../../components/MobileNativeSettings';
import { QrPairingCard } from '../../components/QrPairingCard';

export type SettingsModalTab =
  | 'general'
  | 'personalization'
  | 'appearance'
  | 'models'
  | 'account'
  | 'shortcuts'
  // Legacy aliases kept for backward compatibility
  | 'providers'
  | 'admin'
  | 'backup'
  | 'audit';

type CanonicalSettingsTab = 'general' | 'personalization' | 'appearance' | 'models' | 'account';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsModalTab;
  onClose: () => void;
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  authUser: User | null;
  workspaceRole?: WorkspaceRole;
  onChangeWorkspaceRole?: (role: WorkspaceRole) => void;
  sidebarWidth?: number;
  sidebarOrder?: SidebarSectionId[];
  onResetSidebarLayout?: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  auditLogs: AuditLog[];
  bridgeConnected?: boolean | null;
  bridgeLastSyncedAt?: number | null;
  onBridgeStatusChange: (connected: boolean, syncedAt?: number | null) => void;
  onNotify: (msg: string) => void;
  masterInstructions?: MasterInstructionsConfig;
  onMasterInstructionsChange?: (next: MasterInstructionsConfig) => void;
  pinRecord?: LocalPinLockRecord | null;
  onPinRecordChange?: (rec: LocalPinLockRecord | null) => void;
  onLockNow?: () => void;
}

const SURFACE_THEMES: Array<{
  id: SurfaceThemeId;
  label: string;
  desc: string;
  previewBg: string;
  previewSidebar: string;
  previewText: string;
}> = [
  {
    id: 'system',
    label: 'Tự động theo hệ thống',
    desc: 'Tự đổi Sáng/Tối theo thiết bị',
    previewBg: 'linear-gradient(135deg, #ffffff 50%, #191919 50%)',
    previewSidebar: '#888888',
    previewText: '#666666',
  },
  {
    id: 'paper',
    label: 'Sáng (Paper White)',
    desc: 'Giấy trắng tinh gọn chuẩn Notion',
    previewBg: '#ffffff',
    previewSidebar: '#f7f7f5',
    previewText: '#37352f',
  },
  {
    id: 'charcoal',
    label: 'Tối Charcoal (Notion)',
    desc: 'Than dịu mắt, tương phản chuẩn',
    previewBg: '#191919',
    previewSidebar: '#202020',
    previewText: '#e6e6e5',
  },
  {
    id: 'midnight',
    label: 'Tối Midnight Slate',
    desc: 'Xanh đá sâu cho tập trung cao độ',
    previewBg: '#0b0f19',
    previewSidebar: '#111622',
    previewText: '#e8edf5',
  },
  {
    id: 'sepia',
    label: 'Ấm Sepia (Đọc sâu)',
    desc: 'Nền giấy ấm giảm mỏi mắt khi đọc dài',
    previewBg: '#f8f4ea',
    previewSidebar: '#efe9dc',
    previewText: '#33291e',
  },
];

const ACCENT_PRESETS: Array<{ id: AccentPresetId; label: string; hex: string }> = [
  { id: 'cobalt', label: 'Cobalt Blue', hex: '#2383e2' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6' },
  { id: 'amber', label: 'Amber', hex: '#d97706' },
  { id: 'rose', label: 'Rose', hex: '#e11d48' },
  { id: 'ink', label: 'Monochrome Ink', hex: '#52525b' },
];

const VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr · Tự nhiên, rõ ràng (Mặc định)' },
  { id: 'Puck', label: 'Puck · Sôi nổi, nhanh nhẹn' },
  { id: 'Kore', label: 'Kore · Trầm ấm, chuyên nghiệp' },
  { id: 'Fenrir', label: 'Fenrir · Dứt khoát, điều hành' },
  { id: 'Aoede', label: 'Aoede · Nhẹ nhàng, trình bày dài' },
];

const PERMISSION_MODES: Array<{ id: PermissionPolicyMode; label: string; desc: string }> = [
  { id: 'ask', label: 'Hỏi trước khi chạy', desc: 'Luôn hiện hộp thoại phê duyệt thủ công' },
  { id: 'safe', label: 'An toàn (Chỉ đọc)', desc: 'Chặn ghi/sửa ngoài ý muốn, chỉ cho phép đọc' },
  { id: 'bounded_auto', label: 'Tự động có giới hạn', desc: 'Tự chạy hành động trong danh sách cho phép' },
];

function normalizeTab(tab: SettingsModalTab): CanonicalSettingsTab {
  if (tab === 'personalization') return 'personalization';
  if (tab === 'appearance') return 'appearance';
  if (tab === 'models' || tab === 'providers') return 'models';
  if (tab === 'account' || tab === 'backup' || tab === 'audit' || tab === 'shortcuts') return 'account';
  return 'general';
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
  settings,
  serverGeminiConfigured,
  authUser,
  workspaceRole = 'owner',
  onChangeWorkspaceRole,
  sidebarWidth = SIDEBAR_DEFAULT_WIDTH,
  sidebarOrder = [],
  onResetSidebarLayout,
  onSignInGoogle,
  onSignOutGoogle,
  auditLogs,
  bridgeConnected = null,
  bridgeLastSyncedAt = null,
  onBridgeStatusChange,
  onNotify,
  masterInstructions,
  onMasterInstructionsChange,
  pinRecord = null,
  onPinRecordChange,
  onLockNow,
}) => {
  const [tab, setTab] = useState<CanonicalSettingsTab>(() => normalizeTab(initialTab));
  const [searchQuery, setSearchQuery] = useState('');
  const [ollamaStatusMsg, setOllamaStatusMsg] = useState('');
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [fallbackConfig, setFallbackConfig] = useState<AutoFallbackConfig>(() =>
    loadAutoFallbackConfig(),
  );

  const updateFallbackConfig = (patch: Partial<AutoFallbackConfig>) => {
    setFallbackConfig((prev) => {
      const next = { ...prev, ...patch };
      saveAutoFallbackConfig(next);
      return next;
    });
  };
  const importInputRef = useRef<HTMLInputElement>(null);
  const shortcutsRef = useRef<HTMLDivElement>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const storageStats = useLiveQuery(async () => {
    const [pages, sessions, artifacts, sources, projects] = await Promise.all([
      db.pages.count(),
      db.sessions.count(),
      db.artifacts.count(),
      db.sources.count(),
      db.projects.count(),
    ]);
    return { pages, sessions, artifacts, sources, projects };
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab(normalizeTab(initialTab));
    setSearchQuery('');
    if (initialTab === 'shortcuts') {
      setTimeout(() => {
        shortcutsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const updateSettings = async (patch: Partial<AppSettings>) => {
    await db.settings.update('primary', patch);
  };

  const handleSelectSurfaceTheme = async (surfaceTheme: SurfaceThemeId) => {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolvedTheme: 'dark' | 'light' =
      surfaceTheme === 'paper' || surfaceTheme === 'sepia'
        ? 'light'
        : surfaceTheme === 'charcoal' || surfaceTheme === 'midnight'
          ? 'dark'
          : prefersDark
            ? 'dark'
            : 'light';
    await updateSettings({ surfaceTheme, theme: resolvedTheme });
  };

  const handleTestOllama = async () => {
    setOllamaChecking(true);
    setOllamaStatusMsg('Đang kiểm tra Ollama Local…');
    const result = await pingOllamaHealth(settings.ollamaBaseUrl);
    setOllamaChecking(false);
    setOllamaStatusMsg(result.message);
    if (result.connected && result.models.length > 0 && !settings.ollamaModel) {
      await updateSettings({ ollamaModel: result.models[0] });
    }
  };

  const handleExportJson = async () => {
    const payload = await exportAllData({ includeSecrets: false });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ron-sho-backup-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Đã tải xuống bản sao lưu JSON (không chứa API Key / Bridge Token).');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      await importAllData(parsed);
      onNotify('Đã khôi phục toàn bộ dữ liệu RON-SHO thành công.');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi đọc tệp JSON.');
    } finally {
      e.target.value = '';
    }
  };

  const navItems: Array<{
    id: CanonicalSettingsTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    keywords: string;
  }> = useMemo(
    () => [
      {
        id: 'general',
        label: 'Chung & Bố cục',
        subtitle: 'Layout · Input · Voice · Sidebar',
        icon: <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />,
        keywords: 'chung bo cuc interface layout knowledge work system ops input enter ctrl queue voice zephyr sidebar reset',
      },
      {
        id: 'personalization',
        label: 'Cá nhân hóa & Chỉ thị nền',
        subtitle: 'Hồ sơ Chủ nhân · RON-SHO.md · Tính cách',
        icon: <Sparkles className="h-4 w-4" strokeWidth={1.75} />,
        keywords: 'ca nhan hoa chi thi nen master instructions ron-sho.md agents.md tinh cach personality style anh ron phan bien gp-07',
      },
      {
        id: 'appearance',
        label: 'Giao diện & Màu sắc',
        subtitle: '5 Theme · 6 Accent · Motion · Cỡ chữ',
        icon: <Palette className="h-4 w-4" strokeWidth={1.75} />,
        keywords: 'giao dien mau sac theme paper charcoal midnight sepia accent cobalt emerald violet amber rose ink font size density motion chuyen canh',
      },
      {
        id: 'models',
        label: 'AI, Quyền hạn & Kết nối',
        subtitle: 'Model · Bridge PC · QR Mobile',
        icon: <Cpu className="h-4 w-4" strokeWidth={1.75} />,
        keywords: 'ai model gemini provider byok api key bridge pc ollama qr code mobile remote quyen han permission local remote role owner manager member',
      },
      {
        id: 'account',
        label: 'Tài khoản, Bảo mật & Dữ liệu',
        subtitle: 'Email/Google · PIN Lock · Sao lưu · Audit',
        icon: <UserCircle2 className="h-4 w-4" strokeWidth={1.75} />,
        keywords: 'tai khoan google email password mat khau pin lock khoa ung dung bao mat cloud sync du lieu indexeddb backup export import json phim tat shortcuts ctrl audit log pwa',
      },
    ],
    [],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredNavItems = useMemo(() => {
    if (!normalizedQuery) return navItems;
    return navItems.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.subtitle.toLowerCase().includes(normalizedQuery) ||
        item.keywords.includes(normalizedQuery),
    );
  }, [navItems, normalizedQuery]);

  const effectiveTab: CanonicalSettingsTab =
    normalizedQuery && filteredNavItems.length > 0 && !filteredNavItems.some((i) => i.id === tab)
      ? filteredNavItems[0].id
      : tab;

  if (!open) return null;

  const currentSurface: SurfaceThemeId =
    settings.surfaceTheme ?? (settings.theme === 'light' ? 'paper' : 'charcoal');
  const currentAccent: AccentPresetId = settings.accentPreset ?? 'cobalt';
  const currentFontSize: FontSizeScale = settings.fontSize ?? 'md';
  const currentDensity: UiDensity = settings.uiDensity ?? 'comfortable';
  const currentLayout: InterfaceLayoutMode = settings.interfaceLayout ?? 'knowledge';
  const currentSendKey: SendKeyBehavior = settings.sendKey ?? 'enter';
  const currentQueueMode: MessageQueueBehavior = settings.messageQueueMode ?? 'immediate';
  const currentLocalPerm: PermissionPolicyMode = settings.localPermissionMode ?? 'ask';
  const currentRemotePerm: PermissionPolicyMode = settings.remotePermissionMode ?? 'ask';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt Pro"
      data-testid="settings-pro-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={importInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => void handleImportJson(e)}
      />

      {/* NATIVE MOBILE SETTINGS (<= 768px · Thumb-zone bottom Search + Round Back/Info Header) */}
      <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] md:hidden">
        <MobileNativeSettings
          settings={settings}
          authUser={authUser}
          serverGeminiConfigured={serverGeminiConfigured}
          auditLogs={auditLogs}
          storageStats={storageStats}
          masterInstructions={masterInstructions}
          onMasterInstructionsChange={onMasterInstructionsChange}
          pinRecord={pinRecord}
          onPinRecordChange={onPinRecordChange}
          onLockNow={onLockNow}
          onSignInGoogle={onSignInGoogle}
          onSignOutGoogle={onSignOutGoogle}
          onExportJson={handleExportJson}
          onTriggerImportJson={() => importInputRef.current?.click()}
          onClose={onClose}
          onNotify={onNotify}
          initialSubSection={initialTab === 'personalization' ? 'personalization' : null}
        />
      </div>

      {/* DESKTOP SETTINGS PRO (2-Column Layout >= 768px) */}
      <div className="hidden h-full w-full max-w-5xl flex-col overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-[var(--shadow-popover)] sm:h-[86vh] sm:rounded-2xl md:flex md:flex-row">
        {/* LEFT NAVIGATION COLUMN */}
        <aside className="flex shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] md:w-[270px] md:border-b-0 md:border-r">
          {/* Top-left Clear Back Button */}
          <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2">
            <button
              type="button"
              onClick={onClose}
              data-testid="settings-back-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
              <span>Quay lại</span>
            </button>
            <span className="text-[11px] font-medium text-[var(--text-muted)]">Cài đặt</span>
          </div>

          {/* Search Settings */}
          <div className="px-3.5 pb-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={1.8}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="settings-search-input"
                placeholder="Tìm cài đặt…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-2 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          {/* 4 Clean Groups */}
          <nav
            aria-label="Nhóm cài đặt"
            className="flex flex-row gap-1 overflow-x-auto px-2.5 pb-2.5 md:flex-1 md:flex-col md:overflow-y-auto md:pb-4"
          >
            {filteredNavItems.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[var(--text-muted)]">
                Không tìm thấy mục phù hợp với “{searchQuery}”.
              </p>
            ) : (
              filteredNavItems.map((item) => {
                const active = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`settings-tab-${item.id}`}
                    onClick={() => setTab(item.id)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors md:w-full ${
                      active
                        ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className={active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}>
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">{item.label}</div>
                      <div className="hidden truncate text-[11px] text-[var(--text-muted)] md:block">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </nav>

          {/* Subtle note separating System Control */}
          <div className="hidden border-t border-[var(--border-hairline)] px-4 py-3 text-[11px] leading-relaxed text-[var(--text-muted)] md:block">
            Báo cáo vận hành, 30 Checkpoints, UAT, Tự động hóa &amp; Bản đồ Kiến trúc nằm riêng tại khối{' '}
            <strong className="font-medium text-[var(--text-secondary)]">System Control</strong> trên Sidebar.
          </div>
        </aside>

        {/* RIGHT CONTENT PANE */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-5 py-6 sm:px-9">
          <div className="mx-auto max-w-2xl space-y-8">
            {/* TAB 1: CHUNG & BỐ CỤC */}
            {effectiveTab === 'general' && (
              <>
                <header className="border-b border-[var(--border-hairline)] pb-4">
                  <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    Chung &amp; Bố cục
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Điều chỉnh phong cách không gian làm việc, hành vi ô nhập lệnh, giọng nói Live và thanh Sidebar.
                  </p>
                </header>

                {/* Interface Layout 2-Card Selector */}
                <section className="space-y-3 border-b border-[var(--border-hairline)] pb-7">
                  <div className="flex items-center gap-2">
                    <LayoutTemplate className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Bố cục Giao diện (Interface Layout)
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Chọn cách ưu tiên hiển thị giữa làm việc tri thức tối giản và điều phối hệ thống kỹ thuật.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      {
                        id: 'knowledge' as InterfaceLayoutMode,
                        title: 'Knowledge Work',
                        desc: 'Tối giản, tập trung vào Chat AI, Kho Artifact và viết tài liệu. Thu gọn System Control mặc định.',
                      },
                      {
                        id: 'system_ops' as InterfaceLayoutMode,
                        title: 'System Ops / Engineering',
                        desc: 'Mở sẵn lối tắt quản trị System Control, hiển thị rõ thông số kỹ thuật, phiên bản và công cụ tự động hóa.',
                      },
                    ].map((opt) => {
                      const active = currentLayout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`layout-card-${opt.id}`}
                          onClick={() => {
                            void updateSettings({ interfaceLayout: opt.id });
                            onNotify(`Đã chuyển bố cục sang ${opt.title}.`);
                          }}
                          className={`rounded-xl border p-4 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-forest-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--text-primary)]">
                              {opt.title}
                            </span>
                            {active && (
                              <Check className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={2.2} />
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Input Box Settings */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-7">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Ô nhập lệnh (Input Box)
                  </h3>
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">Phím gửi tin nhắn</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Chọn cách gửi nhanh hay xuống dòng an toàn khi soạn prompt dài.
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                      {(
                        [
                          { id: 'enter', label: 'Enter để gửi' },
                          { id: 'ctrl_enter', label: 'Ctrl + Enter' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void updateSettings({ sendKey: opt.id })}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                            currentSendKey === opt.id
                              ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        Xử lý khi gửi lúc AI đang trả lời
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Xếp hàng đợi tự gửi tiếp hoặc dừng lượt hiện tại để gửi ngay.
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                      {(
                        [
                          { id: 'immediate', label: 'Gửi ngay' },
                          { id: 'queue', label: 'Xếp hàng đợi' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void updateSettings({ messageQueueMode: opt.id })}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                            currentQueueMode === opt.id
                              ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Voice Mode */}
                <section className="space-y-3 border-b border-[var(--border-hairline)] pb-7">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Chế độ Giọng nói (Live Voice)
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        Giọng đọc mặc định khi bật đàm thoại trực tiếp ngay từ ô nhập chat.
                      </p>
                    </div>
                    <select
                      value={settings.liveVoiceName || 'Zephyr'}
                      onChange={(e) => void updateSettings({ liveVoiceName: e.target.value })}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    >
                      {VOICE_OPTIONS.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </section>

                {/* V5 Quota & Usage Meter + Prevent Sleep + Focus Filter Quarterly Goals */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-7">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Hạn mức 5h/7 ngày, Chống ngủ máy &amp; Mục tiêu Quý (V5)
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Theo dõi hạn mức luân phiên, bật Wake Lock khi chạy tác vụ AI dài và khóa mục tiêu cho Focus Filter.
                    </p>
                  </div>
                  {(() => {
                    const quota = computeUsageQuotaSnapshot({
                      messagesLast5h: Math.min(80, auditLogs.length * 2),
                      messagesLast7d: Math.min(600, (storageStats?.sessions ?? 0) * 12 + auditLogs.length * 4),
                    });
                    return (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">Cửa sổ 5 giờ</span>
                            <span className="font-mono tabular-nums">{quota.pct5h}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                            <div
                              className="h-full bg-[var(--accent-primary)]"
                              style={{ width: `${quota.pct5h}%` }}
                            />
                          </div>
                          <div className="mt-1 text-[10.5px] text-[var(--text-muted)]">
                            Làm mới sau {quota.reset5hLabel}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">Cửa sổ 7 ngày</span>
                            <span className="font-mono tabular-nums">{quota.pct7d}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${quota.pct7d}%` }}
                            />
                          </div>
                          <div className="mt-1 text-[10.5px] text-[var(--text-muted)]">
                            Làm mới sau {quota.reset7dLabel}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        Prevent Sleep (Wake Lock API)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Giữ máy tỉnh táo khi chạy Local PC Agent hoặc AgentOS tự động dài.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-prevent-sleep-toggle"
                      onClick={() => {
                        const next = !settings.preventSleep;
                        void updateSettings({ preventSleep: next });
                        onNotify(next ? 'Đã bật chống ngủ máy (Prevent Sleep).' : 'Đã tắt Prevent Sleep.');
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        settings.preventSleep
                          ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-400'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {settings.preventSleep ? 'Đang bật' : 'Đang tắt'}
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[var(--text-primary)]">
                      Mục tiêu Quý cho Focus Filter (mỗi dòng 1 mục tiêu)
                    </label>
                    <textarea
                      rows={2}
                      data-testid="settings-quarterly-goals-input"
                      value={(settings.quarterlyGoals ?? []).join('\n')}
                      onChange={(e) => {
                        const goals = e.target.value
                          .split('\n')
                          .map((g) => g.trim())
                          .filter(Boolean);
                        void updateSettings({ quarterlyGoals: goals });
                      }}
                      placeholder="VD: Hoàn thiện phát hành V5 RON-SHO AIOS&#10;Tăng trưởng chuỗi video YouTube Series"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </section>

                {/* Reset Sidebar Layout */}
                <section className="space-y-3">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Bố cục thanh Sidebar 5 nhóm
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        Độ rộng hiện tại: {sidebarWidth}px (mặc định {SIDEBAR_DEFAULT_WIDTH}px) ·{' '}
                        {sidebarOrder.map((id) => SIDEBAR_SECTION_LABELS[id]).join(' → ')}
                      </p>
                    </div>
                    {onResetSidebarLayout && (
                      <button
                        type="button"
                        data-testid="reset-sidebar-layout-btn"
                        disabled={isDefaultSidebarLayout(sidebarWidth, sidebarOrder)}
                        onClick={onResetSidebarLayout}
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Đặt lại bố cục Sidebar mặc định</span>
                      </button>
                    )}
                  </div>
                </section>
              </>
            )}

            {/* TAB 1B: CÁ NHÂN HÓA & CHỈ THỊ NỀN (MASTER INSTRUCTIONS / RON-SHO.MD) */}
            {effectiveTab === 'personalization' && masterInstructions && onMasterInstructionsChange && (
              <MasterInstructionsStudio
                config={masterInstructions}
                onChange={onMasterInstructionsChange}
                onNotify={onNotify}
              />
            )}

            {/* TAB 2: GIAO DIỆN & MÀU SẮC */}
            {effectiveTab === 'appearance' && (
              <>
                <header className="border-b border-[var(--border-hairline)] pb-4">
                  <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    Giao diện &amp; Màu sắc
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Tùy biến 5 nền bề mặt, 6 bảng màu nhấn, cỡ chữ và mật độ hiển thị áp dụng tức thì.
                  </p>
                </header>

                {/* 5 Surface Themes */}
                <section className="space-y-3 border-b border-[var(--border-hairline)] pb-7">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Bề mặt hiển thị (5 Surface Themes)
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {SURFACE_THEMES.map((item) => {
                      const active = currentSurface === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`surface-theme-${item.id}`}
                          onClick={() => void handleSelectSurfaceTheme(item.id)}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-forest-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span
                            className="flex h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-black/15"
                            style={{ background: item.previewBg }}
                          >
                            <span
                              className="h-full w-3.5"
                              style={{ backgroundColor: item.previewSidebar }}
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                {item.label}
                              </span>
                              {active && (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                                  strokeWidth={2.2}
                                />
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 6 Accent Presets */}
                <section className="space-y-3 border-b border-[var(--border-hairline)] pb-7">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Màu nhấn chủ đạo (6 Accent Presets)
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = currentAccent === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`accent-preset-${preset.id}`}
                          onClick={() => void updateSettings({ accentPreset: preset.id })}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-forest-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full ring-2 ring-black/10"
                            style={{ backgroundColor: preset.hex }}
                          />
                          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Font Size & UI Density */}
                <section className="space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">Cỡ chữ toàn ứng dụng</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Điều chỉnh kích thước chữ đọc tài liệu và chat.
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                      {(
                        [
                          { id: 'sm', label: 'Nhỏ' },
                          { id: 'md', label: 'Chuẩn' },
                          { id: 'lg', label: 'Lớn' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`font-size-${opt.id}`}
                          onClick={() => void updateSettings({ fontSize: opt.id })}
                          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            currentFontSize === opt.id
                              ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">Mật độ không gian (Density)</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Gọn để hiển thị nhiều dòng hơn hoặc Thoáng chuẩn đọc tập trung.
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                      {(
                        [
                          { id: 'compact', label: 'Gọn' },
                          { id: 'comfortable', label: 'Thoáng' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`density-${opt.id}`}
                          onClick={() => void updateSettings({ uiDensity: opt.id })}
                          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            currentDensity === opt.id
                              ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 border-t border-[var(--border-hairline)] pt-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        Hiệu ứng chuyển cảnh (Motion)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Tôn trọng prefers-reduced-motion; chuyển tab và cửa sổ mượt chuẩn Linear/Notion.
                      </div>
                    </div>
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                      {(
                        [
                          { id: 'smooth', label: 'Mượt (Mặc định)' },
                          { id: 'minimal', label: 'Tối giản' },
                          { id: 'off', label: 'Tắt' },
                        ] as Array<{ id: MotionPreferenceSetting; label: string }>
                      ).map((opt) => {
                        const currentMotion: MotionPreferenceSetting = settings.motionPreference ?? 'smooth';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`motion-pref-${opt.id}`}
                            onClick={() => {
                              void updateSettings({ motionPreference: opt.id });
                              onNotify(`Đã chuyển hiệu ứng Motion sang: ${opt.label}.`);
                            }}
                            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                              currentMotion === opt.id
                                ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* TAB 3: AI, QUYỀN HẠN & KẾT NỐI */}
            {effectiveTab === 'models' && (
              <>
                <header className="border-b border-[var(--border-hairline)] pb-4">
                  <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    AI, Quyền hạn &amp; Kết nối
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Chọn nhà cung cấp AI mặc định, phân quyền thực thi theo môi trường cục bộ/từ xa và cấu hình Bridge PC / Ollama.
                  </p>
                </header>

                {/* AI Provider */}
                <section className="space-y-3 border-b border-[var(--border-hairline)] pb-7">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Nhà cung cấp &amp; Mô hình AI mặc định
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        { id: 'gemini', title: 'Gemini Cloud', desc: 'Online 24/7 + Web Search' },
                        { id: 'bridge', title: 'Bridge PC', desc: 'Máy tính cá nhân của bạn' },
                        { id: 'ollama', title: 'Ollama Local', desc: 'Suy luận offline cục bộ' },
                      ] as Array<{ id: ProviderId; title: string; desc: string }>
                    ).map((p) => {
                      const active = settings.activeProvider === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void updateSettings({ activeProvider: p.id })}
                          className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-forest-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[var(--text-primary)]">{p.title}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{p.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Mô hình Gemini mặc định
                      </label>
                      <select
                        value={settings.defaultModel}
                        onChange={(e) =>
                          void updateSettings({ defaultModel: e.target.value as GeminiModelId })
                        }
                        className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                      >
                        {GEMINI_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} — {m.note}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Gemini API Key cá nhân (BYOK · Tùy chọn)
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          type={showApiKey ? 'text' : 'password'}
                          value={settings.geminiApiKey}
                          onChange={(e) => void updateSettings({ geminiApiKey: e.target.value })}
                          placeholder={
                            serverGeminiConfigured
                              ? 'Máy chủ đã cấu hình sẵn · Để trống nếu dùng mặc định'
                              : 'Nhập AIza… nếu chạy bản tĩnh'
                          }
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-2 pr-9 pl-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((v) => !v)}
                          aria-label={showApiKey ? 'Ẩn API Key' : 'Hiện API Key'}
                          className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Auto-Fallback & 503 Test Controls */}
                  <div
                    data-testid="settings-auto-fallback-card"
                    className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Tự động chuyển Model dự phòng khi lỗi 503 / 429 (Auto-Fallback)
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Không hiển thị JSON lỗi thô; tự đếm ngược 4 giây và giữ nguyên prompt gốc để không đứt mạch tạo Artifact.
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="settings-auto-fallback-toggle"
                        onClick={() => {
                          updateFallbackConfig({ enabled: !fallbackConfig.enabled });
                          onNotify(
                            !fallbackConfig.enabled
                              ? 'Đã bật Auto-Fallback khi model chính quá tải.'
                              : 'Đã tắt tự động chuyển model dự phòng.',
                          );
                        }}
                        className={`min-h-[30px] rounded-lg border px-3 py-1 text-[11px] font-semibold transition-colors ${
                          fallbackConfig.enabled
                            ? 'border-emerald-500/45 bg-emerald-950/50 text-emerald-300'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                        }`}
                      >
                        {fallbackConfig.enabled ? 'Đang bật (4s)' : 'Đang tắt'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                          Model dự phòng ưu tiên
                        </label>
                        <select
                          data-testid="settings-fallback-model-select"
                          value={fallbackConfig.preferredFallbackModel}
                          onChange={(e) =>
                            updateFallbackConfig({ preferredFallbackModel: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                        >
                          {FALLBACK_MODEL_CHAIN.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-col justify-end">
                        <button
                          type="button"
                          data-testid="settings-simulate-503-toggle"
                          onClick={() => {
                            const nextVal = !fallbackConfig.simulate503NextTurn;
                            updateFallbackConfig({ simulate503NextTurn: nextVal });
                            onNotify(
                              nextVal
                                ? 'Đã bật giả lập lỗi 503 cho lượt gửi tin nhắn kế tiếp để kiểm chứng Auto-Fallback.'
                                : 'Đã tắt giả lập lỗi 503.',
                            );
                          }}
                          className={`min-h-[34px] w-full rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            fallbackConfig.simulate503NextTurn
                              ? 'border-rose-500/55 bg-[#2a1518] text-rose-200'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {fallbackConfig.simulate503NextTurn
                            ? 'Đang bật: Giả lập 503 ở lượt gửi tiếp theo'
                            : 'Bật giả lập test lỗi 503 (Auto-Fallback)'}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Environment-Scoped Permissions */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-7">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Quyền thực thi theo Môi trường (Environment-Scoped Permissions)
                    </h3>
                  </div>

                  {/* Local / Bridge PC */}
                  <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Máy tính này (Bridge PC · Tập tin &amp; Ứng dụng cục bộ)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {PERMISSION_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => void updateSettings({ localPermissionMode: m.id })}
                          className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            currentLocalPerm === m.id
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                              : 'border-transparent bg-[var(--bg-canvas)]/50 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <div className="text-xs font-medium">{m.label}</div>
                          <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">{m.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Remote / Webhooks & Cloud */}
                  <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Từ xa (Webhooks · API ngoài &amp; Tự động hóa Cloud)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {PERMISSION_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => void updateSettings({ remotePermissionMode: m.id })}
                          className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            currentRemotePerm === m.id
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                              : 'border-transparent bg-[var(--bg-canvas)]/50 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <div className="text-xs font-medium">{m.label}</div>
                          <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">{m.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Bridge PC & Ollama Connection Details */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-7">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Kết nối RON-SHO Bridge PC &amp; Ollama Local
                  </h3>
                  <BridgeConnectorSettingsCard
                    bridgeBaseUrl={settings.bridgeBaseUrl}
                    bridgeToken={settings.bridgeToken}
                    bridgeConnected={bridgeConnected}
                    bridgeLastSyncedAt={bridgeLastSyncedAt}
                    onUpdateBridge={(patch) => updateSettings(patch)}
                    onBridgeStatusChange={onBridgeStatusChange}
                    onNotify={onNotify}
                  />

                  <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                    <input
                      type="url"
                      value={settings.ollamaBaseUrl}
                      onChange={(e) => void updateSettings({ ollamaBaseUrl: e.target.value })}
                      placeholder="http://localhost:11434"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={settings.ollamaModel}
                      onChange={(e) => void updateSettings({ ollamaModel: e.target.value })}
                      placeholder="llama3.2"
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={ollamaChecking}
                      onClick={() => void handleTestOllama()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${ollamaChecking ? 'animate-spin' : ''}`} />
                      <span>Kiểm tra Ollama</span>
                    </button>
                    {ollamaStatusMsg && (
                      <span className="text-xs text-[var(--text-secondary)]">{ollamaStatusMsg}</span>
                    )}
                  </div>

                  {/* Safe Origin-Only QR Pairing for Mobile Remote */}
                  <div className="pt-2">
                    <QrPairingCard bridgeBaseUrl={settings.bridgeBaseUrl} />
                  </div>
                </section>

                {/* Workspace Role Preview (tucked cleanly here, removed from Sidebar footer) */}
                {onChangeWorkspaceRole && (
                  <section className="space-y-3">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Chế độ xem vai trò Workspace
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          Mặc định Owner. Dùng để kiểm thử trải nghiệm phân quyền cho Manager / Member.
                        </p>
                      </div>
                      <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                        {(['owner', 'manager', 'member'] as WorkspaceRole[]).map((role) => (
                          <button
                            key={role}
                            type="button"
                            onClick={() => onChangeWorkspaceRole(role)}
                            className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                              workspaceRole === role
                                ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {role}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* TAB 4: TÀI KHOẢN, DỮ LIỆU & PHÍM TẮT */}
            {effectiveTab === 'account' && (
              <>
                <header className="border-b border-[var(--border-hairline)] pb-4">
                  <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    Tài khoản, Dữ liệu &amp; Phím tắt
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Đồng bộ Google Cloud, dung lượng lưu trữ cục bộ, sao lưu JSON an toàn, phím tắt và nhật ký kiểm toán.
                  </p>
                </header>

                {/* Google Account & Cloud Sync */}
                <section className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {authUser ? authUser.displayName || authUser.email : 'Chế độ cục bộ (Chưa đăng nhập Google)'}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {authUser
                        ? `${authUser.email} · Đang đồng bộ hai chiều với Cloud Firestore`
                        : 'Đăng nhập Google để đồng bộ trang, hội thoại, Artifact và Pipelines đa thiết bị.'}
                    </div>
                  </div>
                  {authUser ? (
                    <button
                      type="button"
                      onClick={() => void onSignOutGoogle()}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Đăng xuất</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onSignInGoogle()}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Đăng nhập Google</span>
                    </button>
                  )}
                </section>

                {/* V5.1 Email & Password Auth Gate + Local SHA-256 PIN Lock */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
                  <EmailPasswordAuthPanel currentUser={authUser} onSuccessMessage={onNotify} />
                  <PinLockSettingsCard
                    pinRecord={pinRecord}
                    onPinRecordChange={(rec) => onPinRecordChange?.(rec)}
                    onLockNow={() => onLockNow?.()}
                    onNotify={onNotify}
                  />
                </section>

                {/* Local IndexedDB Storage & Backup */}
                <section className="space-y-4 border-b border-[var(--border-hairline)] pb-6">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Dữ liệu cục bộ (IndexedDB) &amp; Sao lưu JSON
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {[
                      { label: 'Hội thoại', val: storageStats?.sessions ?? 0 },
                      { label: 'Tài liệu', val: storageStats?.pages ?? 0 },
                      { label: 'Artifact', val: storageStats?.artifacts ?? 0 },
                      { label: 'Dự án', val: storageStats?.projects ?? 0 },
                      { label: 'Nguồn tri thức', val: storageStats?.sources ?? 0 },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5"
                      >
                        <div className="text-[11px] text-[var(--text-muted)]">{stat.label}</div>
                        <div className="mt-0.5 text-base font-semibold text-[var(--text-primary)] tabular-nums">
                          {stat.val}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExportJson()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Xuất sao lưu JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Khôi phục từ JSON</span>
                    </button>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => void handleImportJson(e)}
                    />

                    {(isInstallable || isIOS) && !isInstalled && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isIOS) setShowIOSGuide((v) => !v);
                          else void install();
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>Cài đặt ứng dụng (PWA)</span>
                      </button>
                    )}
                  </div>
                  {showIOSGuide && (
                    <p className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      Trên Safari iOS: nhấn nút Chia sẻ (Share) → chọn &ldquo;Thêm vào Màn hình chính&rdquo;.
                    </p>
                  )}
                </section>

                {/* Keyboard Shortcuts */}
                <section
                  ref={shortcutsRef}
                  className="space-y-3 border-b border-[var(--border-hairline)] pb-6"
                >
                  <div className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Phím tắt nhanh
                    </h3>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs">
                    {[
                      { label: 'Tìm kiếm nhanh / Hỏi AI toàn hệ thống', keys: 'Ctrl + K' },
                      { label: 'Mở bảng Phím tắt & Cài đặt', keys: 'Ctrl + /' },
                      { label: 'Gửi lệnh trong Chat AI', keys: currentSendKey === 'ctrl_enter' ? 'Ctrl + Enter' : 'Enter' },
                      { label: 'Đưa độ rộng Sidebar về 260px mặc định', keys: 'Double-click mép Sidebar' },
                      { label: 'Đóng cửa sổ nổi / Hộp thoại', keys: 'Esc' },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                        <span className="text-[var(--text-secondary)]">{row.label}</span>
                        <kbd className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                          {row.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Audit Logs */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Nhật ký Kiểm toán (Audit Logs · {auditLogs.length})
                    </h3>
                    {auditLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await db.audit_logs.clear();
                          onNotify('Đã xóa nhật ký kiểm toán cục bộ.');
                        }}
                        className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa nhật ký</span>
                      </button>
                    )}
                  </div>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Chưa có sự kiện phê duyệt hoặc thực thi công cụ nào được ghi nhận.
                    </p>
                  ) : (
                    <div className="max-h-56 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs">
                      {auditLogs.slice(0, 30).map((log) => (
                        <div key={log.id} className="px-3.5 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[var(--text-primary)]">
                              {log.action} · <span className="text-[var(--text-secondary)]">{log.target}</span>
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                              {formatViDateTime(log.timestamp)}
                            </span>
                          </div>
                          {log.detail && (
                            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{log.detail}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
