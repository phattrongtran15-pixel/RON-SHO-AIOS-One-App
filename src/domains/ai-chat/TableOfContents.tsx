import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripHorizontal, ListTree, X } from 'lucide-react';
import {
  buildHeadingEntriesFromElements,
  clampTocMaxHeight,
  clampTocWidth,
  computeScrollSpyActiveId,
  extractDocumentHeadings,
  TOC_DEFAULT_WIDTH,
  TOC_MAX_WIDTH,
  TOC_MIN_HEIGHT,
  TOC_MIN_WIDTH,
  type ScannedHeadingInput,
  type TocHeading,
} from '../../core/logic';

const TOC_WIDTH_STORAGE_KEY = 'ron_sho_toc_width_v1';
const TOC_HEIGHT_STORAGE_KEY = 'ron_sho_toc_height_v1';

interface TableOfContentsProps {
  /** Container ref wrapping the DocumentCanvas content to scan live H1, H2, and H3 DOM elements. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Scrollable parent container ref for live scroll-spy tracking. */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Current page title (used as dependency and fallback in Edit mode). */
  pageTitle: string;
  /** Raw markdown content (used as dependency and fallback in Edit mode when textarea is shown). */
  content: string;
  /** Current DocumentCanvas mode ('view' renders HTML headings; 'edit' renders textarea). */
  mode: 'view' | 'edit';
  activeHeadingId: string | null;
  onActiveHeadingChange?: (id: string | null) => void;
  onSelectHeading: (heading: TocHeading) => void;
  onHeadingsChange?: (headings: TocHeading[]) => void;
  onHide?: () => void;
}

function headingsSignature(list: TocHeading[]): string {
  return list
    .map((h) => `${h.id}::${h.level}::${h.text}::${h.isTitle ? 1 : 0}`)
    .join('\n');
}

/**
 * Scans all H1, H2, and H3 elements inside the DocumentCanvas container,
 * assigns deterministic anchor IDs to DOM elements, and syncs live via MutationObserver.
 */
export function useScannedDocumentHeadings(
  containerRef: React.RefObject<HTMLElement | null>,
  pageTitle: string,
  content: string,
  mode: 'view' | 'edit',
): TocHeading[] {
  const [scanned, setScanned] = useState<TocHeading[]>([]);
  const lastSigRef = useRef<string>('');

  const commitHeadings = React.useCallback((next: TocHeading[]) => {
    const sig = headingsSignature(next);
    if (sig === lastSigRef.current) return;
    lastSigRef.current = sig;
    setScanned(next);
  }, []);

  const editModeHeadings = useMemo(() => {
    const items: TocHeading[] = [];
    const trimmedTitle = pageTitle.trim();
    const mdHeadings = extractDocumentHeadings(content);

    if (trimmedTitle) {
      const titleEntry = buildHeadingEntriesFromElements([
        { tagName: 'H1', text: trimmedTitle, isTitle: true },
      ])[0];
      if (titleEntry) {
        items.push({
          ...titleEntry,
          id: `doc-title-${titleEntry.id}`,
          isTitle: true,
        });
      }
    }

    for (const h of mdHeadings) {
      items.push(h);
    }
    return items;
  }, [pageTitle, content]);

  useEffect(() => {
    if (mode === 'edit') {
      commitHeadings(editModeHeadings);
      return;
    }

    const container = containerRef.current;
    if (!container) {
      commitHeadings(editModeHeadings);
      return;
    }

    const scanDomHeadings = () => {
      const domNodes = Array.from(
        container.querySelectorAll<HTMLElement>('h1, h2, h3'),
      );

      const descriptors: ScannedHeadingInput[] = [];
      const matchedNodes: HTMLElement[] = [];

      for (const el of domNodes) {
        const titleInput = el.querySelector<HTMLInputElement>('input');
        const isTitle = el.dataset.docTitle === 'true' || Boolean(titleInput);
        const text = (titleInput ? titleInput.value : el.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!text) continue;

        descriptors.push({
          tagName: el.tagName,
          text,
          existingId: el.id || undefined,
          isTitle,
        });
        matchedNodes.push(el);
      }

      const entries = buildHeadingEntriesFromElements(descriptors);

      entries.forEach((entry, idx) => {
        const el = matchedNodes[idx];
        if (!el) return;
        const stableId = entry.isTitle ? `doc-title-${entry.id}` : entry.id;
        entry.id = stableId;
        if (el.id !== stableId) {
          el.id = stableId;
        }
        if (el.dataset.tocId !== stableId) {
          el.dataset.tocId = stableId;
        }
        if (!el.classList.contains('scroll-mt-6')) {
          el.classList.add('scroll-mt-6');
        }
      });

      commitHeadings(entries);
    };

    scanDomHeadings();

    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        scanDomHeadings();
      });
    });
    observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [containerRef, pageTitle, content, mode, editModeHeadings, commitHeadings]);

  return scanned;
}

