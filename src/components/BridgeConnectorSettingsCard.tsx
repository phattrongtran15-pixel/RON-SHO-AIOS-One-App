import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Laptop,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import { BRIDGE_PRESETS, pingBridgeLive } from '../core/bridgeLiveClient';
import { formatViDateTime } from '../core/logic';

interface BridgeConnectorSettingsCardProps {
  bridgeBaseUrl: string;
  bridgeToken: string;
  bridgeConnected: boolean | null;
  bridgeLastSyncedAt?: number | null;
  onUpdateBridge: (patch: { bridgeBaseUrl?: string; bridgeToken?: string }) => Promise<void> | void;
  onBridgeStatusChange: (connected: boolean, syncedAt?: number | null) => void;
  onNotify?: (msg: string) => void;
}

export const BridgeConnectorSettingsCard: React.FC<BridgeConnectorSettingsCardProps> = ({
  bridgeBaseUrl,
  bridgeToken,
  bridgeConnected,
  bridgeLastSyncedAt,
  onUpdateBridge,
  onBridgeStatusChange,
  onNotify,
}) => {
  const [showToken, setShowToken] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [localSyncedAt, setLocalSyncedAt] = useState<number | null>(bridgeLastSyncedAt ?? null);

  const bridgeConfigured = Boolean(bridgeBaseUrl.trim());
  const isLive = bridgeConfigured && bridgeConnected === true;

  const handlePing = async (overrideUrl?: string) => {
    const targetUrl = overrideUrl ?? bridgeBaseUrl;
    setChecking(true);
    setStatusMessage('Đang ping /health trên RON-AIOS-Bridge-8001…');
    const snap = await pingBridgeLive(targetUrl, bridgeToken);
    setChecking(false);
    setLastLatencyMs(snap.latencyMs);
    setLocalSyncedAt(snap.lastSyncedAt);
    onBridgeStatusChange(snap.connected, snap.lastSyncedAt);
    if (snap.connected) {
      const msg = `LIVE_BRIDGE kết nối thật (${snap.latencyMs}ms${snap.version ? ` · v${snap.version}` : ''})`;
      setStatusMessage(msg);
      onNotify?.(msg);
    } else {
      const msg = `BRIDGE_OFFLINE: ${snap.error || 'Không phản hồi — giữ trạng thái tĩnh GP-02.'}`;
      setStatusMessage(msg);
      onNotify?.(msg);
    }
  };

  const handleSelectPreset = async (baseUrl: string, label: string) => {
    await onUpdateBridge({ bridgeBaseUrl: baseUrl });
    setStatusMessage(`Đã chọn ${label}. Đang kiểm tra kết nối thật…`);
    await handlePing(baseUrl);
  };

  const handleClearOffline = async () => {
    await onUpdateBridge({ bridgeBaseUrl: '' });
    onBridgeStatusChange(false, Date.now());
    setStatusMessage('Đã ngắt cấu hình Bridge PC (BRIDGE_OFFLINE · bridgeConfigured: false).');
    onNotify?.('Đã chuyển sang chế độ không kết nối Bridge (GP-02 trung thực).');
  };

  const effectiveSyncedAt = localSyncedAt ?? bridgeLastSyncedAt ?? null;

  return (
    <div
      data-testid="bridge-connector-settings-card"
      className="space-y-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            RON-AIOS-Bridge-8001 Connector (GP-02 Trung thực)
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Chuyển nhanh Localhost 8001 hoặc Tailscale HTTPS · tự ping healthcheck khi mở ứng dụng.
          </div>
        </div>
        <span
          data-testid="bridge-connector-status-badge"
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
            isLive
              ? 'bg-emerald-500/15 text-emerald-400'
              : 'bg-amber-500/15 text-amber-400'
          }`}
        >
          {isLive ? (
            <>
              <CheckCircle2 className="h-3 w-3" />
              <span>LIVE_BRIDGE</span>
            </>
          ) : (
            <>
              <ShieldAlert className="h-3 w-3" />
              <span>BRIDGE_OFFLINE</span>
            </>
          )}
        </span>
      </div>

      {/* Quick Presets: Local 127.0.0.1:8001 & Tailscale HTTPS */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {BRIDGE_PRESETS.map((preset) => {
          const active = bridgeBaseUrl.trim().replace(/\/+$/, '') === preset.baseUrl;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`bridge-preset-${preset.id}`}
              onClick={() => void handleSelectPreset(preset.baseUrl, preset.label)}
              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-forest-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
              }`}
            >
              {preset.id === 'local_8001' ? (
                <Laptop className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              ) : (
                <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {preset.label}
                </div>
                <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  {preset.baseUrl}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* URL + Bearer Token Inputs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="bridge-base-url-input"
            className="block text-[11px] font-medium text-[var(--text-secondary)]"
          >
            Bridge Base URL
          </label>
          <input
            id="bridge-base-url-input"
            data-testid="bridge-base-url-input"
            type="url"
            value={bridgeBaseUrl}
            onChange={(e) => void onUpdateBridge({ bridgeBaseUrl: e.target.value })}
            placeholder="http://127.0.0.1:8001 hoặc https://ronaios.tailf358c7.ts.net"
            className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="bridge-bearer-token-input"
            className="block text-[11px] font-medium text-[var(--text-secondary)]"
          >
            Bearer Token (lưu cục bộ, không xuất ra backup)
          </label>
          <div className="relative mt-1">
            <input
              id="bridge-bearer-token-input"
              data-testid="bridge-bearer-token-input"
              type={showToken ? 'text' : 'password'}
              value={bridgeToken}
              onChange={(e) => void onUpdateBridge({ bridgeToken: e.target.value })}
              placeholder="Bearer / X-RON-BRIDGE-TOKEN"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-2 pr-9 pl-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              aria-label={showToken ? 'Ẩn Bridge Token' : 'Hiện Bridge Token'}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Actions + Telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="bridge-ping-btn"
            disabled={checking}
            onClick={() => void handlePing()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>Ping Healthcheck</span>
          </button>
          {bridgeConfigured && (
            <button
              type="button"
              data-testid="bridge-disconnect-btn"
              onClick={() => void handleClearOffline()}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span>Ngắt kết nối</span>
            </button>
          )}
        </div>
        <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
          bridgeConfigured: <strong>{String(bridgeConfigured)}</strong>
          {effectiveSyncedAt ? ` · Đồng bộ: ${formatViDateTime(effectiveSyncedAt)}` : ''}
          {lastLatencyMs !== null ? ` · ${lastLatencyMs}ms` : ''}
        </div>
      </div>

      {statusMessage && (
        <div
          data-testid="bridge-status-message"
          className={`rounded-lg border px-3 py-2 text-[11.5px] ${
            isLive
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          {statusMessage}
        </div>
      )}
    </div>
  );
};
