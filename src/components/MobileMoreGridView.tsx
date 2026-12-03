import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Box,
  CalendarClock,
  Check,
  Cpu,
  FolderKanban,
  GripVertical,
  Image as ImageIcon,
  Pin,
  PinOff,
  Plug,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import {
  filterMobileMoreItems,
  moveMobileMoreItemByStep,
  reorderMobileMoreItems,
  type MobileMoreItemId,
  type MobileMoreItemSpec,
} from '../core/mobileNative';

interface MobileMoreGridViewProps {
  moreOrder: MobileMoreItemId[];
  pinnedTabs: MobileMoreItemId[];
  onChangeMoreOrder: (next: MobileMoreItemId[]) => void;
  onTogglePinTab: (itemId: MobileMoreItemId) => void;
  onOpenItem: (itemId: MobileMoreItemId) => void;
  onOpenGlobalSearch: () => void;
  onOpenDrawer: () => void;
  counts?: Partial<Record<MobileMoreItemId, number>>;
}

export const MOBILE_MORE_ICONS: Record<MobileMoreItemId, React.ReactNode> = {
  artifacts: <Box className="h-5 w-5" strokeWidth={1.75} />,
  projects: <FolderKanban className="h-5 w-5" strokeWidth={1.75} />,
  studio: <ImageIcon className="h-5 w-5" strokeWidth={1.75} />,
  scheduled: <CalendarClock className="h-5 w-5" strokeWidth={1.75} />,
  local_agent: <Terminal className="h-5 w-5" strokeWidth={1.75} />,
  plugins: <Plug className="h-5 w-5" strokeWidth={1.75} />,
  personalization: <Sparkles className="h-5 w-5" strokeWidth={1.75} />,
  system_control: <Cpu className="h-5 w-5" strokeWidth={1.75} />,
};

export const MOBILE_MORE_ICON_COMPACT: Record<MobileMoreItemId, React.ReactNode> = {
  artifacts: <Box className="h-4 w-4" strokeWidth={1.8} />,
  projects: <FolderKanban className="h-4 w-4" strokeWidth={1.8} />,
  studio: <ImageIcon className="h-4 w-4" strokeWidth={1.8} />,
  scheduled: <CalendarClock className="h-4 w-4" strokeWidth={1.8} />,
  local_agent: <Terminal className="h-4 w-4" strokeWidth={1.8} />,
  plugins: <Plug className="h-4 w-4" strokeWidth={1.8} />,
  personalization: <Sparkles className="h-4 w-4" strokeWidth={1.8} />,
  system_control: <Cpu className="h-4 w-4" strokeWidth={1.8} />,
};

interface ContextMenuState {
  item: MobileMoreItemSpec;
  anchorRect: { top: number; left: number; width: number; height: number };
}

