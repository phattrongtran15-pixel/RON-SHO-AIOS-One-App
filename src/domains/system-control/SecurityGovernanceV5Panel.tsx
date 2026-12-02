import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Moon,
  Network,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { executeHttpViaProxy } from '../../core/aiGateway';
import { createId, db, logAudit } from '../../core/db';
import {
  computeUsageQuotaSnapshot,
  DEFAULT_MCP_CONNECTORS,
  detectTranscriptSecrets,
  maskSecretDlp,
  type ConnectorPolicyState,
  type McpConnectorRecord,
  type McpScope,
  type ToolConnectorPolicy,
  type VaultSecretItem,
} from '../../core/securityGovernanceV5';
import type { AppSettings } from '../../core/types';

interface SecurityGovernanceV5PanelProps {
  settings: AppSettings;
  onNotify?: (msg: string) => void;
}

const POLICY_STATE_OPTIONS: ReadonlyArray<{ id: ConnectorPolicyState; label: string }> = [
  { id: 'always_allow', label: 'Always Allow' },
  { id: 'auto_review', label: 'Auto-Review' },
  { id: 'needs_approval', label: 'Needs Approval' },
  { id: 'blocked', label: 'Blocked' },
];

const MCP_STORAGE_KEY = 'ronsho_mcp_connectors_v5';

