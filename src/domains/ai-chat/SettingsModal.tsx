import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  Users,
  Workflow,
} from 'lucide-react';
import {
  GEMINI_MODELS,
  pingBridgeHealth,
  pingOllamaHealth,
} from '../../core/aiGateway';
import { db, exportAllData, importAllData, type FullBackupPayload } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type { AppSettings, AuditLog, GeminiModelId, ProviderId, WorkspaceRole } from '../../core/types';
import { usePWAInstall } from '../../core/usePWAInstall';
import { Modal } from '../../components/Modal';

export type SettingsModalTab = 'providers' | 'admin' | 'backup' | 'audit';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsModalTab;
  onClose: () => void;
  settings: AppSettings;
  serverGeminiConfigured: boolean;
  authUser: User | null;
  workspaceRole?: WorkspaceRole;
  onChangeWorkspaceRole?: (role: WorkspaceRole) => void;
  onOpenLayer3View?: (target: 'automation' | 'customize' | 'system-checkpoints' | 'system-uat' | 'system-runtime') => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  auditLogs: AuditLog[];
  onBridgeStatusChange: (connected: boolean) => void;
  onNotify: (msg: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'providers',
  onClose,
  settings,
  serverGeminiConfigured,
  authUser,
  workspaceRole = 'owner',
  onChangeWorkspaceRole,
  onOpenLayer3View,
  onSignInGoogle,
  onSignOutGoogle,
  auditLogs,
  onBridgeStatusChange,
  onNotify,
}) => {
  const [tab, setTab] = useState<SettingsModalTab>(initialTab);
  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState('');
  const [bridgeChecking, setBridgeChecking] = useState(false);
  const [ollamaStatusMsg, setOllamaStatusMsg] = useState('');
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const updateSettings = async (patch: Partial<AppSettings>) => {
    await db.settings.update('primary', patch);
  };

  const handleTestBridge = async () => {
    setBridgeChecking(true);
    setBridgeStatusMsg('Đang kiểm tra /api/v2/chatbot/health…');
    const result = await pingBridgeHealth(settings.bridgeBaseUrl, settings.bridgeToken);
    setBridgeChecking(false);
    setBridgeStatusMsg(result.message);
    onBridgeStatusChange(result.connected);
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
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ron-sho-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Đã xuất toàn bộ dữ liệu IndexedDB ra tệp JSON.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      await importAllData(parsed);
      onNotify('Đã khôi phục toàn bộ dữ liệu từ bản sao lưu JSON.');
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'Tệp JSON sao lưu không hợp lệ.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const clearAuditLogs = async () => {
    await db.audit_logs.clear();
    onNotify('Đã xóa lịch sử nhật ký kiểm toán.');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cài đặt hệ thống"
      subtitle="Nhà cung cấp AI, kết nối cục bộ, sao lưu dữ liệu và nhật ký kiểm toán."
      maxWidthClass="max-w-2xl"
    >
      {/* Neutral Segmented Tabs */}
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 sm:grid-cols-4">
        {(
          [
            { id: 'providers', label: 'AI & Kết nối' },
            { id: 'admin', label: 'Quản trị & Vai trò' },
            { id: 'backup', label: 'Sao lưu & PWA' },
            { id: 'audit', label: `Nhật ký (${auditLogs.length})` },
          ] as Array<{ id: SettingsModalTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`settings-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] truncate rounded-[8px] px-2 py-1.5 text-[11px] font-medium transition-colors sm:min-h-0 sm:px-3 sm:text-xs ${
              tab === t.id
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 2: Admin & Team Roles (Layer 3 Hub) */}
      {tab === 'admin' && (
        <div className="space-y-5">
          {/* Team Role Switcher (Safely moved out of Sidebar frontline) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Users className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Phân quyền Vai trò nhóm (Workspace Role)</span>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Chọn vai trò làm việc hiện tại để kiểm soát quyền tạo/sửa/xóa dự án. Đã đưa ra khỏi mặt tiền Sidebar để tránh bấm nhầm tự khóa quyền.
                </p>
              </div>
            </div>
            <div
              data-testid="settings-role-switcher"
              role="group"
              aria-label="Chọn vai trò nhóm làm việc"
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {(
                [
                  {
                    id: 'owner' as WorkspaceRole,
                    title: 'Owner (Chủ sở hữu)',
                    desc: 'Toàn quyền dự án, tự động hóa & System Control',
                  },
                  {
                    id: 'manager' as WorkspaceRole,
                    title: 'Manager (Quản lý)',
                    desc: 'Quản trị dự án, tài liệu & thư viện kỹ năng',
                  },
                  {
                    id: 'member' as WorkspaceRole,
                    title: 'Member (Thành viên)',
                    desc: 'Soạn thảo tài liệu & cộng tác cùng AI',
                  },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onChangeWorkspaceRole?.(r.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                    workspaceRole === r.id
                      ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{r.title}</span>
                  <span className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                    {r.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Layer 3 Quick Launchers: Automation · Customize · System Control */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              Phân hệ Quản trị &amp; Hệ thống (Lớp 3)
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                data-testid="admin-open-automation"
                onClick={() => {
                  onClose();
                  onOpenLayer3View?.('automation');
                }}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <Workflow className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Tự động hóa (Automation)</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Pipeline đa bước, Triggers Webhook/Bridge và Bộ lập lịch chạy nền máy chủ.
                  </div>
                </div>
              </button>

              <button
                type="button"
                data-testid="admin-open-customize"
                onClick={() => {
                  onClose();
                  onOpenLayer3View?.('customize');
                }}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Tùy chỉnh AI (Roles &amp; Context)</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Quản lý Vai trò AI, Tri thức nền, Lệnh tắt (/) và Đội ngũ AI.
                  </div>
                </div>
              </button>

              <button
                type="button"
                data-testid="admin-open-checkpoints"
                onClick={() => {
                  onClose();
                  onOpenLayer3View?.('system-checkpoints');
                }}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">System Control · 30 Checkpoints Ship</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Kiểm chứng trực tiếp trạng thái hệ thống chuẩn trung thực GP-07.
                  </div>
                </div>
              </button>

              <button
                type="button"
                data-testid="admin-open-uat"
                onClick={() => {
                  onClose();
                  onOpenLayer3View?.('system-uat');
                }}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Danh mục 38 Tính năng &amp; Test UAT</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Nghiệm thu 30 kịch bản vận hành thực tế và xuất file Excel (.xlsx).
                  </div>
                </div>
              </button>

              <button
                type="button"
                data-testid="admin-open-runtime"
                onClick={() => {
                  onClose();
                  onOpenLayer3View?.('system-runtime');
                }}
                className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] sm:col-span-2"
              >
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">Runtime &amp; Trạng thái kết nối</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Kiểm tra máy chủ Express, Gemini Cloud, Bridge PC, Ollama và Firestore Sync.
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 1: Providers */}
      {tab === 'providers' && (
        <div className="space-y-5">
          {/* Active Provider Switch */}
          <div>
            <label className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">
              Nguồn AI đang hoạt động
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'gemini', label: 'Gemini Cloud 24/7' },
                { id: 'bridge', label: 'RON-SHO Bridge PC' },
                { id: 'ollama', label: 'Ollama Local' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateSettings({ activeProvider: p.id as ProviderId })}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                    settings.activeProvider === p.id
                      ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Account & Cloud Sync */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Tài khoản Google & Đồng bộ đám mây
              </h3>
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                {authUser
                  ? `Đã đăng nhập: ${authUser.email || authUser.displayName || 'Tài khoản Google'}`
                  : 'Đăng nhập bằng Google để tự động lưu và đồng bộ tài liệu, dự án và hội thoại trên nhiều thiết bị.'}
              </p>
            </div>
            {authUser ? (
              <button
                type="button"
                onClick={() => void onSignOutGoogle()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Đăng xuất</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90 whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Đăng nhập Google</span>
              </button>
            )}
          </div>

          {/* Gemini Cloud Config */}
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                1. Gemini Cloud 24/7
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                {serverGeminiConfigured
                  ? 'Đã kết nối tự động qua máy chủ'
                  : settings.geminiApiKey.trim()
                    ? 'Đang dùng khóa cục bộ (trình duyệt)'
                    : 'Cần cấu hình khóa API'}
              </span>
            </div>

            <div>
              <label
                htmlFor="ron-gemini-api-key"
                className="mb-1 block text-xs text-[var(--text-muted)]"
              >
                Gemini API Key cục bộ (dùng trực tiếp khi chạy trên GitHub Pages tĩnh)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="ron-gemini-api-key"
                  type={showApiKey ? 'text' : 'password'}
                  value={settings.geminiApiKey}
                  onChange={(e) => updateSettings({ geminiApiKey: e.target.value })}
                  placeholder="Nhập khóa Gemini cá nhân (chỉ lưu cục bộ trong IndexedDB)…"
                  autoComplete="off"
                  className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:outline-none md:min-h-0"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  aria-label={showApiKey ? 'Ẩn khóa API' : 'Hiện khóa API'}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:min-w-0 md:h-9 md:w-9"
                >
                  {showApiKey ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Khóa chỉ lưu trên trình duyệt của anh, không bao giờ gắn cứng vào mã nguồn. Khi chạy trên máy chủ đầy đủ, ứng dụng ưu tiên kết nối máy chủ tự động.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Mô hình mặc định
                </label>
                <select
                  aria-label="Mô hình Gemini mặc định"
                  value={settings.defaultModel}
                  onChange={(e) =>
                    updateSettings({ defaultModel: e.target.value as GeminiModelId })
                  }
                  className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none md:min-h-0"
                >
                  {GEMINI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Giọng nói Live API
                </label>
                <select
                  aria-label="Giọng nói Gemini Live"
                  value={settings.liveVoiceName}
                  onChange={(e) => updateSettings({ liveVoiceName: e.target.value })}
                  className="min-h-[44px] w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none md:min-h-0"
                >
                  {['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between pt-1 text-xs text-[var(--text-secondary)]">
              <span>Cho phép AI đề xuất gọi công cụ Bridge PC / Webhook (luôn yêu cầu phê duyệt)</span>
              <input
                type="checkbox"
                checked={settings.enableAgentTools}
                onChange={(e) => updateSettings({ enableAgentTools: e.target.checked })}
                className="h-4 w-4 accent-[var(--text-primary)]"
              />
            </label>
          </div>

          {/* Bridge PC Config */}
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                2. RON-SHO Bridge PC
              </h3>
              <button
                type="button"
                disabled={bridgeChecking}
                onClick={handleTestBridge}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{bridgeChecking ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">Base URL</label>
                <input
                  type="url"
                  value={settings.bridgeBaseUrl}
                  onChange={(e) => updateSettings({ bridgeBaseUrl: e.target.value })}
                  placeholder="http://192.168.1.10:8080"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  X-RON-BRIDGE-TOKEN
                </label>
                <input
                  type="password"
                  value={settings.bridgeToken}
                  onChange={(e) => updateSettings({ bridgeToken: e.target.value })}
                  placeholder="Token xác thực Bridge"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
            </div>
            {bridgeStatusMsg && (
              <p className="text-xs text-[var(--text-secondary)]">{bridgeStatusMsg}</p>
            )}
          </div>

          {/* Ollama Local Config */}
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                3. Ollama Local
              </h3>
              <button
                type="button"
                disabled={ollamaChecking}
                onClick={handleTestOllama}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{ollamaChecking ? 'Đang kiểm tra…' : 'Kiểm tra Ollama'}</span>
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">Base URL</label>
                <input
                  type="url"
                  value={settings.ollamaBaseUrl}
                  onChange={(e) => updateSettings({ ollamaBaseUrl: e.target.value })}
                  placeholder="http://localhost:11434"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">Tên mô hình</label>
                <input
                  type="text"
                  value={settings.ollamaModel}
                  onChange={(e) => updateSettings({ ollamaModel: e.target.value })}
                  placeholder="llama3.2"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>
            </div>
            {ollamaStatusMsg && (
              <p className="text-xs text-[var(--text-secondary)]">{ollamaStatusMsg}</p>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Backup & PWA */}
      {tab === 'backup' && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Sao lưu & Khôi phục toàn bộ dữ liệu (JSON)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Bao gồm toàn bộ 12 bảng Dexie IndexedDB: phiên trò chuyện, dự án, Canvas, tài liệu nguồn, vai trò, tri thức nền, lệnh tắt, pipeline, triggers, nhật ký và cài đặt.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Xuất bản sao lưu JSON</span>
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportJson}
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Khôi phục từ JSON</span>
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Cài đặt ứng dụng (PWA)
              </h3>
            </div>

            {isInstalled ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Ứng dụng đang chạy ở chế độ độc lập (Standalone PWA).
              </p>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Cài đặt RON-SHO lên thiết bị</span>
              </button>
            ) : isIOS ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Hướng dẫn cài trên iPhone / iPad
                </button>
                {showIOSGuide && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    1. Nhấn nút Chia sẻ (Share) trên thanh công cụ Safari.
                    <br />
                    2. Cuộn xuống và chọn “Thêm vào Màn hình chính” (Add to Home Screen).
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Mở trên Chrome, Edge hoặc Safari di động để cài đặt RON-SHO thành ứng dụng độc lập hoạt động ngoại tuyến.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Audit Logs */}
      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">
              Ghi nhận mọi lệnh Bridge PC, Webhook và quyết định phê duyệt/từ chối.
            </span>
            {auditLogs.length > 0 && (
              <button
                type="button"
                onClick={clearAuditLogs}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Xóa nhật ký</span>
              </button>
            )}
          </div>

          {auditLogs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] py-10 text-center text-xs text-[var(--text-muted)]">
              Chưa có hành động bên ngoài nào được ghi nhận.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)]">
              {auditLogs.slice(0, 50).map((log) => (
                <div key={log.id} className="space-y-1 bg-[var(--bg-canvas)] px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-primary)]">{log.action}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {log.decision === 'approved'
                        ? 'Đã cho phép'
                        : log.decision === 'denied'
                          ? 'Đã từ chối'
                          : log.decision === 'error'
                            ? 'Lỗi'
                            : 'Thực thi'}{' '}
                      · {formatViDateTime(log.timestamp)}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {log.target}
                  </div>
                  {log.detail && (
                    <div className="text-[11px] text-[var(--text-secondary)]">{log.detail}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
