import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { isRunningOnStaticHost } from '../../core/aiGateway';
import {
  buildAppArchitectureManifest,
  type AppArchitectureManifest,
} from '../../core/appManifest';
import { db } from '../../core/db';
import { formatViDateTime } from '../../core/logic';
import type {
  AppSettings,
  Pipeline,
  SystemControlTab,
  TriggerItem,
} from '../../core/types';
import { ShipCheckpointsPanel } from '../../components/ShipCheckpointsPanel';

const ProductCatalogUatPanel = lazy(() =>
  import('../../components/ProductCatalogUatPanel').then((m) => ({
    default: m.ProductCatalogUatPanel,
  })),
);

const WorkbenchAutomation = lazy(() =>
  import('../ai-chat/WorkbenchAutomation').then((m) => ({
    default: m.WorkbenchAutomation,
  })),
);

const WorkbenchCustomize = lazy(() =>
  import('../ai-chat/WorkbenchCustomize').then((m) => ({
    default: m.WorkbenchCustomize,
  })),
);

const SecurityGovernanceV5Panel = lazy(() =>
  import('./SecurityGovernanceV5Panel').then((m) => ({
    default: m.SecurityGovernanceV5Panel,
  })),
);

const GenAutomationLedgerPanel = lazy(() =>
  import('./GenAutomationLedgerPanel').then((m) => ({
    default: m.GenAutomationLedgerPanel,
  })),
);

export type { SystemControlTab };

interface SystemControlDomainProps {
  settings: AppSettings;
  bridgeConnected: boolean | null;
  serverGeminiConfigured?: boolean;
  authSignedIn?: boolean;
  authDisplayName?: string | null;
  initialTab?: SystemControlTab;
  onSyncAutomation?: (kind: 'pipeline' | 'trigger', item: Pipeline | TriggerItem) => void;
  onDeleteAutomation?: (itemId: string) => void;
  onOpenSettings: () => void;
  onReturnToWorkspace: () => void;
  onNotify?: (msg: string) => void;
}

