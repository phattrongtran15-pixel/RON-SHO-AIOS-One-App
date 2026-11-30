import React, { useRef, useState } from 'react';
import {
  FileText,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createId, db } from '../../core/db';
import { extractTextFromFile } from '../../core/pdfExtract';
import type { Project, SourceDoc } from '../../core/types';

interface NotebookDrawerProps {
  open: boolean;
  onClose: () => void;
  activeProject: Project | null;
  sources: SourceDoc[];
  strictSourcesOnly: boolean;
  onToggleStrict: (val: boolean) => void;
}

export const NotebookDrawer: React.FC<NotebookDrawerProps> = ({
  open,
  onClose,
  activeProject,
  sources,
  strictSourcesOnly,
  onToggleStrict,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const projectId = activeProject?.id ?? null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg('');

    try {
      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? 'txt';
        if (!['txt', 'md', 'csv', 'json', 'pdf'].includes(ext)) {
          setErrorMsg(`Định dạng .${ext} chưa được hỗ trợ. Dùng .txt, .md, .csv, .json hoặc .pdf.`);
          continue;
        }
        const extracted = await extractTextFromFile(file);
        await db.sources.put({
          id: createId('src'),
          projectId,
          name: file.name,
          fileType: ext,
          content: extracted,
          enabled: true,
          charCount: extracted.length,
          createdAt: Date.now(),
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể đọc tệp nguồn.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = noteTitle.trim();
    const body = noteBody.trim();
    if (!title || !body) {
      setErrorMsg('Vui lòng nhập đầy đủ tiêu đề và nội dung ghi chú.');
      return;
    }
    setErrorMsg('');
    await db.sources.put({
      id: createId('src'),
      projectId,
      name: title,
      fileType: 'note',
      content: body,
      enabled: true,
      charCount: body.length,
      createdAt: Date.now(),
    });
    setNoteTitle('');
    setNoteBody('');
    setShowNoteForm(false);
  };

  const toggleSource = async (doc: SourceDoc) => {
    await db.sources.update(doc.id, { enabled: !doc.enabled });
  };

  const deleteSource = async (id: string) => {
    await db.sources.delete(id);
  };

  const enabledCount = sources.filter((s) => s.enabled).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Nguồn tài liệu Notebook"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Nguồn tài liệu (Notebook)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Phạm vi: {activeProject ? activeProject.name : 'Không gian chung'} · Đang bật {enabledCount}/{sources.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng nguồn tài liệu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Strict grounding toggle */}
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Chỉ trả lời theo nguồn đã chọn
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Khi thiếu dữ kiện, AI trả lời rõ “Không có thông tin trong tài liệu nguồn”.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={strictSourcesOnly}
              aria-label="Chỉ trả lời theo nguồn đã chọn"
              onClick={() => onToggleStrict(!strictSourcesOnly)}
              className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
                strictSourcesOnly
                  ? 'border-transparent bg-[var(--btn-primary-bg)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
              }`}
            >
              <span
                className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                  strictSourcesOnly
                    ? 'translate-x-4 bg-[var(--btn-primary-fg)]'
                    : 'translate-x-0.5 bg-[var(--text-muted)]'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-5 py-3">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.pdf"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{uploading ? 'Đang trích xuất…' : 'Tải tệp (.txt, .md, .pdf…)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNoteForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Dán ghi chú</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {errorMsg}
            </div>
          )}

          {showNoteForm && (
            <form
              onSubmit={handleAddNote}
              className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
            >
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Tiêu đề ghi chú nguồn…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <textarea
                rows={4}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Dán nội dung tài liệu, số liệu hoặc biên bản…"
                className="w-full resize-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNoteForm(false)}
                  className="rounded-md px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)]"
                >
                  Lưu nguồn
                </button>
              </div>
            </form>
          )}

          {sources.length === 0 ? (
            <div className="py-12 text-center">
              <FileText
                className="mx-auto h-7 w-7 text-[var(--text-muted)] opacity-60"
                strokeWidth={1.75}
              />
              <p className="mt-3 text-sm font-medium text-[var(--text-secondary)]">
                Chưa có tài liệu nguồn nào
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Tải lên .txt, .md, .csv, .json, .pdf hoặc dán ghi chú để AI đối chiếu chính xác.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {sources.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={doc.enabled}
                      onChange={() => toggleSource(doc)}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--text-primary)]"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {doc.name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {doc.fileType.toUpperCase()} · {doc.charCount.toLocaleString('vi-VN')} ký tự
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => deleteSource(doc.id)}
                    aria-label={`Xóa nguồn ${doc.name}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
