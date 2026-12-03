import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  Folder,
  NotebookPen,
  Pin,
  Search,
  Send,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { createId, db } from '../../core/db';
import type { Project, WorkspacePage } from '../../core/types';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';
import { MarkdownRenderer } from './MarkdownRenderer';

interface NotesKnowledgeViewProps {
  pages: WorkspacePage[];
  projects: Project[];
  activeProjectId: string | null;
  onCreatePage: (
    projectId?: string | null,
    initialTitle?: string,
    initialContent?: string,
  ) => Promise<WorkspacePage>;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onDeletePage?: (page: WorkspacePage) => void;
  onOpenNotebook3Col: () => void;
  onSendNoteToChat: (prompt: string) => void;
  onNotify: (msg: string) => void;
}

export const NotesKnowledgeView: React.FC<NotesKnowledgeViewProps> = ({
  pages,
  projects,
  activeProjectId,
  onCreatePage,
  onUpdatePage,
  onDeletePage,
  onOpenNotebook3Col,
  onSendNoteToChat,
  onNotify,
}) => {
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => pages[0]?.id ?? null,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [newTagInput, setNewTagInput] = useState('');
  const [converting, setConverting] = useState(false);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    pages.forEach((p) => (p.tags ?? []).forEach((t) => s.add(t)));
    return Array.from(s).sort();
  }, [pages]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...pages]
      .filter((p) => {
        if (pinnedOnly && !p.pinned) return false;
        if (folderFilter !== 'all') {
          if (folderFilter === 'unassigned' && p.projectId !== null) return false;
          if (folderFilter !== 'unassigned' && p.projectId !== folderFilter) return false;
        }
        if (tagFilter !== 'all' && !(p.tags ?? []).includes(tagFilter)) return false;
        if (q) {
          const hay = `${p.title} ${p.content} ${(p.tags ?? []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt);
  }, [pages, searchQuery, folderFilter, tagFilter, pinnedOnly]);

  const activeNote = useMemo(
    () =>
      filteredPages.find((p) => p.id === selectedNoteId) ??
      pages.find((p) => p.id === selectedNoteId) ??
      filteredPages[0] ??
      null,
    [filteredPages, pages, selectedNoteId],
  );

  const handleCreateNote = async () => {
    const targetProject =
      folderFilter !== 'all' && folderFilter !== 'unassigned' ? folderFilter : activeProjectId;
    const created = await onCreatePage(
      targetProject,
      'Ghi chú mới',
      '## Ý chính\n\n- Ghi nhanh ý tưởng, mục tiêu hoặc trích đoạn nghiên cứu tại đây.\n\n## Hành động tiếp theo\n\n- [ ] Chuyển thành Nguồn Notebook 3 cột khi đủ dữ kiện',
    );
    setSelectedNoteId(created.id);
    onNotify('Đã tạo ghi chú mới trong Notes & Tri thức.');
  };

  const handleAddTag = async () => {
    if (!activeNote) return;
    const clean = newTagInput.trim();
    if (!clean) return;
    const nextTags = Array.from(new Set([...(activeNote.tags ?? []), clean]));
    await onUpdatePage(activeNote.id, { tags: nextTags, updatedAt: Date.now() });
    setNewTagInput('');
  };

  const handleRemoveTag = async (tag: string) => {
    if (!activeNote) return;
    const nextTags = (activeNote.tags ?? []).filter((t) => t !== tag);
    await onUpdatePage(activeNote.id, { tags: nextTags, updatedAt: Date.now() });
  };

  const handleConvertToNotebookSource = async () => {
    if (!activeNote || converting) return;
    setConverting(true);
    try {
      const sourceId = createId('src_note');
      await db.sources.put({
        id: sourceId,
        projectId: activeNote.projectId ?? activeProjectId ?? null,
        name: `[Note] ${activeNote.title || 'Ghi chú không tiêu đề'}`,
        fileType: 'markdown',
        charCount: activeNote.content.length,
        content: activeNote.content || activeNote.title,
        enabled: true,
        createdAt: Date.now(),
      });
      onNotify(`Đã chuyển "${activeNote.title}" thành Nguồn trong Notebook 3 cột!`);
      onOpenNotebook3Col();
    } finally {
      setConverting(false);
    }
  };

  const handleSendToDot = () => {
    if (!activeNote) return;
    const snippet = activeNote.content.slice(0, 4000);
    onSendNoteToChat(
      `Dot ơi, hãy phân tích và nâng cấp ghi chú "${activeNote.title}" này thành kế hoạch hành động rõ ràng kèm kiểm tra rủi ro GP-07:\n\n${snippet}`,
    );
  };

  return (
    <div
      data-testid="notes-knowledge-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <NotebookPen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-semibold">Notes &amp; Tri thức</h1>
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                {pages.length} ghi chú
              </span>
            </div>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              Viết nhanh Markdown, gắn nhãn thư mục và chuyển 1 chạm sang Notebook 3 cột hoặc Trợ lý Dot.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FeatureExplainerButton featureId="notes_hub" compact />
          <button
            type="button"
            data-testid="notes-create-btn"
            onClick={() => void handleCreateNote()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Tạo ghi chú mới</span>
          </button>
        </div>
      </div>

      {/* Main 2-Pane Split */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left List & Filters */}
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/45 md:w-[290px] md:border-r md:border-b-0">
          <div className="space-y-2 border-b border-[var(--border-hairline)] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="search"
                data-testid="notes-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh tiêu đề, nội dung, tag..."
                aria-label="Tìm nhanh ghi chú"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                aria-label="Lọc theo thư mục dự án"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
              >
                <option value="all">Tất cả thư mục</option>
                <option value="unassigned">Ghi chú rời</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setPinnedOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                  pinnedOnly
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Pin className="h-3 w-3" />
                <span>Ghim</span>
              </button>
            </div>

            {allTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setTagFilter('all')}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    tagFilter === 'all'
                      ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  Tất cả tag
                </button>
                {allTags.slice(0, 8).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(tagFilter === tag ? 'all' : tag)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      tagFilter === tag
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-h-0 max-h-[220px] flex-1 space-y-1 overflow-y-auto p-2 md:max-h-none">
            {filteredPages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-center text-xs text-[var(--text-muted)]">
                Không tìm thấy ghi chú phù hợp.
              </div>
            ) : (
              filteredPages.map((note) => {
                const isSelected = activeNote?.id === note.id;
                const projName = projects.find((p) => p.id === note.projectId)?.name;
                return (
                  <button
                    key={note.id}
                    type="button"
                    data-testid={`note-list-item-${note.id}`}
                    onClick={() => setSelectedNoteId(note.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)]/50 bg-[var(--bg-canvas)] shadow-xs'
                        : 'border-transparent hover:bg-[var(--bg-hover)]/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {note.title || 'Không tiêu đề'}
                      </span>
                      {note.pinned && <Pin className="h-3 w-3 shrink-0 text-amber-400" />}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {note.content.replace(/[#>*`\-]/g, '').trim().slice(0, 95) || 'Ghi chú trống…'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                      {projName && (
                        <span className="inline-flex items-center gap-0.5 text-[var(--text-secondary)]">
                          <Folder className="h-2.5 w-2.5" />
                          {projName}
                        </span>
                      )}
                      {(note.tags ?? []).slice(0, 2).map((t) => (
                        <span key={t} className="rounded bg-[var(--bg-elevated)] px-1 py-0.2">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Editor & Actions */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!activeNote ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <NotebookPen className="h-8 w-8 text-[var(--text-muted)]" />
              <div className="text-sm font-medium">Chọn một ghi chú hoặc tạo ghi chú mới</div>
              <button
                type="button"
                onClick={() => void handleCreateNote()}
                className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-medium text-[var(--btn-primary-fg)]"
              >
                + Tạo ghi chú đầu tiên
              </button>
            </div>
          ) : (
            <>
              {/* Note Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 px-4 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="note-convert-notebook-btn"
                    disabled={converting}
                    onClick={() => void handleConvertToNotebookSource()}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2.5 py-1 text-xs font-medium text-sky-300 transition-colors hover:bg-sky-500/20"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Chuyển thành Nguồn Notebook 3 cột</span>
                  </button>

                  <button
                    type="button"
                    data-testid="note-send-dot-btn"
                    onClick={handleSendToDot}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/12 px-2.5 py-1 text-xs font-medium text-violet-300 transition-colors hover:bg-violet-500/20"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Gửi cho Dot / Chat xử lý</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                    {(['edit', 'split', 'preview'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setViewMode(m)}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          viewMode === m
                            ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {m === 'edit' ? 'Viết' : m === 'split' ? 'Chia đôi' : 'Xem'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    aria-label={activeNote.pinned ? 'Bỏ ghim ghi chú' : 'Ghim ghi chú'}
                    onClick={() =>
                      void onUpdatePage(activeNote.id, {
                        pinned: !activeNote.pinned,
                        updatedAt: Date.now(),
                      })
                    }
                    className={`rounded-lg border p-1.5 transition-colors ${
                      activeNote.pinned
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>

                  {onDeletePage && (
                    <button
                      type="button"
                      aria-label={`Xóa ghi chú ${activeNote.title}`}
                      onClick={() => onDeletePage(activeNote)}
                      className="rounded-lg border border-[var(--border-hairline)] p-1.5 text-[var(--text-secondary)] hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Title + Metadata Strip */}
              <div className="border-b border-[var(--border-hairline)] px-4 py-3">
                <input
                  type="text"
                  data-testid="note-title-input"
                  value={activeNote.title}
                  onChange={(e) =>
                    void onUpdatePage(activeNote.id, {
                      title: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  placeholder="Tiêu đề ghi chú..."
                  aria-label="Tiêu đề ghi chú"
                  className="w-full bg-transparent text-lg font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={activeNote.projectId ?? ''}
                    onChange={(e) =>
                      void onUpdatePage(activeNote.id, {
                        projectId: e.target.value || null,
                        updatedAt: Date.now(),
                      })
                    }
                    aria-label="Gắn ghi chú vào dự án"
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
                  >
                    <option value="">Thư mục: Ghi chú rời</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        Dự án: {p.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex flex-wrap items-center gap-1">
                    {(activeNote.tags ?? []).map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        <Tag className="h-2.5 w-2.5 text-amber-400" />
                        <span>{t}</span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveTag(t)}
                          aria-label={`Gỡ nhãn ${t}`}
                          className="ml-0.5 text-[var(--text-muted)] hover:text-rose-400"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAddTag();
                      }}
                      className="inline-flex items-center"
                    >
                      <input
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        placeholder="+ Thêm tag"
                        aria-label="Thêm tag mới"
                        className="w-24 rounded-md border border-dashed border-[var(--border-hairline)] bg-transparent px-1.5 py-0.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                    </form>
                  </div>
                </div>
              </div>

              {/* Editor / Preview Area */}
              <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                {(viewMode === 'edit' || viewMode === 'split') && (
                  <div className={viewMode === 'edit' ? 'lg:col-span-2 flex min-h-0 flex-col' : 'flex min-h-0 flex-col'}>
                    <textarea
                      data-testid="note-content-textarea"
                      value={activeNote.content}
                      onChange={(e) =>
                        void onUpdatePage(activeNote.id, {
                          content: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      placeholder="Viết Markdown, checklist - [ ], bảng hoặc ghi chú tri thức..."
                      aria-label="Nội dung ghi chú Markdown"
                      className="min-h-[260px] flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                )}

                {(viewMode === 'preview' || viewMode === 'split') && (
                  <div
                    className={`${
                      viewMode === 'preview' ? 'lg:col-span-2' : ''
                    } min-h-0 overflow-y-auto bg-[var(--bg-elevated)]/20 p-4`}
                  >
                    <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <Sparkles className="h-3 w-3 text-amber-400" />
                      <span>Xem trước tri thức (Markdown)</span>
                    </div>
                    <MarkdownRenderer content={activeNote.content || '_Chưa có nội dung._'} />
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
