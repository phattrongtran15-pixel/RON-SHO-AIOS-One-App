import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  CheckSquare,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  Heading1,
  Heading2,
  History,
  Image as ImageIcon,
  PanelRightOpen,
  RotateCcw,
  Save,
  Star,
  Table,
  X,
} from 'lucide-react';
import {
  createRevisionSnapshot,
  formatViDateTime,
  toggleChecklistItemInMarkdown,
} from '../../core/logic';
import { readFileAsDataUrl } from '../../core/pdfExtract';
import type { Project, WorkspacePage } from '../../core/types';

interface DocumentCanvasProps {
  page: WorkspacePage | null;
  project: Project | null;
  copilotOpen: boolean;
  onOpenCopilot: () => void;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onCreatePage: () => void;
  onNotify: (msg: string) => void;
}

export const DocumentCanvas: React.FC<DocumentCanvasProps> = ({
  page,
  project,
  copilotOpen,
  onOpenCopilot,
  onUpdatePage,
  onCreatePage,
  onNotify,
}) => {
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const lastPageIdRef = useRef<string | null>(null);

  // If user opens a brand new empty page, jump straight into edit mode;
  // for populated pages, show crisp interactive view mode (with 1-click edit).
  useEffect(() => {
    if (!page) return;
    if (lastPageIdRef.current !== page.id) {
      lastPageIdRef.current = page.id;
      setHistoryOpen(false);
      setMode(page.content.trim().length === 0 ? 'edit' : 'view');
    }
  }, [page?.id]);

  // Auto-grow editor textarea
  useEffect(() => {
    if (mode !== 'edit') return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 360)}px`;
  }, [page?.content, mode]);

  const sortedVersions = useMemo(() => {
    if (!page) return [];
    return [...page.versions].sort((a, b) => b.version - a.version);
  }, [page?.versions]);

  if (!page) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-semibold tracking-tight text-[var(--text-primary)]">
          RS
        </div>
        <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
          Chưa có trang tài liệu nào được chọn
        </h2>
        <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
          Tạo trang mới để bắt đầu soạn thảo ghi chú, bảng biểu, danh sách công việc và làm việc cùng AI Co-Pilot.
        </p>
        <button
          type="button"
          onClick={onCreatePage}
          className="mt-5 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
        >
          + Tạo trang mới
        </button>
      </div>
    );
  }

  const insertSnippet = async (snippet: string) => {
    const el = textareaRef.current;
    if (mode === 'edit' && el) {
      const start = el.selectionStart ?? page.content.length;
      const end = el.selectionEnd ?? page.content.length;
      const next =
        page.content.slice(0, start) + snippet + page.content.slice(end);
      await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + snippet.length, start + snippet.length);
      });
    } else {
      const sep = page.content.trim() ? '\n\n' : '';
      await onUpdatePage(page.id, {
        content: `${page.content.trimEnd()}${sep}${snippet}`,
        updatedAt: Date.now(),
      });
      setMode('edit');
    }
  };

  const embedImageFile = async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const label = file.name || 'anh-dan';
      const snippet = `\n\n![${label}](${dataUrl})\n\n`;
      await insertSnippet(snippet);
      onNotify(`Đã chèn ảnh “${label}” vào tài liệu.`);
    } catch {
      onNotify('Không thể dán ảnh vào tài liệu.');
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await embedImageFile(file);
          return;
        }
      }
    }
  };

  const handleSaveRevision = async () => {
    const versions = createRevisionSnapshot(page, 'Lưu thủ công');
    await onUpdatePage(page.id, { versions, updatedAt: Date.now() });
    onNotify(`Đã lưu mốc lịch sử v${versions[versions.length - 1].version}.`);
  };

  const handleRestoreVersion = async (versionNumber: number) => {
    const target = page.versions.find((v) => v.version === versionNumber);
    if (!target) return;
    const versions = createRevisionSnapshot(page, `Trước khi khôi phục v${versionNumber}`);
    await onUpdatePage(page.id, {
      title: target.title,
      content: target.content,
      versions,
      updatedAt: Date.now(),
    });
    setHistoryOpen(false);
    onNotify(`Đã khôi phục tài liệu về phiên bản v${versionNumber}.`);
  };

  const handleExportMd = () => {
    const fullMd = `# ${page.title || 'Trang chưa đặt tên'}\n\n${page.content}`;
    const blob = new Blob([fullMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug =
      (page.title || 'tai-lieu')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'tai-lieu';
    a.href = url;
    a.download = `${slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Đã xuất tệp ${slug}.md.`);
  };

  // Track checkbox index sequentially during markdown render so clicks toggle the exact line
  let checkboxCounter = 0;

  return (
    <div
      className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
      onPaste={handlePaste}
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) embedImageFile(f);
          e.target.value = '';
        }}
      />

      {/* Quiet Document Top Bar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--text-muted)]">
          {project && (
            <>
              <span className="max-w-[140px] truncate">{project.name}</span>
              <span aria-hidden="true">/</span>
            </>
          )}
          <span className="truncate font-medium text-[var(--text-primary)]">
            {page.title || 'Trang chưa đặt tên'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Mode toggle */}
          <div className="mr-1 flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
            <button
              type="button"
              onClick={() => setMode('view')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'view'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Xem</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'edit'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Soạn thảo</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onUpdatePage(page.id, { pinned: !page.pinned })}
            aria-label={page.pinned ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
            title={page.pinned ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-hover)] ${
              page.pinned ? 'text-amber-400' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Star
              className={`h-4 w-4 ${page.pinned ? 'fill-current' : ''}`}
              strokeWidth={1.75}
            />
          </button>

          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              historyOpen
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <History className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Lịch sử</span>
          </button>

          <button
            type="button"
            onClick={handleExportMd}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Xuất .md</span>
          </button>

          {!copilotOpen && (
            <button
              type="button"
              onClick={onOpenCopilot}
              aria-label="Mở AI Co-Pilot"
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>AI Co-Pilot</span>
            </button>
          )}
        </div>
      </div>

      {/* Block Insert Bar (only shown in Edit mode) */}
      {mode === 'edit' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 px-4 py-1.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => insertSnippet('\n# Tiêu đề chính\n')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Heading1 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>H1</span>
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('\n## Mục con\n')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Heading2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>H2</span>
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('\n- [ ] Việc cần làm\n')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Checklist</span>
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet(
                  '\n| Hạng mục | Người phụ trách | Trạng thái |\n| :--- | :--- | :--- |\n| Mục 1 | Ron | Đang làm |\n',
                )
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Table className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Bảng</span>
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('\n```ts\n// Mã nguồn\n```\n')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Khối mã</span>
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Chèn ảnh</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleSaveRevision}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Lưu phiên bản</span>
          </button>
        </div>
      )}

      {/* Document Scroll Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 lg:px-14">
        <div className="mx-auto max-w-3xl">
          {/* Inline Editable Title */}
          <input
            type="text"
            value={page.title}
            onChange={(e) =>
              onUpdatePage(page.id, {
                title: e.target.value,
                updatedAt: Date.now(),
              })
            }
            placeholder="Tiêu đề trang…"
            aria-label="Tiêu đề tài liệu"
            className="w-full bg-transparent text-2xl font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-3xl"
          />

          {/* Quiet Unboxed Metadata Line */}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span>Cập nhật {formatViDateTime(page.updatedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{page.versions.length} bản lưu</span>
            <span aria-hidden="true">·</span>
            <span>Ctrl+V để dán ảnh trực tiếp</span>
          </div>

          <div className="my-5 border-t border-[var(--border-hairline)]" />

          {/* Document Body */}
          {mode === 'edit' ? (
            <textarea
              ref={textareaRef}
              value={page.content}
              onChange={(e) =>
                onUpdatePage(page.id, {
                  content: e.target.value,
                  updatedAt: Date.now(),
                })
              }
              placeholder="Bắt đầu viết bằng Markdown, dán ảnh bằng Ctrl+V, hoặc hỏi AI Co-Pilot bên phải rồi nhấn “+ Thêm vào tài liệu”…"
              aria-label="Nội dung tài liệu Markdown"
              className="min-h-[380px] w-full resize-none bg-transparent font-mono text-[14px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          ) : (
            <div
              className="ron-markdown min-h-[320px]"
              onDoubleClick={() => setMode('edit')}
              title="Nhấp đúp để chỉnh sửa nhanh"
            >
              {page.content.trim().length === 0 ? (
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  Trang trống — nhấn vào đây để bắt đầu viết hoặc dùng AI Co-Pilot…
                </button>
              ) : (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    input({ type, checked }) {
                      if (type !== 'checkbox') return null;
                      const currentIdx = checkboxCounter++;
                      return (
                        <input
                          type="checkbox"
                          checked={Boolean(checked)}
                          onChange={() => {
                            const nextMd = toggleChecklistItemInMarkdown(
                              page.content,
                              currentIdx,
                            );
                            onUpdatePage(page.id, {
                              content: nextMd,
                              updatedAt: Date.now(),
                            });
                          }}
                          className="mr-2 h-4 w-4 cursor-pointer rounded align-middle accent-[var(--text-primary)]"
                        />
                      );
                    },
                    li({ className, children, ...props }) {
                      const isTask = className?.includes('task-list-item');
                      return (
                        <li
                          className={isTask ? 'list-none -ml-5 flex items-start gap-0.5' : undefined}
                          {...props}
                        >
                          {children}
                        </li>
                      );
                    },
                    img({ src, alt }) {
                      if (!src) return null;
                      return (
                        <img
                          src={src}
                          alt={alt || 'Ảnh tài liệu'}
                          referrerPolicy="no-referrer"
                          className="my-4 max-h-[420px] rounded-xl border border-[var(--border-hairline)] object-contain"
                        />
                      );
                    },
                    table({ children }) {
                      return (
                        <div className="my-4 overflow-x-auto rounded-xl border border-[var(--border-hairline)]">
                          <table className="!my-0">{children}</table>
                        </div>
                      );
                    },
                    code({ className, children, ...props }) {
                      const match = /language-([a-zA-Z0-9_-]+)/.exec(className || '');
                      const text = String(children).replace(/\n$/, '');
                      const isBlock = Boolean(match) || text.includes('\n');
                      if (isBlock) {
                        const key = `${match?.[1] || 'txt'}_${text.slice(0, 24)}`;
                        const copied = copiedCodeIdx === key;
                        return (
                          <div className="my-3 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)]">
                            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-1.5 text-xs text-[var(--text-muted)]">
                              <span className="font-mono">{match?.[1] || 'text'}</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(text);
                                    setCopiedCodeIdx(key);
                                    setTimeout(() => setCopiedCodeIdx(null), 1600);
                                  } catch {
                                    // ignore
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              >
                                {copied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    <span>Đã chép</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    <span>Chép</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="overflow-x-auto p-3.5 text-[13px]">
                              <code className="font-mono">{text}</code>
                            </pre>
                          </div>
                        );
                      }
                      return (
                        <code
                          className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[13px]"
                          {...props}
                        >
                          {children}
                        </code>
                      );
                    },
                    pre({ children }) {
                      return <>{children}</>;
                    },
                  }}
                >
                  {page.content}
                </ReactMarkdown>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Revision History Slide-Over Popover */}
      {historyOpen && (
        <div
          className="absolute right-0 top-11 bottom-0 z-20 flex w-80 max-w-full flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
          style={{ boxShadow: 'var(--shadow-popover)' }}
          role="region"
          aria-label="Lịch sử phiên bản tài liệu"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Lịch sử phiên bản ({sortedVersions.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleSaveRevision}
                className="rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                + Lưu mốc
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Đóng lịch sử phiên bản"
                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {sortedVersions.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                Chưa có bản lưu nào. Lịch sử sẽ tự động ghi lại mỗi khi bạn lưu mốc hoặc áp dụng nội dung từ AI Co-Pilot.
              </p>
            ) : (
              sortedVersions.map((ver) => (
                <div
                  key={ver.version}
                  className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      v{ver.version}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatViDateTime(ver.createdAt)}
                    </span>
                  </div>
                  {ver.note && (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {ver.note}
                    </div>
                  )}
                  <div className="line-clamp-2 text-[11px] text-[var(--text-muted)]">
                    {ver.content.slice(0, 110) || '(Trang trống)'}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreVersion(ver.version)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                    <span>Khôi phục bản này</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
