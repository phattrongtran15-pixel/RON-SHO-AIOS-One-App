import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  FolderLock,
  Globe,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { isRunningOnStaticHost } from '../../core/aiGateway';
import type { AppSettings } from '../../core/types';
import { ProductCatalogUatPanel } from '../../components/ProductCatalogUatPanel';
import { ShipCheckpointsPanel } from '../../components/ShipCheckpointsPanel';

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
    <div className="flex h-full flex-col overflow-y-auto px-6 py-8 sm:px-10">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              System Control & Kiểm tra Ship
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Theo dõi 30 điểm chốt chất lượng, danh mục 38 tính năng, 30 bài test vận hành UAT và trạng thái kết nối thực tế.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('checkpoints')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'checkpoints'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>30 Checkpoints Ship</span>
              </button>
              <button
                type="button"
                data-testid="tab-uat"
                onClick={() => setActiveTab('uat')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'uat'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Danh mục &amp; Test UAT</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('runtime')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'runtime'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Server className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Runtime & Kết nối</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              Cấu hình kết nối
            </button>
            <button
              type="button"
              onClick={onReturnToWorkspace}
              className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              Quay lại Workspace
            </button>
          </div>
        </div>

        {activeTab === 'checkpoints' ? (
          <ShipCheckpointsPanel
            settings={settings}
            serverGeminiConfigured={serverGeminiConfigured}
            authSignedIn={authSignedIn}
            authDisplayName={authDisplayName}
            onNotify={onNotify}
          />
        ) : activeTab === 'uat' ? (
          <ProductCatalogUatPanel
            settings={settings}
            serverGeminiConfigured={serverGeminiConfigured}
            authSignedIn={authSignedIn}
            authDisplayName={authDisplayName}
            onNotify={onNotify}
          />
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
  );
};
