import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Database,
  Download,
  Gauge,
  History,
  Info,
  Lock,
  LogIn,
  LogOut,
  Mic,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import { buildAppArchitectureManifest } from '../core/appManifest';
import { db } from '../core/db';
import type { MasterInstructionsConfig } from '../core/masterInstructions';
import {
  filterMobileSettingsSections,
  type MobileSettingsSectionId,
} from '../core/mobileNative';
import type { LocalPinLockRecord } from '../core/pinAuthSecurity';
import { computeUsageQuotaSnapshot } from '../core/securityGovernanceV5';
import type {
  AppSettings,
  AuditLog,
  MotionPreferenceSetting,
  PermissionPolicyMode,
  SurfaceThemeId,
} from '../core/types';
import { EmailPasswordAuthPanel, PinLockSettingsCard } from './AuthPinLockControls';
import { MasterInstructionsStudio } from './MasterInstructionsStudio';
import { QrPairingCard } from './QrPairingCard';

interface MobileNativeSettingsProps {
  settings: AppSettings;
  authUser: User | null;
  serverGeminiConfigured: boolean;
  auditLogs: AuditLog[];
  storageStats?: {
    pages: number;
    sessions: number;
    artifacts: number;
    sources: number;
    projects: number;
  };
  masterInstructions?: MasterInstructionsConfig;
  onMasterInstructionsChange?: (next: MasterInstructionsConfig) => void;
  pinRecord: LocalPinLockRecord | null;
  onPinRecordChange?: (rec: LocalPinLockRecord | null) => void;
  onLockNow?: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onExportJson: () => Promise<void>;
  onTriggerImportJson: () => void;
  onOpenManifestTab?: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
  initialSubSection?: MobileSettingsSectionId | null;
}

const SECTION_ICON: Record<MobileSettingsSectionId, React.ReactNode> = {
  personalization: <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />,
  general: <SlidersHorizontal className="h-4 w-4 text-[var(--text-secondary)]" />,
  quota: <Gauge className="h-4 w-4 text-[var(--text-secondary)]" />,
  notifications: <Bell className="h-4 w-4 text-[var(--text-secondary)]" />,
  voice: <Mic className="h-4 w-4 text-[var(--text-secondary)]" />,
  safety_gp07: <Shield className="h-4 w-4 text-[var(--text-secondary)]" />,
  security_auth: <Lock className="h-4 w-4 text-[var(--text-secondary)]" />,
  local_pc: <Terminal className="h-4 w-4 text-[var(--text-secondary)]" />,
  storage: <Database className="h-4 w-4 text-[var(--text-secondary)]" />,
  vault_privacy: <Shield className="h-4 w-4 text-[var(--text-secondary)]" />,
  history_data: <History className="h-4 w-4 text-[var(--text-secondary)]" />,
};