export const SystemControlDomain: React.FC<SystemControlDomainProps> = ({
  settings,
  bridgeConnected,
  serverGeminiConfigured = false,
  authSignedIn = false,
  authDisplayName,
  initialTab = 'dashboard',
  onSyncAutomation,
  onDeleteAutomation,
  onOpenSettings,
  onReturnToWorkspace,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SystemControlTab>(initialTab);
  const [manifest, setManifest] = useState<AppArchitectureManifest>(() =>
    buildAppArchitectureManifest({
      serverGeminiConfigured,
      bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
      ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
      authSignedIn,
      authEmail: authDisplayName ?? null,
      deploymentMode: isRunningOnStaticHost() ? 'static-browser' : 'fullstack-server',
    }),
  );
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestSource, setManifestSource] = useState<'server' | 'local'>('local');
  const [copiedManifest, setCopiedManifest] = useState(false);

  const staticHost = isRunningOnStaticHost();

  const liveMetrics = useLiveQuery(async () => {
    const [
      pages,
      sessions,
      projects,
      artifacts,
      pipelines,
      pipelineRuns,
      triggers,
      roles,
      contexts,
      commands,
      auditLogs,
    ] = await Promise.all([
      db.pages.count(),
      db.sessions.count(),
      db.projects.count(),
      db.artifacts.count(),
      db.pipelines.toArray(),
      db.pipeline_runs.orderBy('createdAt').reverse().limit(25).toArray(),
      db.triggers.toArray(),
      db.roles.toArray(),
      db.contexts.toArray(),
      db.commands.toArray(),
      db.audit_logs.orderBy('timestamp').reverse().limit(12).toArray(),
    ]);
    return {
      pages,
      sessions,
      projects,
      artifacts,
      pipelines,
      pipelineRuns,
      triggers,
      roles,
      contexts,
      commands,
      auditLogs,
    };
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const refreshManifest = useCallback(async () => {
    setManifestLoading(true);
    try {
      if (!staticHost) {
        const res = await fetch('/api/system/manifest');
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; manifest?: AppArchitectureManifest };
          if (data.ok && data.manifest) {
            setManifest({
              ...data.manifest,
              runtime: {
                ...data.manifest.runtime,
                bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
                ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
                authSignedIn,
                authEmail: authDisplayName ?? null,
              },
            });
            setManifestSource('server');
            setManifestLoading(false);
            return;
          }
        }
      }
    } catch {
      // fallback to local manifest
    }
    setManifest(
      buildAppArchitectureManifest({
        serverGeminiConfigured,
        bridgeConfigured: Boolean(settings.bridgeBaseUrl.trim()),
        ollamaConfigured: Boolean(settings.ollamaBaseUrl.trim()),
        authSignedIn,
        authEmail: authDisplayName ?? null,
        deploymentMode: staticHost ? 'static-browser' : 'fullstack-server',
      }),
    );
    setManifestSource('local');
    setManifestLoading(false);
  }, [
    authDisplayName,
    authSignedIn,
    serverGeminiConfigured,
    settings.bridgeBaseUrl,
    settings.ollamaBaseUrl,
    staticHost,
  ]);

  useEffect(() => {
    if (activeTab === 'manifest' || activeTab === 'dashboard') {
      void refreshManifest();
    }
  }, [activeTab, refreshManifest]);

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(manifest, null, 2));
      setCopiedManifest(true);
      onNotify?.('Đã sao chép JSON Self-Aware App Manifest.');
      setTimeout(() => setCopiedManifest(false), 1800);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: SystemControlTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Báo cáo Vận hành', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'gen_ledger', label: 'Sổ tay Gen & Tự học', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'governance', label: 'An toàn & MCP V5', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'checkpoints', label: '30 Checkpoints Ship', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    { id: 'uat', label: '38 Tính năng & UAT', icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
    { id: 'automation', label: 'Tự động hóa', icon: <Workflow className="h-3.5 w-3.5" /> },
    { id: 'customize', label: 'Tùy chỉnh AI', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'manifest', label: 'Bản đồ Kiến trúc App', icon: <GitBranch className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Sticky Header */}
      <div
        data-testid="system-control-sticky-header"
        className="sticky top-0 z-20 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-4 py-3.5 backdrop-blur-sm sm:px-8"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              System Control — Quản trị &amp; Báo cáo Hệ thống
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Trung tâm vận hành tách biệt hoàn toàn khỏi Cài đặt cá nhân: Dashboard, Ship Checkpoints, UAT, Tự động hóa, Roles &amp; Self-Aware Manifest.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[38px] rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              Cài đặt kết nối
            </button>
            <button
              type="button"
              onClick={onReturnToWorkspace}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Về AI Chat</span>
            </button>
          </div>
        </div>

        {/* 6 System Control Sub-tabs */}
        <div className="mx-auto mt-3 w-full max-w-6xl overflow-x-auto">
          <div
            role="tablist"
            aria-label="Phân mục System Control"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1"
          >
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                data-testid={`system-tab-${item.id}`}
                aria-selected={activeTab === item.id}
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Independent Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 pb-20 sm:px-8 md:pb-8">
        <div className="mx-auto w-full max-w-6xl space-y-6">
          {/* TAB 1: EXECUTIVE DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div data-testid="system-dashboard-panel" className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Hội thoại AI', value: liveMetrics?.sessions ?? 0 },
                  { label: 'Kho Artifact', value: liveMetrics?.artifacts ?? 0 },
                  { label: 'Trang tài liệu', value: liveMetrics?.pages ?? 0 },
                  { label: 'Dự án / Spaces', value: liveMetrics?.projects ?? 0 },
                  { label: 'Pipelines', value: liveMetrics?.pipelines.length ?? 0 },
                  { label: 'Triggers', value: liveMetrics?.triggers.length ?? 0 },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                  >
                    <div className="text-[11px] text-[var(--text-muted)]">{kpi.label}</div>
                    <div className="mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Live Runtime Matrix */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Tình trạng Runtime thực tế
                    </h2>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {manifest.version}
                    </span>
                  </div>
                  <div className="mt-3 divide-y divide-[var(--border-hairline)] text-xs">
                    {[
                      {
                        label: 'Chế độ triển khai',
                        val: staticHost ? 'Static Browser (BYOK)' : 'Full-Stack Express Server',
                      },
                      {
                        label: 'Gemini Cloud API',
                        val: serverGeminiConfigured
                          ? 'Sẵn sàng qua Server Key'
                          : settings.geminiApiKey.trim()
                            ? 'Sẵn sàng qua BYOK'
                            : 'Chưa cấu hình khóa',
                      },
                      {
                        label: 'RON-SHO Bridge PC',
                        val: !settings.bridgeBaseUrl.trim()
                          ? 'Chưa cấu hình'
                          : bridgeConnected
                            ? 'Đã kết nối'
                            : 'Chưa kết nối',
                      },
                      {
                        label: 'Đồng bộ Cloud Firestore',
                        val: authSignedIn ? `Đã kết nối (${authDisplayName || 'Google'})` : 'Đang lưu cục bộ Dexie',
                      },
                      {
                        label: 'Tuyến Backend API đang hoạt động',
                        val: `${manifest.backendRoutes.length} endpoints`,
                      },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-[var(--text-secondary)]">{row.label}</span>
                        <span className="font-medium text-[var(--text-primary)] tabular-nums">
                          {row.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Audit Activity */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Hoạt động &amp; Phê duyệt gần đây
                  </h2>
                  {!liveMetrics?.auditLogs.length ? (
                    <p className="mt-4 text-xs text-[var(--text-muted)]">
                      Chưa có bản ghi kiểm toán nào. Mọi thao tác cấp phép Artifact, chạy Trigger hoặc gọi công cụ ngoài sẽ hiển thị tại đây.
                    </p>
                  ) : (
                    <div className="mt-3 divide-y divide-[var(--border-hairline)] text-xs">
                      {liveMetrics.auditLogs.slice(0, 6).map((item) => (
                        <div key={item.id} className="py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {item.action} · {item.target}
                            </span>
                            <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                              {formatViDateTime(item.timestamp)}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                            {item.detail}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1A: GEN AUTOMATION LEDGER & GDPL */}
          {activeTab === 'gen_ledger' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải Sổ tay Gen &amp; Tự học (GDPL)…</span>
                </div>
              }
            >
              <GenAutomationLedgerPanel onNotify={(m) => onNotify?.(m)} />
            </Suspense>
          )}

          {/* TAB 1B: SECURITY, MCP & GOVERNANCE V5 */}
          {activeTab === 'governance' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải An toàn &amp; MCP V5…</span>
                </div>
              }
            >
              <SecurityGovernanceV5Panel
                settings={settings}
                onNotify={(m) => onNotify?.(m)}
              />
            </Suspense>
          )}

          {/* TAB 2: 30 SHIP CHECKPOINTS */}
          {activeTab === 'checkpoints' && (
            <ShipCheckpointsPanel
              settings={settings}
              serverGeminiConfigured={serverGeminiConfigured}
              authSignedIn={authSignedIn}
              authDisplayName={authDisplayName}
              onNotify={onNotify}
            />
          )}

          {/* TAB 3: 38 FEATURES & UAT */}
          {activeTab === 'uat' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải Danh mục 38 Tính năng &amp; Test UAT…</span>
                </div>
              }
            >
              <ProductCatalogUatPanel
                settings={settings}
                serverGeminiConfigured={serverGeminiConfigured}
                authSignedIn={authSignedIn}
                authDisplayName={authDisplayName}
                onNotify={onNotify}
              />
            </Suspense>
          )}

          {/* TAB 4: AUTOMATION */}
          {activeTab === 'automation' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải Tự động hóa…</span>
                </div>
              }
            >
              <WorkbenchAutomation
                pipelines={liveMetrics?.pipelines ?? []}
                pipelineRuns={liveMetrics?.pipelineRuns ?? []}
                triggers={liveMetrics?.triggers ?? []}
                roles={liveMetrics?.roles ?? []}
                settings={settings}
                serverGeminiConfigured={serverGeminiConfigured}
                onSyncAutomation={onSyncAutomation}
                onDeleteAutomation={onDeleteAutomation}
                onNotify={(m) => onNotify?.(m)}
              />
            </Suspense>
          )}

          {/* TAB 5: CUSTOMIZE AI */}
          {activeTab === 'customize' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang tải Tùy chỉnh AI…</span>
                </div>
              }
            >
              <WorkbenchCustomize
                roles={liveMetrics?.roles ?? []}
                contexts={liveMetrics?.contexts ?? []}
                commands={liveMetrics?.commands ?? []}
                settings={settings}
                serverGeminiConfigured={serverGeminiConfigured}
                bridgeConnected={bridgeConnected}
                onNotify={(m) => onNotify?.(m)}
              />
            </Suspense>
          )}

          {/* TAB 6: SELF-AWARE APP MANIFEST */}
          {activeTab === 'manifest' && (
            <div data-testid="system-manifest-panel" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-[var(--accent-primary)]" />
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Self-Aware App Manifest ({manifest.version})
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Nguồn dữ liệu:{' '}
                    <strong>
                      {manifestSource === 'server'
                        ? 'Live Express Introspection (GET /api/system/manifest)'
                        : 'Client Architecture Registry'}
                    </strong>{' '}
                    · AI Co-Pilot có thể gọi công cụ <code className="font-mono">inspect_app_architecture</code> để đọc trực tiếp bản đồ này.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshManifest()}
                    disabled={manifestLoading}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${manifestLoading ? 'animate-spin' : ''}`} />
                    <span>Làm mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyManifest()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
                  >
                    {copiedManifest ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>Sao chép JSON</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Frontend Modules */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Frontend Modules ({manifest.frontendModules.length})
                  </h3>
                  <div className="mt-3 divide-y divide-[var(--border-hairline)] text-xs">
                    {manifest.frontendModules.map((mod) => (
                      <div key={mod.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text-primary)]">{mod.name}</span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">{mod.group}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{mod.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Backend Express API Routes + Storage Layers */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Backend Express API Routes ({manifest.backendRoutes.length})
                    </h3>
                    <div className="mt-3 divide-y divide-[var(--border-hairline)] font-mono text-xs">
                      {manifest.backendRoutes.map((route, idx) => (
                        <div key={`${route.method}-${route.path}-${idx}`} className="flex items-center justify-between gap-2 py-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-12 shrink-0 font-semibold text-[var(--accent-primary)]">
                              {route.method}
                            </span>
                            <span className="truncate text-[var(--text-primary)]">{route.path}</span>
                          </div>
                          <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">
                            {route.category}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Tầng Lưu trữ (Storage Layers)
                    </h3>
                    <div className="mt-3 space-y-3 text-xs">
                      {manifest.storageLayers.map((layer) => (
                        <div key={layer.engine}>
                          <div className="font-medium text-[var(--text-primary)]">{layer.engine}</div>
                          <div className="mt-1 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                            {layer.stores.join(' · ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
