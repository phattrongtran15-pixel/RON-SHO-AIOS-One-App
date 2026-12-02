import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  FolderLock,
  Globe,
  Loader2,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { isRunningOnStaticHost } from '../../core/aiGateway';
import type { AppSettings } from '../../core/types';
import { ShipCheckpointsPanel } from '../../components/ShipCheckpointsPanel';

const ProductCatalogUatPanel = lazy(() =>
  import('../../components/ProductCatalogUatPanel').then((m) => ({
    default: m.ProductCatalogUatPanel,
  })),
);

export type SystemControlTab = 'checkpoints' | 'uat' | 'runtime';

interface SystemControlDomainProps {
  settings: AppSettings;
  bridgeConnected: boolean | null;
  serverGeminiConfigured?: boolean;
  authSignedIn?: boolean;
  authDisplayName?: string | null;
  initialTab?: SystemControlTab;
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
  initialTab = 'checkpoints',
  onOpenSettings,
  onReturnToWorkspace,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SystemControlTab>(initialTab);
  const staticHost = isRunningOnStaticHost();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const bridgeStatusText = !settings.bridgeBaseUrl.trim()
    ? 'Chưa cấu hình'
    : bridgeConnected === true
      ? 'Đã kết nối · Khóa theo gốc Bridge'
      : bridgeConnected === false
        ? 'Không thể kết nối'
        : 'Chưa kiểm tra';

  const geminiStatusText = serverGeminiConfigured
    ? 'Máy chủ sẵn sàng (Server Key)'
    : settings.geminiApiKey.trim()
      ? 'Khóa cục bộ (BYOK trên trình duyệt)'
      : 'Chưa cấu hình khóa API';

  const ollamaStatusText = settings.ollamaBaseUrl.trim()
    ? `${settings.ollamaBaseUrl.trim()} · ${settings.ollamaModel || 'llama3.2'}`
    : 'Chưa cấu hình';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sticky Header: neutral segmented tabs + ghost back button (leaves 1 primary blue CTA inside panel) */}
      <div
        data-testid="system-control-sticky-header"
        className="shrink-0 sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-4 py-3.5 backdrop-blur-sm sm:px-8"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              System Control &amp; Kiểm tra Ship
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              30 điểm chốt chất lượng, danh mục 38 tính năng, 30 bài test UAT và trạng thái kết nối thực tế.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Phân mục System Control"
              className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'checkpoints'}
                onClick={() => setActiveTab('checkpoints')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                  activeTab === 'checkpoints'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>30 Checkpoints Ship</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'uat'}
                data-testid="tab-uat"
                onClick={() => setActiveTab('uat')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                  activeTab === 'uat'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Danh mục &amp; Test UAT</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'runtime'}
                onClick={() => setActiveTab('runtime')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                  activeTab === 'runtime'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Server className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Runtime &amp; Kết nối</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[40px] rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:min-h-0"
            >
              Cấu hình kết nối
            </button>
            <button
              type="button"
              onClick={onReturnToWorkspace}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:min-h-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Quay lại Workspace</span>
            </button>
          </div>
        </div>
      </div>

      {/* Independent Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 pb-20 sm:px-8 md:pb-8">
        <div className="mx-auto w-full max-w-5xl space-y-6">
        {activeTab === 'checkpoints' ? (
          <ShipCheckpointsPanel
            settings={settings}
            serverGeminiConfigured={serverGeminiConfigured}
            authSignedIn={authSignedIn}
            authDisplayName={authDisplayName}
            onNotify={onNotify}
          />
        ) : activeTab === 'uat' ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang tải Danh mục &amp; Test UAT…</span>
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
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Server className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <span>Môi trường vận hành</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {staticHost ? 'Static Frontend (GitHub Pages)' : 'Full-Stack Express Runtime'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {staticHost
                  ? 'Chạy trực tiếp trên trình duyệt (BYOK). Các tuyến proxy máy chủ /api/* không khả dụng ở bản tĩnh.'
                  : 'Hỗ trợ đầy đủ proxy bảo vệ 45s/redirect an toàn, biên nhận phê duyệt ký HMAC, lập lịch nền và WebSocket Gemini Live.'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Nguồn AI chính</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {settings.activeProvider === 'gemini'
                  ? 'Gemini Cloud 24/7'
                  : settings.activeProvider === 'bridge'
                    ? 'RON-SHO Bridge PC'
                    : 'Ollama Local'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {geminiStatusText}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Terminal className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>RON-SHO Bridge PC</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {bridgeStatusText}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Token Bridge chỉ gửi đúng gốc máy chủ đã cấu hình và yêu cầu biên nhận phê duyệt.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Ollama Local</span>
              </div>
              <div className="mt-2 truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                {ollamaStatusText}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Chạy suy luận cục bộ trên máy cá nhân khi bật chế độ nhà cung cấp Ollama.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <FolderLock className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Lưu trữ cục bộ & Đồng bộ Cloud</span>
              </div>
              <div className="mt-2 font-mono text-sm font-semibold text-[var(--text-primary)]">
                IndexedDB + Firestore
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Đồng bộ trang tài liệu, phiên bản lịch sử, phiên chat, Pipelines & Triggers theo tài khoản Google.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <span>Ranh giới thực thi an toàn</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                Human Sovereignty Active
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Kiểm tra DNS trước khi gọi Webhook ngoài, kiểm soát tần suất API và phê duyệt người dùng cho mọi hành động ra ngoài.
              </p>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