export const TableOfContents: React.FC<TableOfContentsProps> = ({
  containerRef,
  scrollContainerRef,
  pageTitle,
  content,
  mode,
  activeHeadingId,
  onActiveHeadingChange,
  onSelectHeading,
  onHeadingsChange,
  onHide,
}) => {
  const headings = useScannedDocumentHeadings(
    containerRef,
    pageTitle,
    content,
    mode,
  );
  const onHeadingsChangeRef = useRef(onHeadingsChange);
  onHeadingsChangeRef.current = onHeadingsChange;
  const onActiveChangeRef = useRef(onActiveHeadingChange);
  onActiveChangeRef.current = onActiveHeadingChange;

  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    activeHeadingId ?? null,
  );
  const resolvedActiveId =
    activeHeadingId !== undefined ? activeHeadingId : internalActiveId;

  const commitActiveId = React.useCallback((id: string | null) => {
    setInternalActiveId(id);
    onActiveChangeRef.current?.(id);
  }, []);

  const navRef = useRef<HTMLElement>(null);
  const clickLockUntilRef = useRef<number>(0);

  const [tocWidth, setTocWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(TOC_WIDTH_STORAGE_KEY));
      return saved ? clampTocWidth(saved) : TOC_DEFAULT_WIDTH;
    } catch {
      return TOC_DEFAULT_WIDTH;
    }
  });
  const [tocMaxHeight, setTocMaxHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(TOC_HEIGHT_STORAGE_KEY));
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
      return saved ? clampTocMaxHeight(saved, vh) : clampTocMaxHeight(460, vh);
    } catch {
      return 460;
    }
  });
  const [collapsedBody, setCollapsedBody] = useState(false);

  const resizingWidthRef = useRef<{ startX: number; startW: number } | null>(null);
  const resizingHeightRef = useRef<{ startY: number; startH: number } | null>(null);

  useEffect(() => {
    onHeadingsChangeRef.current?.(headings);
  }, [headings]);

  // Keep active heading valid whenever scanned headings change
  useEffect(() => {
    if (headings.length === 0) {
      if (resolvedActiveId !== null) commitActiveId(null);
      return;
    }
    if (!resolvedActiveId || !headings.some((h) => h.id === resolvedActiveId)) {
      commitActiveId(headings[0].id);
    }
  }, [headings, resolvedActiveId, commitActiveId]);

  // Authoritative Scroll Spy inside TableOfContents:
  // Combines IntersectionObserver + scroll container geometry (computeScrollSpyActiveId)
  // with a short click-jump lock so clicking a TOC item highlights smoothly without jitter.
  useEffect(() => {
    const scrollEl = scrollContainerRef?.current;
    const docEl = containerRef.current;
    if (!scrollEl || !docEl || headings.length === 0) return;

    let rafId = 0;

    const syncActiveHeading = () => {
      rafId = 0;
      if (Date.now() < clickLockUntilRef.current) return;

      if (mode === 'edit') {
        const scrollable = Math.max(1, scrollEl.scrollHeight - scrollEl.clientHeight);
        const ratio = Math.min(1, Math.max(0, scrollEl.scrollTop / scrollable));
        const totalLines = Math.max(1, content.split('\n').length);
        const currentLine = Math.round(ratio * totalLines) + 1;

        let active = headings[0]?.id ?? null;
        for (const h of headings) {
          if (h.lineNumber <= currentLine) {
            active = h.id;
          } else {
            break;
          }
        }
        if (scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 24) {
          active = headings[headings.length - 1]?.id ?? active;
        }
        if (active) commitActiveId(active);
        return;
      }

      const containerTop = scrollEl.getBoundingClientRect().top;
      const nodes = Array.from(docEl.querySelectorAll<HTMLElement>('[data-toc-id]'));
      if (nodes.length === 0) return;

      const offsets = nodes
        .map((el) => ({
          id: el.dataset.tocId || el.id,
          relativeTop: el.getBoundingClientRect().top - containerTop,
        }))
        .filter((item) => Boolean(item.id));

      const nextActive = computeScrollSpyActiveId(
        offsets,
        {
          scrollTop: scrollEl.scrollTop,
          scrollHeight: scrollEl.scrollHeight,
          clientHeight: scrollEl.clientHeight,
        },
        104,
      );
      if (nextActive) {
        commitActiveId(nextActive);
      }
    };

    const scheduleSync = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncActiveHeading);
      }
    };

    const releaseClickLock = () => {
      if (clickLockUntilRef.current > 0) {
        clickLockUntilRef.current = 0;
        scheduleSync();
      }
    };

    syncActiveHeading();
    scrollEl.addEventListener('scroll', scheduleSync, { passive: true });
    scrollEl.addEventListener('wheel', releaseClickLock, { passive: true });
    scrollEl.addEventListener('touchstart', releaseClickLock, { passive: true });
    window.addEventListener('resize', scheduleSync, { passive: true });

    let intersectionObserver: IntersectionObserver | null = null;
    if (mode === 'view' && typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(scheduleSync, {
        root: scrollEl,
        rootMargin: '-20px 0px -65% 0px',
        threshold: [0, 0.5, 1],
      });
      docEl.querySelectorAll<HTMLElement>('[data-toc-id]').forEach((el) => {
        intersectionObserver?.observe(el);
      });
    }

    return () => {
      scrollEl.removeEventListener('scroll', scheduleSync);
      scrollEl.removeEventListener('wheel', releaseClickLock);
      scrollEl.removeEventListener('touchstart', releaseClickLock);
      window.removeEventListener('resize', scheduleSync);
      intersectionObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [containerRef, scrollContainerRef, mode, headings, content, commitActiveId]);

  // Keep the active TOC button visible inside the TOC scroll area
  useEffect(() => {
    if (!resolvedActiveId || !navRef.current || collapsedBody) return;
    const activeBtn = navRef.current.querySelector<HTMLElement>('[aria-current="location"]');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }, [resolvedActiveId, collapsedBody]);

  // Pointer drag handlers for flexible width & height resizing within safe bounds
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (resizingWidthRef.current) {
        const delta = resizingWidthRef.current.startX - e.clientX;
        const nextW = clampTocWidth(resizingWidthRef.current.startW + delta);
        setTocWidth(nextW);
        try {
          localStorage.setItem(TOC_WIDTH_STORAGE_KEY, String(nextW));
        } catch {
          // ignore
        }
      } else if (resizingHeightRef.current) {
        const delta = e.clientY - resizingHeightRef.current.startY;
        const nextH = clampTocMaxHeight(
          resizingHeightRef.current.startH + delta,
          window.innerHeight,
        );
        setTocMaxHeight(nextH);
        try {
          localStorage.setItem(TOC_HEIGHT_STORAGE_KEY, String(nextH));
        } catch {
          // ignore
        }
      }
    };

    const onMouseUp = () => {
      if (resizingWidthRef.current || resizingHeightRef.current) {
        resizingWidthRef.current = null;
        resizingHeightRef.current = null;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const minLevel = useMemo(
    () => (headings.length > 0 ? Math.min(...headings.map((h) => h.level)) : 1),
    [headings],
  );

  const handleItemClick = (heading: TocHeading) => {
    clickLockUntilRef.current = Date.now() + 550;
    commitActiveId(heading.id);
    onSelectHeading(heading);
  };

  return (
    <aside
      aria-label="Mục lục tài liệu"
      data-testid="document-toc-sidebar"
      style={{ width: `${tocWidth}px` }}
      className="sticky top-6 hidden shrink-0 self-start pl-3.5 lg:block"
    >
      {/* Left Vertical Drag Handle: Drag to resize width within [156px..320px] */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Kéo để đổi chiều rộng mục lục"
        aria-valuemin={TOC_MIN_WIDTH}
        aria-valuemax={TOC_MAX_WIDTH}
        aria-valuenow={tocWidth}
        title="Kéo để chỉnh độ rộng mục lục (nhấp đúp để mặc định)"
        onMouseDown={(e) => {
          e.preventDefault();
          resizingWidthRef.current = { startX: e.clientX, startW: tocWidth };
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
        }}
        onDoubleClick={() => {
          setTocWidth(TOC_DEFAULT_WIDTH);
          try {
            localStorage.setItem(TOC_WIDTH_STORAGE_KEY, String(TOC_DEFAULT_WIDTH));
          } catch {
            // ignore
          }
        }}
        className="group absolute inset-y-0 left-0 flex w-2.5 cursor-col-resize items-center justify-center"
      >
        <span className="h-full w-px bg-[var(--border-hairline)] transition-colors group-hover:w-[2px] group-hover:bg-[var(--border-strong)]" />
      </div>

      {/* Header Row */}
      <div className="mb-2 flex items-center justify-between gap-1.5">
        <div className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-tight text-[var(--text-secondary)]">
          <ListTree className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          <span className="truncate">Mục lục</span>
          {headings.length > 0 && (
            <span className="font-mono font-normal text-[var(--text-muted)] tabular-nums">
              · {headings.length}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setCollapsedBody((v) => !v)}
            aria-label={collapsedBody ? 'Mở rộng danh sách mục lục' : 'Thu gọn danh sách mục lục'}
            title={collapsedBody ? 'Mở rộng mục lục' : 'Thu gọn mục lục'}
            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {collapsedBody ? (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
          {onHide && (
            <button
              type="button"
              onClick={onHide}
              aria-label="Ẩn bảng mục lục"
              title="Ẩn mục lục"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {!collapsedBody && (
        <>
          {headings.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Thêm tiêu đề H1, H2 hoặc H3 trong tài liệu để tự động tạo mục lục điều hướng.
            </p>
          ) : (
            <nav
              ref={navRef}
              aria-label="Điều hướng mục lục"
              style={{ maxHeight: `${tocMaxHeight}px` }}
              className="relative space-y-0.5 overflow-y-auto pr-1"
            >
              {headings.map((heading) => {
                const isActive = heading.id === resolvedActiveId;
                const depth = Math.max(0, heading.level - minLevel);
                const indentClass =
                  depth === 0 ? 'pl-2.5' : depth === 1 ? 'pl-4' : 'pl-6';

                return (
                  <button
                    key={heading.id}
                    type="button"
                    data-heading-id={heading.id}
                    onClick={() => handleItemClick(heading)}
                    aria-current={isActive ? 'location' : undefined}
                    title={heading.text}
                    className={`relative flex w-full items-center rounded-[8px] py-1.5 pr-2 text-left text-[12px] leading-snug transition-colors duration-150 ${indentClass} ${
                      isActive
                        ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent-primary)] transition-opacity"
                      />
                    )}
                    <span className="truncate">{heading.text}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Bottom Vertical Resize Handle: Drag to lengthen/shorten TOC list within safe bounds */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Kéo để kéo dài hoặc thu ngắn mục lục"
            aria-valuemin={TOC_MIN_HEIGHT}
            aria-valuenow={tocMaxHeight}
            title="Kéo lên/xuống để chỉnh độ dài danh sách mục lục"
            onMouseDown={(e) => {
              e.preventDefault();
              resizingHeightRef.current = { startY: e.clientY, startH: tocMaxHeight };
              document.body.style.cursor = 'ns-resize';
              document.body.style.userSelect = 'none';
            }}
            onDoubleClick={() => {
              const resetH = clampTocMaxHeight(460, window.innerHeight);
              setTocMaxHeight(resetH);
              try {
                localStorage.setItem(TOC_HEIGHT_STORAGE_KEY, String(resetH));
              } catch {
                // ignore
              }
            }}
            className="mt-1.5 flex h-4 w-full cursor-ns-resize items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-50 transition-opacity hover:bg-[var(--bg-hover)] hover:opacity-100"
          >
            <GripHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          </div>
        </>
      )}
    </aside>
  );
};

interface CollapsedTocTriggerProps {
  headings: TocHeading[];
  activeHeadingId: string | null;
  onExpand: () => void;
}

/**
 * Minimal Notion-style right-edge mini-bars handle shown when the TOC is hidden,
 * letting the user glance at document structure and re-open TOC in one click.
 */
export const CollapsedTocTrigger: React.FC<CollapsedTocTriggerProps> = ({
  headings,
  activeHeadingId,
  onExpand,
}) => {
  const previewBars = headings.slice(0, 10);
  return (
    <button
      type="button"
      onClick={onExpand}
      data-testid="collapsed-toc-trigger"
      aria-label="Hiện bảng mục lục"
      title={`Hiện mục lục (${headings.length} mục)`}
      className="sticky top-8 hidden shrink-0 self-start flex-col items-end gap-1.5 rounded-[8px] px-1.5 py-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] lg:flex"
    >
      {previewBars.length === 0 ? (
        <ListTree className="h-3.5 w-3.5" strokeWidth={1.75} />
      ) : (
        previewBars.map((h) => {
          const isActive = h.id === activeHeadingId;
          const widthClass = h.level === 1 ? 'w-4' : h.level === 2 ? 'w-3' : 'w-2';
          return (
            <span
              key={h.id}
              aria-hidden="true"
              className={`block h-[2px] rounded-full transition-colors ${widthClass} ${
                isActive ? 'bg-[var(--text-primary)]' : 'bg-[var(--border-strong)]'
              }`}
            />
          );
        })
      )}
    </button>
  );
};

interface MobileTableOfContentsProps {
  open: boolean;
  headings: TocHeading[];
  activeHeadingId: string | null;
  onSelectHeading: (heading: TocHeading) => void;
  onClose: () => void;
}

export const MobileTableOfContents: React.FC<MobileTableOfContentsProps> = ({
  open,
  headings,
  activeHeadingId,
  onSelectHeading,
  onClose,
}) => {
  const minLevel = useMemo(
    () => (headings.length > 0 ? Math.min(...headings.map((h) => h.level)) : 1),
    [headings],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 lg:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <nav
        aria-label="Mục lục tài liệu di động"
        className="flex h-full w-72 max-w-[85vw] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
      >
        <div className="flex h-[44px] items-center justify-between border-b border-[var(--border-hairline)] px-3">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Mục lục tài liệu ({headings.length})
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng mục lục"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {headings.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
              Chưa có tiêu đề H1–H3 trong tài liệu này.
            </p>
          ) : (
            headings.map((h) => {
              const isActive = h.id === activeHeadingId;
              const depth = Math.max(0, h.level - minLevel);
              const indentClass =
                depth === 0 ? 'pl-3' : depth === 1 ? 'pl-6' : 'pl-9';
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHeading(h)}
                  aria-current={isActive ? 'location' : undefined}
                  className={`flex min-h-[44px] w-full items-center rounded-[8px] pr-3 text-left text-[13px] transition-colors ${indentClass} ${
                    isActive
                      ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{h.text}</span>
                </button>
              );
            })
          )}
        </div>
      </nav>
    </div>
  );
};
