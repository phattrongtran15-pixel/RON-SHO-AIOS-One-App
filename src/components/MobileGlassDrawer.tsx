import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Grid2x2,
  Home,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { Session } from '../core/types';
import type { PinnedSidebarItem } from '../core/logic';

interface MobileGlassDrawerProps {
  open: boolean;
  onClose: () => void;
  activeView: 'chat' | 'companion' | 'mobile_more' | string;
  pinnedItems: PinnedSidebarItem[];
  recentSessions: Session[];
  activeSessionId: string | null;
  runningBackgroundSessionIds?: string[];
  onNavigateHome: () => void;
  onNavigateCompanion: () => void;
  onNavigateMore: () => void;
  onSelectPinned: (item: PinnedSidebarItem) => void;
  onSelectSession: (sessionId: string) => void;
  onCreateNewChat: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export const MobileGlassDrawer: React.FC<MobileGlassDrawerProps> = ({
  open,
  onClose,
  activeView,
  pinnedItems,
  recentSessions,
  activeSessionId,
  runningBackgroundSessionIds = [],
  onNavigateHome,
  onNavigateCompanion,
  onNavigateMore,
  onSelectPinned,
  onSelectSession,
  onCreateNewChat,
  onOpenSearch,
  onOpenSettings,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [showAllPins, setShowAllPins] = useState(false);

  const visiblePins = showAllPins ? pinnedItems : pinnedItems.slice(0, 4);

  return (
    <AnimatePresence>
      {open && (
        <div
          data-testid="mobile-glass-drawer"
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          {/* Glassmorphic Slide Panel */}
          <motion.aside
            initial={prefersReducedMotion ? { x: 0 } : { x: '-100%' }}
            animate={{ x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '-100%' }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex h-full w-[86vw] max-w-[340px] flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-elevated)]/88 shadow-2xl backdrop-blur-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between px-4 pt-4 pb-2">
              <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                RON-SHO AIOS
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng menu"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3.5 py-2">
              {/* Top 3 Large Entry Buttons */}
              <div className="space-y-1.5">
                {[
                  {
                    id: 'home',
                    label: 'Trang chủ',
                    sub: 'AI Chat & Công việc',
                    active: activeView === 'chat',
                    icon: <Home className="h-5 w-5" strokeWidth={1.8} />,
                    onClick: () => {
                      onNavigateHome();
                      onClose();
                    },
                  },
                  {
                    id: 'companion',
                    label: 'Trợ lý chủ động',
                    sub: 'RON Companion & Duyệt PC',
                    active: activeView === 'companion',
                    icon: <Sparkles className="h-5 w-5" strokeWidth={1.8} />,
                    onClick: () => {
                      onNavigateCompanion();
                      onClose();
                    },
                  },
                  {
                    id: 'more',
                    label: 'Mở rộng (More)',
                    sub: 'Lưới 2×4 công cụ & System',
                    active: activeView === 'mobile_more',
                    icon: <Grid2x2 className="h-5 w-5" strokeWidth={1.8} />,
                    onClick: () => {
                      onNavigateMore();
                      onClose();
                    },
                  },
                ].map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`mobile-drawer-entry-${entry.id}`}
                    onClick={entry.onClick}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                      entry.active
                        ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className={entry.active ? 'text-[var(--accent-primary)]' : ''}>
                      {entry.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-semibold leading-tight text-[var(--text-primary)]">
                        {entry.label}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                        {entry.sub}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Pinned Section */}
              {pinnedItems.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center justify-between px-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Pinned
                    </span>
                    {pinnedItems.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllPins((v) => !v)}
                        className="text-[11.5px] font-medium text-[var(--accent-primary)]"
                      >
                        {showAllPins ? 'Thu gọn' : `Xem tất cả (${pinnedItems.length})`}
                      </button>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    {visiblePins.map((pin) => (
                      <button
                        key={pin.id}
                        type="button"
                        onClick={() => {
                          onSelectPinned(pin);
                          onClose();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                        <span className="truncate">{pin.label}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Recent Chats with Blue Dot Unread/Active Indicator */}
              <section className="space-y-1.5 pb-4">
                <div className="px-2 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Hội thoại gần đây
                </div>
                {recentSessions.length === 0 ? (
                  <p className="px-2 text-xs text-[var(--text-muted)]">
                    Chưa có phiên trò chuyện nào.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {recentSessions.slice(0, 12).map((sess, idx) => {
                      const isCurrent = activeSessionId === sess.id && activeView === 'chat';
                      const hasBlueDot =
                        runningBackgroundSessionIds.includes(sess.id) ||
                        (idx === 0 && sess.messages.length > 0 && !isCurrent);
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => {
                            onSelectSession(sess.id);
                            onClose();
                          }}
                          className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13.5px] transition-colors ${
                            isCurrent
                              ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            <span className="truncate">{sess.title || 'Hội thoại mới'}</span>
                          </span>
                          {hasBlueDot && (
                            <span
                              aria-label="Có cập nhật mới hoặc đang chạy nền"
                              className="h-2 w-2 shrink-0 rounded-full bg-sky-500"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Sticky Thumb-Zone Bottom Action Bar: [+ Mới] left · [Tìm kiếm | Cài đặt] right (>= 44x44px) */}
            <div className="safe-pb flex shrink-0 items-center justify-between gap-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3.5 py-3 backdrop-blur-xl">
              <button
                type="button"
                data-testid="mobile-drawer-new-chat-btn"
                onClick={() => {
                  onCreateNewChat();
                  onClose();
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-opacity hover:opacity-92"
              >
                <Plus className="h-4 w-4" strokeWidth={2.2} />
                <span>Mới</span>
              </button>

              <div className="inline-flex items-center overflow-hidden rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                <button
                  type="button"
                  data-testid="mobile-drawer-search-btn"
                  onClick={() => {
                    onClose();
                    onOpenSearch();
                  }}
                  aria-label="Tìm kiếm"
                  className="flex min-h-[44px] min-w-[48px] items-center justify-center gap-1.5 px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Search className="h-4 w-4" strokeWidth={1.85} />
                  <span>Tìm</span>
                </button>
                <span className="h-5 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
                <button
                  type="button"
                  data-testid="mobile-drawer-settings-btn"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  aria-label="Cài đặt"
                  className="flex min-h-[44px] min-w-[48px] items-center justify-center gap-1.5 px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Settings className="h-4 w-4" strokeWidth={1.85} />
                  <span>Cài đặt</span>
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
