import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Folder,
  Globe,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { GEMINI_MODELS } from './aiGateway';
import {
  collectAllDocumentTags,
  extractHighlightSnippet,
  formatViRelativeTime,
  normalizeSearchFold,
  searchCommandPalette,
  type PaletteResultItem,
  type PaletteScope,
} from './logic';
import type {
  ArtifactItem,
  AuditLog,
  DomainId,
  Project,
  Session,
  SourceDoc,
  WorkspacePage,
} from './types';

interface CommandPaletteProps {
  open: boolean;
  initialTag?: string | null;
  onClose: () => void;
  pages: WorkspacePage[];
  sessions: Session[];
  projects: Project[];
  sources?: SourceDoc[];
  artifacts?: ArtifactItem[];
  auditLogs?: AuditLog[];
  onSelectPage: (pageId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onSelectProject: (projectId: string) => void;
  onSelectSettingsCategory: (tab: 'providers' | 'backup' | 'audit') => void;
  onSelectModel: (modelId: string) => void;
  onSelectDomain: (domain: DomainId) => void;
  onRunAction: (actionId: string) => void;
  onAskAiAboutItem?: (prompt: string) => void;
}

const SCOPE_TABS: Array<{ id: PaletteScope; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'docs', label: 'Tài liệu' },
  { id: 'work', label: 'Work' },
  { id: 'ai', label: 'AI' },
  { id: 'evidence', label: 'Bằng chứng' },
];