export const MobileMoreGridView: React.FC<MobileMoreGridViewProps> = ({
  moreOrder,
  pinnedTabs,
  onChangeMoreOrder,
  onTogglePinTab,
  onOpenItem,
  onOpenGlobalSearch,
  counts = {},
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [reorderMode, setReorderMode] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [draggedId, setDraggedId] = useState<MobileMoreItemId | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const visibleItems = useMemo(
    () => filterMobileMoreItems(moreOrder, searchQuery),
    [moreOrder, searchQuery],
  );

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu]);

  const openContextMenuForElement = (item: MobileMoreItemSpec, el: HTMLElement | null) => {
    const rect = el?.getBoundingClientRect();
    setContextMenu({
      item,
      anchorRect: rect
        ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
        : { top: 220, left: 24, width: 160, height: 112 },
    });
  };

  const handlePointerDown = (
    item: MobileMoreItemSpec,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (reorderMode || e.button === 2) return;
    longPressTriggeredRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    const targetEl = e.currentTarget;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore unsupported vibration
        }
      }
      openContextMenuForElement(item, targetEl);
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPress();
    }
  };

  const computePopoverStyle = (rect: ContextMenuState['anchorRect']): React.CSSProperties => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const menuWidth = 236;
    const menuHeight = 114;
    const left = Math.max(16, Math.min(vw - menuWidth - 16, rect.left + rect.width / 2 - menuWidth / 2));
    const preferBelow = rect.top + rect.height + 10 + menuHeight < vh - 90;
    const top = preferBelow
      ? rect.top + rect.height + 10
      : Math.max(20, rect.top - menuHeight - 10);
    return { top, left, width: menuWidth };
  };

  return (
    <div
      data-testid="mobile-more-grid-view"
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Clean Mobile Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
            Mở rộng
          </h1>
          <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
            {reorderMode
              ? 'Kéo thẻ hoặc bấm mũi tên để sắp xếp lưới 2×4'
              : 'Nhấn giữ một mục để ghim ra thanh tab dưới'}
          </p>
        </div>

        {reorderMode && (
          <button
            type="button"
            data-testid="mobile-more-reorder-done-btn"
            onClick={() => setReorderMode(false)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-92"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
            <span>Xong</span>
          </button>
        )}
      </header>

      {/* Scrollable 2x4 Rounded Card Grid */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div
          data-testid="mobile-more-grid"
          className="mx-auto grid max-w-md grid-cols-2 gap-3 pb-4"
        >
          {visibleItems.map((item, idx) => {
            const isPinned = pinnedTabs.includes(item.id);
            const itemCount = counts[item.id];
            const isActiveAnchor = contextMenu?.item.id === item.id;

            return (
              <motion.div
                key={item.id}
                layout={!prefersReducedMotion}
                animate={
                  reorderMode && !prefersReducedMotion
                    ? {
                        rotate: idx % 2 === 0 ? [-0.6, 0.6, -0.6] : [0.6, -0.6, 0.6],
                        scale: 1.01,
                      }
                    : { rotate: 0, scale: isActiveAnchor ? 1.02 : 1 }
                }
                transition={
                  reorderMode && !prefersReducedMotion
                    ? { repeat: Infinity, duration: 0.42, ease: 'easeInOut' }
                    : { duration: 0.16 }
                }
                data-testid={`mobile-more-tile-${item.id}`}
                draggable={reorderMode}
                onDragStart={() => setDraggedId(item.id)}
                onDragOver={(e) => {
                  if (!reorderMode || !draggedId || draggedId === item.id) return;
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!reorderMode || !draggedId || draggedId === item.id) return;
                  e.preventDefault();
                  onChangeMoreOrder(reorderMobileMoreItems(moreOrder, draggedId, item.id));
                  setDraggedId(null);
                }}
                onDragEnd={() => setDraggedId(null)}
                onPointerDown={(e) => handlePointerDown(item, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  clearLongPress();
                  if (!reorderMode) {
                    openContextMenuForElement(item, e.currentTarget);
                  }
                }}
                className={`relative select-none rounded-2xl border p-4 transition-colors ${
                  isActiveAnchor
                    ? 'z-40 border-[var(--accent-primary)] bg-[var(--bg-elevated)] shadow-lg'
                    : reorderMode
                      ? 'border-[var(--accent-primary)]/50 bg-[var(--bg-elevated)] shadow-sm'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] active:scale-[0.98]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (reorderMode) return;
                    onOpenItem(item.id);
                  }}
                  aria-label={item.label}
                  className="flex min-h-[84px] w-full flex-col items-start justify-between gap-2.5 text-left"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-canvas)] text-[var(--accent-primary)]">
                      {MOBILE_MORE_ICONS[item.id]}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {typeof itemCount === 'number' && itemCount > 0 && (
                        <span className="font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                          {itemCount}
                        </span>
                      )}
                      {isPinned && !reorderMode && (
                        <span
                          title="Đã ghim ra thanh tab dưới"
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]"
                        >
                          <Pin className="h-3 w-3" strokeWidth={2} />
                        </span>
                      )}
                      {reorderMode && (
                        <GripVertical className="h-4 w-4 text-[var(--text-muted)]" />
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 w-full">
                    <div className="truncate text-[14px] font-semibold leading-snug text-[var(--text-primary)]">
                      {item.label}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                      {item.subtitle}
                    </div>
                  </div>
                </button>

                {/* Touch-friendly reorder controls when in Reorder mode */}
                {reorderMode && (
                  <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-[var(--border-hairline)] pt-2">
                    <button
                      type="button"
                      data-testid={`mobile-more-move-prev-${item.id}`}
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeMoreOrder(moveMobileMoreItemByStep(moreOrder, item.id, -1));
                      }}
                      aria-label={`Di chuyển ${item.label} lên trước`}
                      className="flex h-8 flex-1 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid={`mobile-more-move-next-${item.id}`}
                      disabled={idx === visibleItems.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeMoreOrder(moveMobileMoreItemByStep(moreOrder, item.id, 1));
                      }}
                      aria-label={`Di chuyển ${item.label} ra sau`}
                      className="flex h-8 flex-1 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>

        {visibleItems.length === 0 && (
          <div className="mx-auto max-w-md rounded-2xl border border-dashed border-[var(--border-hairline)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            <p>Không tìm thấy ứng dụng phù hợp với “{searchQuery}”.</p>
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-4 text-xs font-medium text-[var(--text-primary)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Tìm toàn hệ thống (Ctrl+K)</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Thumb-Zone Search Pill right above Bottom Tab Bar */}
      <div className="shrink-0 px-4 pt-2 pb-[82px] md:pb-4">
        <div className="mx-auto flex max-w-md items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-1.5 shadow-sm">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.8} />
          <input
            type="search"
            data-testid="mobile-more-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm nhanh tính năng, dự án, MCP…"
            aria-label="Tìm nhanh trong lưới Mở rộng"
            className="min-h-[36px] min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              aria-label="Mở tìm kiếm toàn hệ thống"
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Tất cả
            </button>
          )}
        </div>
      </div>

      {/* Long-Press / Context Menu Popover with Subtle Dimmed Backdrop */}
      <AnimatePresence>
        {contextMenu && (
          <>
            <motion.div
              key="more-ctx-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
              onClick={() => setContextMenu(null)}
              data-testid="mobile-more-context-backdrop"
              className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px]"
            />
            <motion.div
              key="more-ctx-popover"
              role="menu"
              aria-label={`Tùy chọn cho ${contextMenu.item.label}`}
              data-testid="mobile-more-context-menu"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: 'easeOut' }}
              style={computePopoverStyle(contextMenu.anchorRect)}
              className="fixed z-50 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 p-1.5 shadow-2xl backdrop-blur-xl"
            >
              <button
                type="button"
                role="menuitem"
                data-testid="mobile-more-ctx-pin-btn"
                onClick={() => {
                  onTogglePinTab(contextMenu.item.id);
                  setContextMenu(null);
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                {pinnedTabs.includes(contextMenu.item.id) ? (
                  <>
                    <PinOff className="h-4 w-4 text-amber-400" strokeWidth={1.85} />
                    <span>Bỏ ghim khỏi thanh tab</span>
                  </>
                ) : (
                  <>
                    <Pin className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.85} />
                    <span>Ghim ra thanh tab dưới</span>
                  </>
                )}
              </button>

              <div className="my-1 border-t border-[var(--border-hairline)]" />

              <button
                type="button"
                role="menuitem"
                data-testid="mobile-more-ctx-reorder-btn"
                onClick={() => {
                  setContextMenu(null);
                  setReorderMode(true);
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <ArrowUpDown className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.85} />
                <span>Sắp xếp lại</span>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