export const MobileNativeSettings: React.FC<MobileNativeSettingsProps> = ({
  settings,
  authUser,
  serverGeminiConfigured,
  auditLogs,
  storageStats,
  masterInstructions,
  onMasterInstructionsChange,
  pinRecord,
  onPinRecordChange,
  onLockNow,
  onSignInGoogle,
  onSignOutGoogle,
  onExportJson,
  onTriggerImportJson,
  onClose,
  onNotify,
  initialSubSection = null,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState<MobileSettingsSectionId | null>(
    initialSubSection,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [manifestSheetOpen, setManifestSheetOpen] = useState(false);
  const [proactiveAlerts, setProactiveAlerts] = useState(true);

  const filteredSections = useMemo(
    () => filterMobileSettingsSections(searchQuery),
    [searchQuery],
  );

  const manifest = useMemo(
    () =>
      buildAppArchitectureManifest({
        serverGeminiConfigured,
        bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
        ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
        authSignedIn: Boolean(authUser),
        authEmail: authUser?.email ?? null,
      }),
    [authUser, serverGeminiConfigured, settings.bridgeBaseUrl, settings.ollamaBaseUrl],
  );

  const updateSettings = async (patch: Partial<AppSettings>) => {
    await db.settings.update('primary', patch);
  };

  const activeTitle = useMemo(() => {
    if (!activeSection) return 'Cài đặt';
    if (activeSection === 'personalization') return 'Cá nhân hóa RON-SHO';
    return filteredSections.find((s) => s.id === activeSection)?.label ?? 'Cài đặt';
  }, [activeSection, filteredSections]);

  const groupCore = filteredSections.filter((s) => s.group === 'core');
  const groupAiSafety = filteredSections.filter((s) => s.group === 'ai_safety');
  const groupData = filteredSections.filter((s) => s.group === 'data_device');

  const slideDuration = prefersReducedMotion ? 0 : 0.18;

  return (
    <div
      data-testid="mobile-native-settings"
      className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Native Compact Top Header: [←] round left · "Cài đặt" center · [i] round right */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-3.5 py-2.5 backdrop-blur-md">
        <button
          type="button"
          data-testid="mobile-settings-back-btn"
          onClick={() => {
            if (activeSection) setActiveSection(null);
            else onClose();
          }}
          aria-label={activeSection ? 'Quay lại danh sách Cài đặt' : 'Đóng Cài đặt'}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2} />
        </button>

        <h2 className="min-w-0 truncate text-[15.5px] font-semibold tracking-tight text-[var(--text-primary)]">
          {activeTitle}
        </h2>

        <button
          type="button"
          data-testid="mobile-settings-info-btn"
          onClick={() => setManifestSheetOpen(true)}
          aria-label="Thông tin phiên bản & App Manifest"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] active:scale-95"
        >
          <Info className="h-4 w-4" strokeWidth={2} />
        </button>
      </header>

      {/* Main Content with Smooth Slide Transitions */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <AnimatePresence mode="wait">
          {!activeSection ? (
            <motion.div
              key="mobile-settings-root"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
              transition={{ duration: slideDuration }}
              className="mx-auto max-w-md space-y-4 pb-6"
            >
              {/* Featured Top Card: Cá nhân hóa RON-SHO */}
              {(!searchQuery.trim() ||
                'cá nhân hóa ron-sho tính cách bộ nhớ chỉ thị kết nối'.includes(
                  searchQuery.trim().toLowerCase(),
                )) && (
                <button
                  type="button"
                  data-testid="mobile-settings-featured-personalization"
                  onClick={() => setActiveSection('personalization')}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--accent-primary)]/40 bg-gradient-to-br from-[var(--accent-primary)]/14 via-[var(--bg-elevated)] to-[var(--bg-elevated)] p-4 text-left shadow-xs active:scale-[0.99]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-primary)] text-white">
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                        Cá nhân hóa RON-SHO
                      </div>
                      <div className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                        Tính cách, bộ nhớ, chỉ thị RON-SHO.md &amp; kết nối
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </button>
              )}

              {/* Grouped Native Rounded Lists */}
              {[
                { key: 'core', title: 'Trải nghiệm & Vận hành', items: groupCore },
                { key: 'ai_safety', title: 'An toàn, Bảo mật & PC Agent', items: groupAiSafety },
                { key: 'data_device', title: 'Dữ liệu & Quyền riêng tư', items: groupData },
              ]
                .filter((g) => g.items.length > 0)
                .map((group) => (
                  <section key={group.key} className="space-y-1.5">
                    <div className="px-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {group.title}
                    </div>
                    <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`mobile-settings-row-${item.id}`}
                          onClick={() => setActiveSection(item.id)}
                          className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-[var(--bg-hover)]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-canvas)]">
                              {SECTION_ICON[item.id]}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                                {item.label}
                              </div>
                              <div className="truncate text-[11.5px] text-[var(--text-muted)]">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                        </button>
                      ))}
                    </div>
                  </section>
                ))}

              {filteredSections.length === 0 && (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Không tìm thấy mục cài đặt nào khớp “{searchQuery}”.
                </p>
              )}
            </motion.div>
          ) : (
            <motion.div
              key={`mobile-settings-sub-${activeSection}`}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 18 }}
              transition={{ duration: slideDuration }}
              data-testid={`mobile-settings-subview-${activeSection}`}
              className="mx-auto max-w-md space-y-4 pb-8"
            >
              {activeSection === 'personalization' &&
                masterInstructions &&
                onMasterInstructionsChange && (
                  <MasterInstructionsStudio
                    config={masterInstructions}
                    onChange={onMasterInstructionsChange}
                    onNotify={onNotify}
                  />
                )}

              {activeSection === 'general' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
                    <div className="text-xs font-semibold">Bề mặt giao diện</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'system', label: 'Hệ thống' },
                          { id: 'paper', label: 'Sáng Paper' },
                          { id: 'charcoal', label: 'Tối Charcoal' },
                          { id: 'midnight', label: 'Midnight' },
                          { id: 'sepia', label: 'Ấm Sepia' },
                        ] as Array<{ id: SurfaceThemeId; label: string }>
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            void updateSettings({
                              surfaceTheme: t.id,
                              theme: t.id === 'paper' || t.id === 'sepia' ? 'light' : 'dark',
                            })
                          }
                          className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium ${
                            (settings.surfaceTheme ?? 'charcoal') === t.id
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
                    <div className="text-xs font-semibold">Hiệu ứng chuyển cảnh (Motion)</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'smooth', label: 'Mượt' },
                          { id: 'minimal', label: 'Tối giản' },
                          { id: 'off', label: 'Tắt' },
                        ] as Array<{ id: MotionPreferenceSetting; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => void updateSettings({ motionPreference: m.id })}
                          className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                            (settings.motionPreference ?? 'smooth') === m.id
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeSection === 'quota' && (() => {
                const quota = computeUsageQuotaSnapshot({
                  messagesLast5h: Math.min(80, auditLogs.length * 2),
                  messagesLast7d: Math.min(
                    600,
                    (storageStats?.sessions ?? 0) * 12 + auditLogs.length * 4,
                  ),
                });
                return (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2">
                      <div className="flex justify-between text-xs font-medium">
                        <span>Cửa sổ 5 giờ</span>
                        <span className="font-mono tabular-nums">{quota.pct5h}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                        <div
                          className="h-full bg-[var(--accent-primary)]"
                          style={{ width: `${quota.pct5h}%` }}
                        />
                      </div>
                      <div className="flex justify-between pt-2 text-xs font-medium">
                        <span>Cửa sổ 7 ngày</span>
                        <span className="font-mono tabular-nums">{quota.pct7d}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${quota.pct7d}%` }}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !settings.preventSleep;
                        void updateSettings({ preventSleep: next });
                        onNotify(next ? 'Đã bật chống ngủ máy.' : 'Đã tắt chống ngủ máy.');
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 text-xs font-medium"
                    >
                      <span>Prevent Sleep (Wake Lock)</span>
                      <span className="text-[var(--accent-primary)]">
                        {settings.preventSleep ? 'Đang bật' : 'Đang tắt'}
                      </span>
                    </button>
                  </div>
                );
              })()}

              {activeSection === 'notifications' && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">Thông báo duyệt lệnh PC &amp; Check-in</div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Hiển thị chấm xanh dương &amp; thẻ duyệt nhanh trong Companion.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProactiveAlerts((v) => !v)}
                      className="min-h-[38px] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 font-medium"
                    >
                      {proactiveAlerts ? 'Đang bật' : 'Tắt'}
                    </button>
                  </div>
                </div>
              )}

              {activeSection === 'voice' && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
                  <div className="text-xs font-semibold">Giọng đọc Live Voice mặc định</div>
                  <div className="space-y-1.5">
                    {['Zephyr', 'Puck', 'Kore', 'Fenrir', 'Aoede'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => void updateSettings({ liveVoiceName: v })}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 text-xs font-medium ${
                          (settings.liveVoiceName || 'Zephyr') === v
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                        }`}
                      >
                        <span>{v}</span>
                        {(settings.liveVoiceName || 'Zephyr') === v && <span>Đang chọn</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeSection === 'safety_gp07' && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
                  <div className="text-xs font-semibold">Chính sách phê duyệt Local PC (GP-07)</div>
                  {(
                    [
                      { id: 'ask', label: 'Hỏi trước khi chạy (Khuyên dùng)' },
                      { id: 'safe', label: 'An toàn (Chỉ đọc)' },
                      { id: 'bounded_auto', label: 'Tự động có giới hạn' },
                    ] as Array<{ id: PermissionPolicyMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => void updateSettings({ localPermissionMode: mode.id })}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 text-xs font-medium ${
                        (settings.localPermissionMode ?? 'ask') === mode.id
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span>{mode.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {activeSection === 'security_auth' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                    <div className="min-w-0 text-xs">
                      <div className="truncate font-semibold">
                        {authUser ? authUser.displayName || authUser.email : 'Chế độ cục bộ'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {authUser ? 'Đang đồng bộ Cloud' : 'Chưa đăng nhập Google'}
                      </div>
                    </div>
                    {authUser ? (
                      <button
                        type="button"
                        onClick={() => void onSignOutGoogle()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3.5 text-xs font-medium"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Đăng xuất</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onSignInGoogle()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--btn-primary-bg)] px-3.5 text-xs font-medium text-[var(--btn-primary-fg)]"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Google</span>
                      </button>
                    )}
                  </div>
                  <EmailPasswordAuthPanel currentUser={authUser} onSuccessMessage={onNotify} />
                  <PinLockSettingsCard
                    pinRecord={pinRecord}
                    onPinRecordChange={(rec) => onPinRecordChange?.(rec)}
                    onLockNow={() => onLockNow?.()}
                    onNotify={onNotify}
                  />
                </div>
              )}

              {activeSection === 'local_pc' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
                    <div className="text-xs font-semibold">URL RON-SHO Bridge PC</div>
                    <input
                      type="url"
                      value={settings.bridgeBaseUrl}
                      onChange={(e) => void updateSettings({ bridgeBaseUrl: e.target.value })}
                      placeholder="http://localhost:8080"
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={settings.bridgeToken}
                      onChange={(e) => void updateSettings({ bridgeToken: e.target.value })}
                      placeholder="X-RON-BRIDGE-TOKEN"
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-xs"
                    />
                  </div>
                  <QrPairingCard bridgeBaseUrl={settings.bridgeBaseUrl} />
                </div>
              )}

              {activeSection === 'storage' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Hội thoại', val: storageStats?.sessions ?? 0 },
                    { label: 'Tài liệu', val: storageStats?.pages ?? 0 },
                    { label: 'Artifact', val: storageStats?.artifacts ?? 0 },
                    { label: 'Dự án', val: storageStats?.projects ?? 0 },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5"
                    >
                      <div className="text-[11px] text-[var(--text-muted)]">{s.label}</div>
                      <div className="mt-1 text-lg font-semibold tabular-nums">{s.val}</div>
                    </div>
                  ))}
                </div>
              )}

              {activeSection === 'vault_privacy' && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
                  <div className="text-xs font-semibold">Gemini API Key (BYOK · Lưu cục bộ)</div>
                  <input
                    type="password"
                    value={settings.geminiApiKey}
                    onChange={(e) => void updateSettings({ geminiApiKey: e.target.value })}
                    placeholder={
                      serverGeminiConfigured
                        ? 'Server đã cấu hình sẵn'
                        : 'Nhập AIza… nếu chạy bản tĩnh'
                    }
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-xs"
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Không bao giờ xuất API Key hoặc Bridge Token vào bản sao lưu JSON hay mã QR.
                  </p>
                </div>
              )}

              {activeSection === 'history_data' && (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => void onExportJson()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                    >
                      <Download className="h-4 w-4" />
                      <span>Xuất sao lưu JSON an toàn</span>
                    </button>
                    <button
                      type="button"
                      onClick={onTriggerImportJson}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Khôi phục từ tệp JSON</span>
                    </button>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs text-[var(--text-secondary)]">
                    Nhật ký kiểm toán hiện tại: <strong className="tabular-nums">{auditLogs.length}</strong> bản ghi.
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sticky Bottom Thumb-Zone Search Settings Pill */}
      {!activeSection && (
        <div className="safe-pb shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto flex max-w-md items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5">
            <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <input
              type="search"
              data-testid="mobile-settings-bottom-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm cài đặt (Search settings)…"
              aria-label="Tìm kiếm cài đặt"
              className="min-h-[36px] min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick [i] App Manifest & Version Info Bottom Sheet */}
      <AnimatePresence>
        {manifestSheetOpen && (
          <div
            data-testid="mobile-settings-manifest-sheet"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px]"
            onClick={() => setManifestSheetOpen(false)}
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
              transition={{ duration: slideDuration }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold">{manifest.appName}</div>
                <button
                  type="button"
                  onClick={() => setManifestSheetOpen(false)}
                  aria-label="Đóng thông tin Manifest"
                  className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 font-mono text-xs text-[var(--accent-primary)]">
                Phiên bản: {manifest.version}
              </div>
              <div className="mt-3 space-y-1.5 text-xs text-[var(--text-secondary)]">
                <div>Frontend Modules: {manifest.frontendModules.length}</div>
                <div>Backend API Routes: {manifest.backendRoutes.length}</div>
                <div>Storage Layers: {manifest.storageLayers.length}</div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