const CATEGORY_LABELS: Record<PaletteResultItem['category'], string> = {
  page: 'Tài liệu',
  session: 'AI Chat',
  project: 'Dự án',
  source: 'Nguồn',
  artifact: 'Artifact',
  audit: 'Nhật ký',
  settings: 'Cài đặt',
  model: 'Mô hình',
  domain: 'Không gian',
  action: 'Lệnh nhanh',
  'ask-ai': 'Hỏi AI',
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  initialTag = null,
  onClose,
  pages,
  sessions,
  projects,
  sources = [],
  artifacts = [],
  auditLogs = [],
  onSelectPage,
  onSelectSession,
  onSelectProject,
  onSelectSettingsCategory,
  onSelectModel,
  onSelectDomain,
  onRunAction,
  onAskAiAboutItem,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<PaletteScope>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [highPriorityOnly, setHighPriorityOnly] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [titleOnly, setTitleOnly] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const highPriorityCount = useMemo(
    () => pages.filter((p) => Boolean(p.highPriority)).length,
    [pages],
  );

  const items = useMemo(
    () =>
      searchCommandPalette({
        query,
        scope,
        titleOnly,
        selectedTags,
        highPriorityOnly,
        recentOnly,
        pages,
        sessions,
        projects,
        sources,
        artifacts: artifacts.map((a) => ({
          id: a.id,
          title: a.title,
          kind: a.kind,
          language: a.language,
          content: a.versions[a.versions.length - 1]?.content ?? '',
        })),
        auditLogs,
        models: GEMINI_MODELS.map((m) => ({ id: m.id, label: m.label, note: m.note })),
      }),
    [
      query,
      scope,
      titleOnly,
      selectedTags,
      highPriorityOnly,
      recentOnly,
      pages,
      sessions,
      projects,
      sources,
      artifacts,
      auditLogs,
    ],
  );

  const visibleItems = useMemo(() => items.slice(0, 36), [items]);
  const selectedItem = visibleItems[selectedIndex] ?? visibleItems[0] ?? null;
  const allDocTags = useMemo(() => collectAllDocumentTags(pages).slice(0, 14), [pages]);
  const selectedTagSet = useMemo(
    () => new Set(selectedTags.map((t) => normalizeSearchFold(t))),
    [selectedTags],
  );

  const toggleTagFilter = (tag: string) => {
    const folded = normalizeSearchFold(tag);
    setSelectedTags((prev) => {
      const exists = prev.some((t) => normalizeSearchFold(t) === folded);
      const next = exists
        ? prev.filter((t) => normalizeSearchFold(t) !== folded)
        : [...prev, tag];
      if (next.length > 0) setScope('docs');
      return next;
    });
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (open) {
      setQuery('');
      setTitleOnly(false);
      setHighPriorityOnly(false);
      setRecentOnly(false);
      setSelectedIndex(0);
      if (initialTag && initialTag.trim()) {
        setSelectedTags([initialTag.trim()]);
        setScope('docs');
      } else {
        setSelectedTags([]);
        setScope('all');
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, initialTag]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope, titleOnly, selectedTags, highPriorityOnly, recentOnly]);

  const executeItem = (item: PaletteResultItem) => {
    onClose();
    if (item.category === 'ask-ai') {
      onAskAiAboutItem?.(item.payload);
    } else if (item.category === 'page') {
      onSelectPage(item.payload);
    } else if (item.category === 'session') {
      onSelectSession(item.payload);
    } else if (item.category === 'project') {
      onSelectProject(item.payload);
    } else if (item.category === 'source') {
      onRunAction('open-notebook');
    } else if (item.category === 'artifact') {
      onSelectDomain('workspace');
    } else if (item.category === 'audit') {
      onSelectSettingsCategory('audit');
    } else if (item.category === 'settings') {
      onSelectSettingsCategory(item.payload as 'providers' | 'backup' | 'audit');
    } else if (item.category === 'model') {
      onSelectModel(item.payload);
    } else if (item.category === 'domain') {
      onSelectDomain(item.payload as DomainId);
    } else if (item.category === 'action') {
      onRunAction(item.payload);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          visibleItems.length === 0 ? 0 : (prev + 1) % visibleItems.length,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          visibleItems.length === 0
            ? 0
            : (prev - 1 + visibleItems.length) % visibleItems.length,
        );
      } else if (e.key === 'Enter' && visibleItems[selectedIndex]) {
        e.preventDefault();
        executeItem(visibleItems[selectedIndex]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, visibleItems, selectedIndex]);

  if (!open) return null;

  const renderIcon = (cat: PaletteResultItem['category']) => {
    switch (cat) {
      case 'page':
        return <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'session':
        return <MessageSquare className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'project':
        return <Folder className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'source':
        return <BookOpen className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'artifact':
        return <FileCode2 className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'audit':
        return <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'settings':
        return <Settings className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'model':
        return <Cpu className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'domain':
        return <Globe className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
      case 'action':
      case 'ask-ai':
        return <Sparkles className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />;
    }
  };

  const snippet = selectedItem
    ? extractHighlightSnippet(selectedItem.previewText, query, 520)
    : null;

  const handleAskAboutSelected = () => {
    if (!selectedItem || !onAskAiAboutItem) return;
    const contextSnippet = selectedItem.previewText.slice(0, 800);
    const prompt =
      selectedItem.category === 'ask-ai'
        ? selectedItem.payload
        : `Phân tích nhanh mục "${selectedItem.title}" (${CATEGORY_LABELS[selectedItem.category]}) và đề xuất 3 hành động tiếp theo:\n\n${contextSnippet}`;
    onClose();
    onAskAiAboutItem(prompt);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 pt-[6vh] backdrop-blur-[2px] transition-opacity duration-150 md:px-6 md:pt-[10vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh và hỏi AI"
    >
      <div
        className="flex h-[82vh] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] md:h-[70vh]"
        style={{ boxShadow: 'var(--shadow-popover)' }}
      >
        {/* Top Unified Search Bar */}
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tài liệu, hỏi AI hoặc chạy lệnh..."
            className="w-full bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            aria-pressed={showPreview}
            title={showPreview ? 'Ẩn khung xem trước' : 'Hiện khung xem trước'}
            className="hidden h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:inline-flex"
          >
            {showPreview ? (
              <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>{showPreview ? 'Ẩn xem trước' : 'Xem trước'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:min-w-0 md:h-8 md:w-8"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scope Filter Bar + Recent / High Priority / Title-Only Toggles */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Phạm vi tìm kiếm">
            {SCOPE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={scope === t.id}
                onClick={() => {
                  setScope(t.id);
                  if (t.id !== 'docs') {
                    setRecentOnly(false);
                    setHighPriorityOnly(false);
                    setSelectedTags([]);
                  }
                }}
                className={`min-h-[36px] rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                  scope === t.id
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="palette-recent-filter"
              onClick={() => {
                setRecentOnly((prev) => {
                  const next = !prev;
                  if (next) setScope('docs');
                  return next;
                });
                inputRef.current?.focus();
              }}
              aria-pressed={recentOnly}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                recentOnly
                  ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Gần đây</span>
              <span className="font-mono text-[10px] opacity-75 tabular-nums">
                {pages.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="palette-high-priority-filter"
              onClick={() => {
                setHighPriorityOnly((prev) => {
                  const next = !prev;
                  if (next) setScope('docs');
                  return next;
                });
                inputRef.current?.focus();
              }}
              aria-pressed={highPriorityOnly}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                highPriorityOnly
                  ? 'border-red-500/60 bg-red-500/15 text-red-400'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Star
                className="h-3.5 w-3.5 shrink-0 fill-red-500 text-red-500"
                strokeWidth={1.75}
              />
              <span>High Priority</span>
              <span className="font-mono text-[10px] opacity-75 tabular-nums">
                {highPriorityCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTitleOnly((v) => !v)}
              aria-pressed={titleOnly}
              className={`min-h-[36px] rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap md:min-h-0 ${
                titleOnly
                  ? 'border-[var(--text-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              Chỉ tiêu đề
            </button>
          </div>
        </div>

        {/* Interactive Multi-Tag Filter Bar (composable with text search) */}
        {allDocTags.length > 0 && (
          <div
            data-testid="palette-tag-filters"
            className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/35 px-4 py-1.5"
          >
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[var(--text-muted)]">
              <Tag className="h-3 w-3" strokeWidth={1.75} />
              <span>Lọc thẻ:</span>
            </span>
            {allDocTags.map(({ tag, count }) => {
              const isSelected = selectedTagSet.has(normalizeSearchFold(tag));
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleTagFilter(tag)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>#{tag}</span>
                  <span className="font-mono text-[10px] opacity-65 tabular-nums">{count}</span>
                </button>
              );
            })}
            {selectedTags.length > 0 && (
              <button
                type="button"
                data-testid="palette-clear-tags-btn"
                onClick={() => {
                  setSelectedTags([]);
                  inputRef.current?.focus();
                }}
                className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
                <span>Xóa lọc ({selectedTags.length})</span>
              </button>
            )}
          </div>
        )}

        {/* Main 2-Column Split Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Column: Results List */}
          <div
            className={`min-h-0 overflow-y-auto p-2 ${
              showPreview ? 'w-full md:w-[54%] md:border-r md:border-[var(--border-hairline)]' : 'w-full'
            }`}
          >
            {visibleItems.length === 0 ? (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                {highPriorityOnly
                  ? 'Chưa có tài liệu High Priority nào khớp bộ lọc hiện tại.'
                  : recentOnly
                    ? 'Chưa có tài liệu cập nhật gần đây nào khớp bộ lọc hiện tại.'
                    : `Không tìm thấy kết quả phù hợp${query ? ` cho “${query}”` : ''}${
                        selectedTags.length > 0
                          ? ` với thẻ ${selectedTags.map((t) => `#${t}`).join(', ')}`
                          : ''
                      }.`}
              </div>
            ) : (
              <div className="space-y-0.5">
                {visibleItems.map((item, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={item.category === 'page' ? 'palette-page-item' : undefined}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[8px] px-3 py-2 text-left transition-colors duration-100 md:min-h-0 ${
                        active ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {renderIcon(item.category)}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                            <span className="truncate">{item.title}</span>
                            {item.highPriority && (
                              <Star
                                data-testid="palette-item-high-priority-star"
                                aria-label="High Priority"
                                className="h-3.5 w-3.5 shrink-0 fill-red-500 text-red-500"
                                strokeWidth={1.75}
                              />
                            )}
                          </div>
                          {item.subtitle && (
                            <div className="truncate text-xs text-[var(--text-muted)]">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {recentOnly && item.category === 'page' && item.updatedAt ? (
                        <span
                          data-testid="palette-item-updated-at"
                          className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums"
                        >
                          {formatViRelativeTime(item.updatedAt)}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Highlight Preview Pane */}
          {showPreview && (
            <div className="hidden min-h-0 flex-1 flex-col bg-[var(--bg-canvas)] md:flex">
              {selectedItem ? (
                <>
                  <div className="shrink-0 border-b border-[var(--border-hairline)] px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      {renderIcon(selectedItem.category)}
                      <span>{selectedItem.meta || CATEGORY_LABELS[selectedItem.category]}</span>
                    </div>
                    <h3 className="mt-1.5 flex items-center gap-2 text-base font-semibold tracking-tight text-[var(--text-primary)]">
                      <span className="truncate">{selectedItem.title}</span>
                      {selectedItem.highPriority && (
                        <Star
                          aria-label="High Priority"
                          className="h-4 w-4 shrink-0 fill-red-500 text-red-500"
                          strokeWidth={1.75}
                        />
                      )}
                    </h3>
                    {selectedItem.tags && selectedItem.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                        {selectedItem.tags.map((t, i) => {
                          const isSelected = selectedTagSet.has(normalizeSearchFold(t));
                          return (
                            <React.Fragment key={t}>
                              {i > 0 && <span aria-hidden="true">·</span>}
                              <button
                                type="button"
                                onClick={() => toggleTagFilter(t)}
                                title={isSelected ? `Bỏ lọc thẻ #${t}` : `Lọc tài liệu theo thẻ #${t}`}
                                className={`underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline ${
                                  isSelected ? 'font-semibold text-[var(--text-primary)]' : ''
                                }`}
                              >
                                #{t}
                              </button>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    <div className="text-xs font-medium text-[var(--text-muted)]">
                      Đoạn trích xem trước
                    </div>
                    <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                      {snippet && snippet.match ? (
                        <>
                          <span>{snippet.before}</span>
                          <mark className="rounded bg-[var(--text-primary)]/15 px-1 py-0.5 font-semibold text-[var(--text-primary)]">
                            {snippet.match}
                          </mark>
                          <span>{snippet.after}</span>
                        </>
                      ) : (
                        <span>{snippet?.before || selectedItem.previewText}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-5 py-3">
                    {onAskAiAboutItem && (
                      <button
                        type="button"
                        onClick={handleAskAboutSelected}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
                      >
                        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Hỏi AI về mục này</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => executeItem(selectedItem)}
                      className="inline-flex h-8 items-center rounded-[8px] border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      Mở mục này
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center px-6 text-center text-xs text-[var(--text-muted)]">
                  Chọn một kết quả ở cột trái để xem trước nội dung nổi bật.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span>↑↓ Di chuyển · Enter Mở</span>
          <span>{visibleItems.length} kết quả · Esc Đóng</span>
        </div>
      </div>
    </div>
  );
};
