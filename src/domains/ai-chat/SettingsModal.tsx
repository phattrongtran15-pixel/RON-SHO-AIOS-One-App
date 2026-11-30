import React, { useRef, useState } from 'react';
import {
  Activity,
  Download,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  GEMINI_MODELS,
  pingBridgeHealth,
  pingOllamaHealth,
} from '../../core/aiGateway';
import { db, exportAllData, importAllData, type FullBackupPayload } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type { AppSettings, AuditLog, GeminiModelId, ProviderId } from '../../core/types';
import { usePWAInstall } from '../../core/usePWAInstall';
import { Modal } from '../../components/Modal';

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'providers' | 'backup' | 'audit';
  onClose: () => void;
  settings: AppSettings;
  serverGeminiConfigured: boolean;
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
  auditLogs,
  onBridgeStatusChange,
  onNotify,
}) => {
  const [tab, setTab] = useState<'providers' | 'backup' | 'audit'>(initialTab);
  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  const [bridgeStatusMsg, setBridgeStatusMsg] = useState('');
  const [bridgeChecking, setBridgeChecking] = useState(false);
  const [ollamaStatusMsg, setOllamaStatusMsg] = useState('');
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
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
      {/* Tabs */}
      <div className="mb-5 flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1">
        {[
          { id: 'providers', label: 'Nhà cung cấp AI' },
          { id: 'backup', label: 'Sao lưu & Ứng dụng' },
          { id: 'audit', label: `Nhật ký (${auditLogs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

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

          {/* Gemini Cloud Config */}
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                1. Gemini Cloud 24/7
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                {settings.geminiApiKey.trim()
                  ? 'Đang dùng khóa BYOK cục bộ'
                  : serverGeminiConfigured
                    ? 'Sẵn sàng qua khóa Cloud máy chủ'
                    : 'Chưa cấu hình khóa API'}
              </span>
            </div>

            <div>
              <label
                htmlFor="settings-gemini-key"
                className="mb-1 block text-xs text-[var(--text-muted)]"
              >
                Khóa API cá nhân BYOK (lưu cục bộ trên IndexedDB trình duyệt, để trống nếu dùng máy chủ)
              </label>
              <input
                id="settings-gemini-key"
                type="password"
                value={settings.geminiApiKey}
                onChange={(e) => updateSettings({ geminiApiKey: e.target.value })}
                placeholder="AIza…"
                autoComplete="off"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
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
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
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
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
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
