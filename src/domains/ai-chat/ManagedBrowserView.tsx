import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bookmark,
  Camera,
  ExternalLink,
  Globe,
  Hand,
  History,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { createId, db, logAudit } from '../../core/db';
import type { AppSettings, BrowserBookmarkItem } from '../../core/types';
import { extractOwnerLearningCandidate } from '../../core/experienceSkillTree';

interface ManagedBrowserViewProps {
  settings: AppSettings;
  onNotify: (msg: string) => void;
  onOpenSettings?: () => void;
}

type BrowserMode = 'sandbox' | 'cdp_session';

interface CdpSessionLog {
  id: string;
  url: string;
  title: string;
  action: string;
  timestamp: number;
}

function normalizeSafeHttpUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập địa chỉ URL bắt đầu bằng http:// hoặc https://.' };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Chỉ chấp nhận giao thức http:// hoặc https:// (chặn javascript:/data:).' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'URL không hợp lệ. Vui lòng kiểm tra lại định dạng.' };
  }
}

export const ManagedBrowserView: React.FC<ManagedBrowserViewProps> = ({
  settings,
  onNotify,
  onOpenSettings,
}) => {
  const bookmarks = useLiveQuery(() => db.browser_bookmarks.orderBy('updatedAt').reverse().toArray(), []) || [];

  const [mode, setMode] = useState<BrowserMode>('sandbox');
  const [urlInput, setUrlInput] = useState('https://vi.wikipedia.org/wiki/Tr%C3%AD_tu%E1%BB%87_nh%C3%A2n_t%E1%BA%A1o');
  const [activeUrl, setActiveUrl] = useState('https://vi.wikipedia.org/wiki/Tr%C3%AD_tu%E1%BB%87_nh%C3%A2n_t%E1%BA%A1o');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Bookmark creation
  const [newBmTitle, setNewBmTitle] = useState('');
  const [showAddBm, setShowAddBm] = useState(false);

  // Managed Chrome CDP state
  const [cdpBusy, setCdpBusy] = useState(false);
  const [cdpStatusText, setCdpStatusText] = useState<string | null>(null);
  const [cdpSnapshotUrl, setCdpSnapshotUrl] = useState<string | null>(null);
  const [takeoverActive, setTakeoverActive] = useState(false);
  const [sessionHistory, setSessionHistory] = useState<CdpSessionLog[]>([
    {
      id: 'cdp_log_boot',
      url: 'https://mail.google.com',
      title: 'Phiên chờ kết nối Chrome CDP (Bridge PC)',
      action: 'Sẵn sàng gắn hồ sơ trình duyệt cục bộ — không lưu mật khẩu thô',
      timestamp: Date.now() - 120_000,
    },
  ]);

  const bridgeConfigured = Boolean(settings.bridgeBaseUrl?.trim());

  const activeBookmark = useMemo(
    () => bookmarks.find((b) => b.url === activeUrl) || null,
    [bookmarks, activeUrl],
  );

  const handleNavigate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = normalizeSafeHttpUrl(urlInput);
    if (!res.ok) {
      setUrlError(res.error);
      return;
    }
    setUrlError(null);
    setActiveUrl(res.url);
    setUrlInput(res.url);
    setReloadNonce((n) => n + 1);
    setSessionHistory((prev) => [
      {
        id: createId('blog'),
        url: res.url,
        title: mode === 'sandbox' ? 'Web Preview Sandbox' : 'Chrome CDP Session',
        action: mode === 'sandbox' ? 'Điều hướng iframe Sandbox' : 'Yêu cầu mở trên Bridge CDP',
        timestamp: Date.now(),
      },
      ...prev.slice(0, 14),
    ]);
  };

  const handleSelectBookmark = (bm: BrowserBookmarkItem) => {
    setUrlError(null);
    setUrlInput(bm.url);
    setActiveUrl(bm.url);
    setMode(bm.modeHint);
    setReloadNonce((n) => n + 1);
  };

  const handleSaveBookmark = async () => {
    const res = normalizeSafeHttpUrl(urlInput);
    if (!res.ok) {
      setUrlError(res.error);
      return;
    }
    const hostname = new URL(res.url).hostname;
    await db.browser_bookmarks.put({
      id: createId('bm'),
      title: newBmTitle.trim() || hostname,
      url: res.url,
      category: 'custom',
      modeHint: mode,
      updatedAt: Date.now(),
    });
    setNewBmTitle('');
    setShowAddBm(false);
    onNotify(`Đã lưu dấu trang "${newBmTitle.trim() || hostname}".`);
  };

  const handleDeleteBookmark = async (id: string) => {
    await db.browser_bookmarks.delete(id);
    onNotify('Đã xóa dấu trang.');
  };

  const handleProbeBridgeCdp = async () => {
    if (!bridgeConfigured) {
      setCdpStatusText(
        'Chưa cấu hình RON-SHO Bridge PC. Hãy vào Cài đặt → Kết nối để nhập địa chỉ Bridge (VD: http://localhost:8080 hoặc Tailscale Origin) chạy Chrome CDP Profile.',
      );
      return;
    }
    setCdpBusy(true);
    setCdpStatusText(null);
    try {
      const base = settings.bridgeBaseUrl.trim().replace(/\/+$/, '');
      const resp = await fetch('/api/bridge/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: `${base}/api/v2/browser/status`,
          method: 'GET',
          headers: settings.bridgeToken?.trim()
            ? { 'X-RON-BRIDGE-TOKEN': settings.bridgeToken.trim() }
            : {},
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: number;
        body?: string;
        error?: string;
      };
      if (!resp.ok || data.ok === false) {
        setCdpStatusText(
          `Bridge PC chưa phản hồi endpoint /api/v2/browser/status (${data.error || `HTTP ${data.status || resp.status}`}). Hãy đảm bảo Bridge PC đang chạy và đã bật Chrome Remote Debugging.`,
        );
      } else {
        setCdpStatusText('Đã kết nối phiên Chrome CDP Profile qua Bridge PC. Sẵn sàng chụp Live Snapshot.');
        setSessionHistory((prev) => [
          {
            id: createId('cdp'),
            url: `${base}/api/v2/browser/status`,
            title: 'Chrome CDP Handshake',
            action: 'Kết nối thành công tới hồ sơ trình duyệt cục bộ',
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
      }
    } catch (err) {
      setCdpStatusText(
        err instanceof Error
          ? `Không thể gọi Bridge PC: ${err.message}`
          : 'Không thể kết nối tới Bridge PC.',
      );
    } finally {
      setCdpBusy(false);
    }
  };

  const handleCaptureCdpSnapshot = async () => {
    if (!bridgeConfigured) {
      setCdpStatusText('Cần cấu hình địa chỉ Bridge PC trước khi chụp Live Snapshot phiên Chrome CDP.');
      return;
    }
    setCdpBusy(true);
    try {
      const base = settings.bridgeBaseUrl.trim().replace(/\/+$/, '');
      const resp = await fetch('/api/bridge/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: `${base}/api/v2/browser/snapshot`,
          method: 'POST',
          headers: settings.bridgeToken?.trim()
            ? { 'X-RON-BRIDGE-TOKEN': settings.bridgeToken.trim() }
            : {},
          body: JSON.stringify({ url: activeUrl }),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        body?: string;
        error?: string;
      };
      if (resp.ok && data.ok !== false && data.body) {
        try {
          const parsed = JSON.parse(data.body) as { dataUrl?: string };
          if (parsed.dataUrl && parsed.dataUrl.startsWith('data:image/')) {
            setCdpSnapshotUrl(parsed.dataUrl);
            setCdpStatusText('Đã cập nhật Live Snapshot từ phiên Chrome CDP.');
          } else {
            setCdpStatusText('Bridge PC đã phản hồi nhưng chưa trả ảnh snapshot base64.');
          }
        } catch {
          setCdpStatusText('Bridge PC phản hồi thành công (không kèm ảnh dataUrl).');
        }
      } else {
        setCdpStatusText(
          `Chưa lấy được Live Snapshot (${data.error || 'Bridge PC chưa online hoặc chưa mở /api/v2/browser/snapshot'}).`,
        );
      }
    } catch (err) {
      setCdpStatusText(err instanceof Error ? err.message : 'Lỗi kết nối Bridge PC.');
    } finally {
      setCdpBusy(false);
    }
  };

  const handleToggleHumanTakeover = async () => {
    const next = !takeoverActive;
    setTakeoverActive(next);
    const now = Date.now();
    await logAudit({
      action: next ? 'browser_human_takeover_on' : 'browser_human_takeover_off',
      target: activeUrl,
      decision: 'executed',
      detail: next
        ? 'Chủ nhân tiếp quản 1 chạm (Human Takeover) để xử lý 2FA/Captcha — AI tạm dừng thao tác trình duyệt.'
        : 'Chủ nhân hoàn tất thao tác thủ công và bàn giao lại quyền quan sát cho AI.',
    });

    if (next) {
      const candidate = extractOwnerLearningCandidate(
        {
          id: createId('kq_owner'),
          triggerKind: 'human_takeover',
          contextTitle: `Trình duyệt nội bộ · ${activeBookmark?.title || activeUrl}`,
          ownerInstruction:
            'Khi gặp bước xác thực 2FA, Captcha hoặc trang yêu cầu phiên đăng nhập riêng tư, dừng tự động và chuyển Human Takeover để Chủ nhân thao tác trực tiếp — tuyệt đối không lưu mật khẩu thô.',
          excerpt: activeUrl,
        },
        now,
      );
      await db.knowledge_queue.put(candidate);
      setSessionHistory((prev) => [
        {
          id: createId('takeover'),
          url: activeUrl,
          title: 'Human Takeover (1 chạm)',
          action: 'Đã tạm dừng Agent & đẩy bài học Owner-Experience vào Hàng chờ Tri thức',
          timestamp: now,
        },
        ...prev.slice(0, 14),
      ]);
      onNotify('Đã bật Human Takeover 1 chạm — AI tạm dừng và ghi nhận bài học vào Hàng chờ Tri thức.');
    } else {
      onNotify('Đã trả phiên trình duyệt về chế độ vận hành bình thường.');
    }
  };

  return (
    <div
      className="h-full flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden"
      data-testid="managed-browser-view"
    >
      {/* Top Header & Dual Mode Switcher */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--accent)]" />
            <div>
              <h1 className="text-[14px] font-semibold">Trình duyệt nội bộ (Managed Browser)</h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                Hai chế độ trung thực: Web Preview Sandbox &amp; Phiên Chrome CDP qua Bridge PC (không lưu mật khẩu)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setMode('sandbox')}
                data-testid="browser-mode-sandbox"
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                  mode === 'sandbox'
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Web Preview Sandbox
              </button>
              <button
                type="button"
                onClick={() => setMode('cdp_session')}
                data-testid="browser-mode-cdp"
                className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                  mode === 'cdp_session'
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Managed Chrome CDP
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleHumanTakeover}
              data-testid="browser-human-takeover-btn"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                takeoverActive
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              {takeoverActive ? 'Đang Human Takeover (Nhấn để trả)' : 'Tiếp quản 1 chạm (2FA)'}
            </button>
          </div>
        </div>

        {/* Address Bar */}
        <form onSubmit={handleNavigate} className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[200px] flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 focus-within:border-[var(--accent)]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://..."
              data-testid="browser-url-input"
              className="w-full bg-transparent text-[13px] text-[var(--text-primary)] focus:outline-none font-mono"
            />
          </div>
          <button
            type="submit"
            data-testid="browser-go-btn"
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-95"
          >
            Đi tới
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Tải lại"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowAddBm((prev) => !prev)}
            title="Lưu dấu trang"
            data-testid="browser-bookmark-toggle-btn"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Bookmark className="w-4 h-4" />
          </button>
          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Mở tab ngoài
          </a>
        </form>

        {urlError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[12px] text-red-400">
            {urlError}
          </div>
        )}

        {showAddBm && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-2">
            <input
              type="text"
              value={newBmTitle}
              onChange={(e) => setNewBmTitle(e.target.value)}
              placeholder="Tên dấu trang (VD: CRM Nội bộ)..."
              data-testid="browser-new-bm-title"
              className="flex-1 min-w-[180px] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[12px]"
            />
            <button
              type="button"
              onClick={handleSaveBookmark}
              data-testid="browser-save-bm-btn"
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[12px] text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Lưu dấu trang
            </button>
          </div>
        )}
      </div>

      {/* Main Split: Bookmarks & History Sidebar + Viewport */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Bookmarks & History Rail */}
        <aside className="lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 overflow-y-auto p-3 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Bookmark className="w-3.5 h-3.5" />
                Dấu trang công việc ({bookmarks.length})
              </span>
            </div>
            <div className="space-y-1">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[12px] transition-colors ${
                    bm.url === activeUrl
                      ? 'border-[var(--accent)]/50 bg-[var(--accent)]/10 text-[var(--text-primary)]'
                      : 'border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectBookmark(bm)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="font-medium truncate">{bm.title}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {bm.modeHint === 'cdp_session' ? 'Chrome CDP · ' : 'Sandbox · '}
                      {bm.url}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBookmark(bm.id)}
                    aria-label="Xóa dấu trang"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--text-muted)] hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <History className="w-3.5 h-3.5" />
              Nhật ký phiên ({sessionHistory.length})
            </div>
            <div className="space-y-1.5">
              {sessionHistory.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-2 text-[11px]"
                >
                  <div className="font-medium text-[var(--text-primary)] truncate">{item.title}</div>
                  <div className="text-[var(--text-muted)] truncate">{item.action}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Viewport Content */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {takeoverActive && (
            <div
              className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[12px] text-amber-200"
              data-testid="browser-takeover-banner"
            >
              <span>
                <strong>Chế độ Human Takeover đang bật:</strong> Mọi thao tác tự động của AI đã tạm
                dừng để Chủ nhân xử lý đăng nhập / 2FA trực tiếp.
              </span>
              <button
                type="button"
                onClick={handleToggleHumanTakeover}
                className="rounded-md border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium hover:bg-amber-500/20"
              >
                Hoàn tất &amp; Trả phiên
              </button>
            </div>
          )}

          {mode === 'sandbox' ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
                <span>
                  Chế độ Web Preview Sandbox · Một số dịch vụ (Gmail, Notion, Ngân hàng) chặn nhúng
                  iframe theo chính sách X-Frame-Options/CSP — hãy dùng chế độ{' '}
                  <button
                    type="button"
                    onClick={() => setMode('cdp_session')}
                    className="underline text-[var(--accent)]"
                  >
                    Managed Chrome CDP
                  </button>{' '}
                  hoặc Mở tab ngoài.
                </span>
              </div>
              <iframe
                key={`${activeUrl}-${reloadNonce}`}
                src={activeUrl}
                title="RON-SHO Web Preview Sandbox"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                referrerPolicy="no-referrer"
                data-testid="browser-sandbox-iframe"
                className="flex-1 w-full h-full bg-white"
              />
            </div>
          ) : (
            <div
              className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4"
              data-testid="browser-cdp-panel"
            >
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[var(--accent)]" />
                    <div>
                      <div className="text-[13px] font-semibold">
                        Managed Persistent Session (Chrome CDP / Bridge PC)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Kết nối phiên Chrome Profile cố định trên máy tính qua{' '}
                        <code className="font-mono">/api/v2/browser/*</code> · Lưu cookie trong hồ sơ
                        trình duyệt cục bộ, không lưu mật khẩu thô trong ứng dụng
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      bridgeConfigured
                        ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                        : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    {bridgeConfigured ? 'Đã có Bridge Origin' : 'Chưa cấu hình Bridge PC'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={cdpBusy}
                    onClick={handleProbeBridgeCdp}
                    data-testid="browser-cdp-probe-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${cdpBusy ? 'animate-spin' : ''}`} />
                    Kiểm tra phiên Chrome CDP
                  </button>
                  <button
                    type="button"
                    disabled={cdpBusy}
                    onClick={handleCaptureCdpSnapshot}
                    data-testid="browser-cdp-snapshot-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Chụp Live Snapshot
                  </button>
                  {onOpenSettings && !bridgeConfigured && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      Mở Cài đặt Bridge PC
                    </button>
                  )}
                </div>

                {cdpStatusText && (
                  <div
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--text-secondary)]"
                    data-testid="browser-cdp-status"
                  >
                    {cdpStatusText}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/50 p-6 text-center space-y-2">
                {cdpSnapshotUrl ? (
                  <img
                    src={cdpSnapshotUrl}
                    alt="Live Snapshot từ Chrome CDP"
                    className="mx-auto max-h-[420px] rounded-lg border border-[var(--border-subtle)] object-contain"
                  />
                ) : (
                  <>
                    <ShieldAlert className="w-7 h-7 mx-auto text-[var(--text-muted)]" />
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      Khung Live Snapshot · Phiên trình duyệt Chrome CDP
                    </div>
                    <p className="text-[12px] text-[var(--text-muted)] max-w-md mx-auto">
                      Để thao tác trên Gmail, Notion, CRM mà không bị chặn CSP/X-Frame-Options, hãy
                      khởi động RON-SHO Bridge PC kèm Chrome CDP Profile và nhấn{' '}
                      <strong>Chụp Live Snapshot</strong>. Khi cần 2FA, nhấn{' '}
                      <strong>Tiếp quản 1 chạm</strong>.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