function loadMcpConnectors(): McpConnectorRecord[] {
  try {
    const raw = localStorage.getItem(MCP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as McpConnectorRecord[];
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_MCP_CONNECTORS.map((m) => ({ ...m }));
}

export const SecurityGovernanceV5Panel: React.FC<SecurityGovernanceV5PanelProps> = ({
  settings,
  onNotify,
}) => {
  const policies =
    useLiveQuery(() => db.connector_policies.toArray(), []) ?? [];
  const vaultSecrets =
    useLiveQuery(
      () => db.vault_secrets.toArray().then((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      [],
    ) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];

  const [mcpList, setMcpList] = useState<McpConnectorRecord[]>(() => loadMcpConnectors());
  const [newMcpName, setNewMcpName] = useState('');
  const [newMcpEndpoint, setNewMcpEndpoint] = useState('');
  const [newMcpScope, setNewMcpScope] = useState<McpScope>('local_only');
  const [checkingMcpId, setCheckingMcpId] = useState<string | null>(null);

  // Vault add form
  const [vaultLabel, setVaultLabel] = useState('');
  const [vaultCategory, setVaultCategory] = useState<VaultSecretItem['category']>('bridge_token');
  const [vaultValue, setVaultValue] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [guardProbe, setGuardProbe] = useState('');

  // Wake Lock (Prevent Sleep)
  const [wakeLockActive, setWakeLockActive] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(MCP_STORAGE_KEY, JSON.stringify(mcpList));
    } catch {
      // ignore storage errors
    }
  }, [mcpList]);

  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    const enabled = Boolean(settings.preventSleep);
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (enabled && nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((s) => {
          sentinel = s;
          setWakeLockActive(true);
        })
        .catch(() => setWakeLockActive(false));
    } else {
      setWakeLockActive(false);
    }
    return () => {
      void sentinel?.release?.().catch(() => {});
    };
  }, [settings.preventSleep]);

  const usageSnapshot = useMemo(() => {
    const now = Date.now();
    const fiveHoursAgo = now - 5 * 60 * 60 * 1000;
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    let m5h = 0;
    let m7d = 0;
    for (const s of sessions) {
      for (const m of s.messages) {
        if (m.role !== 'user') continue;
        if (m.createdAt >= fiveHoursAgo) m5h += 1;
        if (m.createdAt >= sevenDaysAgo) m7d += 1;
      }
    }
    return computeUsageQuotaSnapshot({
      messagesLast5h: m5h,
      messagesLast7d: m7d,
      now,
    });
  }, [sessions]);

  const guardResult = useMemo(() => detectTranscriptSecrets(guardProbe), [guardProbe]);

  const handleUpdatePolicy = async (
    policy: ToolConnectorPolicy,
    patch: Partial<ToolConnectorPolicy>,
  ) => {
    await db.connector_policies.put({
      ...policy,
      ...patch,
      updatedAt: Date.now(),
    });
    await logAudit({
      action: 'v5_connector_policy_update',
      target: policy.label,
      decision: 'executed',
      detail: `State=${patch.state ?? policy.state} · RunCap=${patch.dailyRunCap ?? policy.dailyRunCap}`,
    });
    onNotify?.(`Đã cập nhật chính sách "${policy.label}".`);
  };

  const handleAddVaultSecret = async () => {
    if (!vaultLabel.trim() || !vaultValue.trim()) {
      onNotify?.('Nhập đủ tên khóa và giá trị bí mật.');
      return;
    }
    const item: VaultSecretItem = {
      id: createId('vault'),
      label: vaultLabel.trim(),
      category: vaultCategory,
      value: vaultValue.trim(),
      maskedPreview: maskSecretDlp(vaultValue.trim()),
      updatedAt: Date.now(),
    };
    await db.vault_secrets.put(item);
    setVaultLabel('');
    setVaultValue('');
    onNotify?.(`Đã lưu "${item.label}" vào Credentials Vault (đã bật che DLP).`);
  };

  const handleAddMcp = () => {
    if (!newMcpName.trim() || !newMcpEndpoint.trim()) {
      onNotify?.('Nhập tên và địa chỉ endpoint MCP.');
      return;
    }
    const next: McpConnectorRecord = {
      id: createId('mcp'),
      name: newMcpName.trim(),
      provider: 'custom',
      endpoint: newMcpEndpoint.trim(),
      scope: newMcpScope,
      enabled: true,
      status: 'unverified',
    };
    setMcpList((prev) => [next, ...prev]);
    setNewMcpName('');
    setNewMcpEndpoint('');
    onNotify?.(`Đã thêm MCP Connector "${next.name}".`);
  };

  const handleProbeMcp = async (item: McpConnectorRecord) => {
    setCheckingMcpId(item.id);
    try {
      const res = await executeHttpViaProxy({
        url: item.endpoint,
        method: 'GET',
        targetKind: item.scope === 'local_only' ? 'bridge_action' : 'webhook',
      });
      const connected = Boolean(res.ok && res.status >= 200 && res.status < 500);
      setMcpList((prev) =>
        prev.map((m) =>
          m.id === item.id
            ? { ...m, status: connected ? 'connected' : 'offline', lastCheckedAt: Date.now() }
            : m,
        ),
      );
      onNotify?.(
        connected
          ? `MCP "${item.name}" phản hồi thật (HTTP ${res.status}).`
          : `MCP "${item.name}" chưa kết nối được (${res.error || `HTTP ${res.status}`}).`,
      );
    } catch {
      setMcpList((prev) =>
        prev.map((m) =>
          m.id === item.id ? { ...m, status: 'offline', lastCheckedAt: Date.now() } : m,
        ),
      );
      onNotify?.(`MCP "${item.name}" đang ngoại tuyến (không giả lập kết nối).`);
    } finally {
      setCheckingMcpId(null);
    }
  };

  return (
    <div data-testid="security-governance-v5-panel" className="mx-auto max-w-5xl space-y-6">
      {/* 1. Quota & Usage Meter + Prevent Sleep */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-[14.5px] font-semibold">
              Quota &amp; Usage Meter · Prevent Sleep (Wake Lock)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[12px]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                data-testid="prevent-sleep-toggle"
                checked={Boolean(settings.preventSleep)}
                onChange={(e) => {
                  void db.settings.update('primary', { preventSleep: e.target.checked });
                  onNotify?.(
                    e.target.checked
                      ? 'Đã bật Prevent Sleep (Wake Lock khi trình duyệt hỗ trợ).'
                      : 'Đã tắt Prevent Sleep.',
                  );
                }}
              />
              <Moon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Prevent Sleep ({wakeLockActive ? 'Đang giữ sáng' : 'Sẵn sàng'})</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(settings.creditOverageEnabled)}
                onChange={(e) =>
                  void db.settings.update('primary', { creditOverageEnabled: e.target.checked })
                }
              />
              <span>Credit Overage</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium">Hạn mức phiên 5 giờ</span>
              <span className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {usageSnapshot.pct5h}% · Reset sau {usageSnapshot.reset5hLabel}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className="h-full bg-[var(--accent-primary)] transition-all"
                style={{ width: `${usageSnapshot.pct5h}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5 rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium">Hạn mức tuần 7 ngày</span>
              <span className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {usageSnapshot.pct7d}% · Reset sau {usageSnapshot.reset7dLabel}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${usageSnapshot.pct7d}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. 4-State Per-Tool Connector Policy Matrix + Spend & Scope Hard Caps */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h2 className="text-[14.5px] font-semibold">
              4-State Per-Tool Connector Policy &amp; Spend/Scope Hard Caps
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Phân quyền độc lập 4 trạng thái (Always Allow · Auto-Review · Needs Approval · Blocked) kèm trần cứng token &amp; lượt chạy mỗi ngày.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {policies.map((pol) => (
            <div
              key={pol.id}
              data-testid={`connector-policy-${pol.toolKey}`}
              className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">{pol.label}</div>
                <div className="text-[11.5px] text-[var(--text-muted)]">{pol.description}</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <label className="inline-flex items-center gap-1">
                    <span>Trần token/ngày:</span>
                    <input
                      type="number"
                      min={1000}
                      step={10000}
                      value={pol.dailyTokenCap}
                      onChange={(e) =>
                        void handleUpdatePolicy(pol, {
                          dailyTokenCap: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-24 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>Lượt/ngày:</span>
                    <input
                      type="number"
                      min={1}
                      value={pol.dailyRunCap}
                      onChange={(e) =>
                        void handleUpdatePolicy(pol, {
                          dailyRunCap: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-16 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px]"
                    />
                  </label>
                  <span>Phạm vi: {pol.allowedScopes.join(', ')}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                {POLICY_STATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`policy-btn-${pol.toolKey}-${opt.id}`}
                    onClick={() => void handleUpdatePolicy(pol, { state: opt.id })}
                    className={`whitespace-nowrap rounded-[7px] border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
                      pol.state === opt.id
                        ? opt.id === 'blocked'
                          ? 'border-red-500/50 bg-red-500/15 text-red-400'
                          : 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'border-transparent bg-[var(--bg-elevated)]/60 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. MCP Connectors Registry */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex items-center gap-2">
          <Network className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h2 className="text-[14.5px] font-semibold">MCP Connectors Registry</h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Quản lý kết nối MCP (RON-SHO Bridge, Notion, NotebookLM, Obsidian, GitHub) với kiểm tra sức khỏe trung thực.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr_140px_auto]">
          <input
            type="text"
            value={newMcpName}
            onChange={(e) => setNewMcpName(e.target.value)}
            placeholder="Tên MCP Server..."
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
          />
          <input
            type="text"
            value={newMcpEndpoint}
            onChange={(e) => setNewMcpEndpoint(e.target.value)}
            placeholder="http://localhost:8080/api/v2/mcp"
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px]"
          />
          <select
            value={newMcpScope}
            onChange={(e) => setNewMcpScope(e.target.value as McpScope)}
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[12px]"
          >
            <option value="local_only">Local only</option>
            <option value="cloud_only">Cloud only</option>
            <option value="local_and_cloud">Local &amp; Cloud</option>
          </select>
          <button
            type="button"
            onClick={handleAddMcp}
            className="inline-flex items-center justify-center gap-1 rounded-[8px] bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm MCP</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          {mcpList.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-[12px]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  <span>{m.name}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">· {m.scope}</span>
                  <span
                    className={`text-[11px] ${
                      m.status === 'connected'
                        ? 'text-emerald-400'
                        : m.status === 'offline'
                          ? 'text-red-400'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    · {m.status === 'connected' ? 'Đã kết nối' : m.status === 'offline' ? 'Ngoại tuyến' : 'Chưa kiểm tra'}
                  </span>
                </div>
                <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">{m.endpoint}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={checkingMcpId === m.id}
                  onClick={() => void handleProbeMcp(m)}
                  className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-hairline)] px-2.5 text-[11.5px] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${checkingMcpId === m.id ? 'animate-spin' : ''}`} />
                  <span>Kiểm tra</span>
                </button>
                <label className="inline-flex items-center gap-1 text-[11.5px]">
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    onChange={(e) =>
                      setMcpList((prev) =>
                        prev.map((x) => (x.id === m.id ? { ...x, enabled: e.target.checked } : x)),
                      )
                    }
                  />
                  <span>Bật</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Credentials Vault (DLP) & Transcript Secret Guard */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h2 className="text-[14.5px] font-semibold">
              Credentials Vault (DLP) &amp; Transcript Secret Guard
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Lưu API Key, Bridge Token, Webhook Secret tách khỏi khung chat (tự redact khi sao lưu JSON) và chặn dán bí mật vào chat.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[170px_150px_1fr_auto]">
          <input
            type="text"
            data-testid="vault-label-input"
            value={vaultLabel}
            onChange={(e) => setVaultLabel(e.target.value)}
            placeholder="Tên khóa (VD: Bridge Token)"
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px]"
          />
          <select
            value={vaultCategory}
            onChange={(e) => setVaultCategory(e.target.value as VaultSecretItem['category'])}
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[12px]"
          >
            <option value="gemini_api">Gemini API Key</option>
            <option value="bridge_token">Bridge Token</option>
            <option value="webhook_secret">Webhook Secret</option>
            <option value="mcp_token">MCP Token</option>
            <option value="custom">Khác</option>
          </select>
          <input
            type="password"
            data-testid="vault-value-input"
            value={vaultValue}
            onChange={(e) => setVaultValue(e.target.value)}
            placeholder="Giá trị bí mật (che DLP tự động)..."
            className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px]"
          />
          <button
            type="button"
            data-testid="vault-add-btn"
            onClick={() => void handleAddVaultSecret()}
            className="inline-flex items-center justify-center gap-1 rounded-[8px] bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Lưu Vault</span>
          </button>
        </div>

        {vaultSecrets.length > 0 && (
          <div className="divide-y divide-[var(--border-hairline)] rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {vaultSecrets.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[12px]">
                <div className="min-w-0">
                  <span className="font-medium">{s.label}</span>
                  <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                    {revealedIds[s.id] ? s.value : s.maskedPreview}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={revealedIds[s.id] ? 'Ẩn giá trị' : 'Hiện giá trị'}
                    onClick={() =>
                      setRevealedIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-hairline)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                  >
                    {revealedIds[s.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa khóa ${s.label}`}
                    onClick={() => void db.vault_secrets.delete(s.id)}
                    className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Live Transcript Secret Guard Check */}
        <div className="rounded-[9px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[12px]">
          <div className="mb-1.5 flex items-center gap-1.5 font-medium">
            <Activity className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Kiểm tra nhanh bộ lọc Transcript Secret Guard</span>
          </div>
          <input
            type="text"
            value={guardProbe}
            onChange={(e) => setGuardProbe(e.target.value)}
            placeholder="Thử dán chuỗi giống API key hoặc password=... để xem hệ thống phát hiện & che..."
            className="w-full rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-[11.5px]"
          />
          {guardProbe.trim() && (
            <div
              className={`mt-2 flex items-center gap-1.5 text-[11.5px] ${
                guardResult.hasSecrets ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {guardResult.hasSecrets ? (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Đã chặn {guardResult.matches.length} chuỗi nhạy cảm ({guardResult.matches.map((m) => m.kind).join(', ')}) — Redacted: {guardResult.redactedText}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>An toàn — không phát hiện mật khẩu hay API key.</span>
                </>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default SecurityGovernanceV5Panel;
