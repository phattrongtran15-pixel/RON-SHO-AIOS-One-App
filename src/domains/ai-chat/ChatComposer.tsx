import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Layers,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Square,
  UserCog,
  X,
} from 'lucide-react';
import { GEMINI_MODELS } from '../../core/aiGateway';
import { createId } from '../../core/db';
import { filterSlashCommands } from '../../core/logic';
import { extractTextFromFile, readFileAsDataUrl } from '../../core/pdfExtract';
import type {
  AiRole,
  AppSettings,
  Attachment,
  ContextBlock,
  SlashCommand,
} from '../../core/types';

interface ChatComposerProps {
  draft: string;
  onDraftChange: (val: string) => void;
  attachments: Attachment[];
  onAttachmentsChange: (items: Attachment[]) => void;
  webSearchEnabled: boolean;
  onToggleWebSearch: (val: boolean) => void;
  activeSourcesCount: number;
  strictSourcesOnly: boolean;
  onOpenNotebook: () => void;
  onClearSources: () => void;
  roles: AiRole[];
  activeRoleId: string | null;
  onSelectRole: (roleId: string | null) => void;
  contexts: ContextBlock[];
  activeContextIds: string[];
  onToggleContext: (ctxId: string) => void;
  commands: SlashCommand[];
  model: string;
  onSelectModel: (model: string) => void;
  settings: AppSettings;
  isStreaming: boolean;
  onSend: () => void;
  onStop: () => void;
  onOpenLive: () => void;
  onNotify: (msg: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  draft,
  onDraftChange,
  attachments,
  onAttachmentsChange,
  webSearchEnabled,
  onToggleWebSearch,
  activeSourcesCount,
  strictSourcesOnly,
  onOpenNotebook,
  onClearSources,
  roles,
  activeRoleId,
  onSelectRole,
  contexts,
  activeContextIds,
  onToggleContext,
  commands,
  model,
  onSelectModel,
  settings,
  isStreaming,
  onSend,
  onStop,
  onOpenLive,
  onNotify,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);

  const [plusOpen, setPlusOpen] = useState(false);
  const [plusSubView, setPlusSubView] = useState<'root' | 'roles' | 'contexts'>('root');
  const [modelOpen, setModelOpen] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const slashMatches = useMemo(() => filterSlashCommands(draft, commands), [draft, commands]);
  const showSlashMenu = slashMatches.length > 0;

  useEffect(() => {
    setSlashIndex(0);
  }, [draft]);

  // Auto-grow textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!plusOpen && !modelOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (plusOpen && plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusOpen(false);
        setPlusSubView('root');
      }
      if (modelOpen && modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusOpen(false);
        setPlusSubView('root');
        setModelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [plusOpen, modelOpen]);

  const activeRole = useMemo(() => {
    return roles.find((r) => r.id === activeRoleId) ?? null;
  }, [roles, activeRoleId]);

  const isNonDefaultRole = Boolean(activeRole && !activeRole.isDefault);

  const activeContexts = useMemo(
    () => contexts.filter((c) => activeContextIds.includes(c.id)),
    [contexts, activeContextIds],
  );

  // Progressive disclosure: hide chip row completely when nothing extra is active
  const hasOptionalChips =
    attachments.length > 0 ||
    webSearchEnabled ||
    activeSourcesCount > 0 ||
    isNonDefaultRole ||
    activeContexts.length > 0;

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const added: Attachment[] = [];
    for (const file of files) {
      try {
        if (file.type.startsWith('image/')) {
          const dataUrl = await readFileAsDataUrl(file);
          added.push({
            id: createId('att'),
            name: file.name || 'anh-dan.png',
            mimeType: file.type,
            size: file.size,
            dataUrl,
          });
        } else {
          const textContent = await extractTextFromFile(file);
          added.push({
            id: createId('att'),
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            textContent,
          });
        }
      } catch (err: unknown) {
        onNotify(err instanceof Error ? err.message : `Không thể đính kèm tệp ${file.name}`);
      }
    }

    if (added.length > 0) {
      onAttachmentsChange([...attachments, ...added]);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      await processFiles(imageFiles);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const applySlashCommand = (cmd: SlashCommand) => {
    onDraftChange(cmd.template);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % slashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlashCommand(slashMatches[slashIndex]);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (draft.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const toggleVoiceDictation = () => {
    if (isRecording) {
      speechRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechCtor) {
      onNotify('Trình duyệt hiện tại không hỗ trợ nhận diện giọng nói Web Speech API.');
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = 'vi-VN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      let spoken = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          spoken += ev.results[i][0].transcript;
        }
      }
      if (spoken.trim()) {
        onDraftChange(draft ? `${draft.trimEnd()} ${spoken.trim()}` : spoken.trim());
      }
    };
    rec.onerror = () => {
      setIsRecording(false);
      onNotify('Không thể ghi âm giọng nói. Hãy kiểm tra quyền micro.');
    };
    rec.onend = () => {
      setIsRecording(false);
    };

    speechRef.current = rec;
    setIsRecording(true);
    rec.start();
  };

  const currentModelLabel = useMemo(() => {
    if (settings.activeProvider === 'bridge') return 'Bridge PC';
    if (settings.activeProvider === 'ollama') return settings.ollamaModel || 'Ollama';
    const found = GEMINI_MODELS.find((m) => m.id === model);
    return found ? found.label : model;
  }, [settings.activeProvider, settings.ollamaModel, model]);

  const canSend = !isStreaming && (draft.trim().length > 0 || attachments.length > 0);

  return (
    <div
      className="relative mx-auto w-full max-w-3xl"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.txt,.md,.csv,.json,.pdf,.ts,.tsx,.js,.py,.html,.css"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) processFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Slash Command Floating Menu */}
      {showSlashMenu && (
        <div
          className="absolute bottom-full left-0 z-30 mb-2 w-full max-w-md overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
          style={{ boxShadow: 'var(--shadow-popover)' }}
          role="listbox"
          aria-label="Danh sách lệnh tắt"
        >
          {slashMatches.map((cmd, idx) => (
            <button
              key={cmd.id}
              type="button"
              role="option"
              aria-selected={idx === slashIndex}
              onMouseEnter={() => setSlashIndex(idx)}
              onClick={() => applySlashCommand(cmd)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                idx === slashIndex ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {cmd.trigger}
                  </span>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {cmd.label}
                  </span>
                </div>
                {cmd.description && (
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {cmd.description}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Single-Card Floating Composer */}
      <div
        className={`rounded-2xl border bg-[var(--bg-elevated)] transition-colors duration-150 ${
          isDragging
            ? 'border-[var(--text-primary)]'
            : 'border-[var(--border-hairline)] focus-within:border-[var(--border-strong)]'
        }`}
      >
        {/* Optional Active Chips Row (Progressive Disclosure: completely hidden when empty) */}
        {hasOptionalChips && (
          <div className="flex flex-wrap items-center gap-1.5 px-3.5 pt-3">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                {att.dataUrl ? (
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    className="h-5 w-5 rounded object-cover"
                  />
                ) : (
                  <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
                )}
                <span className="max-w-[140px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    onAttachmentsChange(attachments.filter((item) => item.id !== att.id))
                  }
                  aria-label={`Gỡ tệp ${att.name}`}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            ))}

            {webSearchEnabled && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]">
                <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <span>Web</span>
                <button
                  type="button"
                  onClick={() => onToggleWebSearch(false)}
                  aria-label="Tắt Tìm kiếm Web"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {activeSourcesCount > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]">
                <button
                  type="button"
                  onClick={onOpenNotebook}
                  className="inline-flex items-center gap-1.5"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>
                    Nguồn ({activeSourcesCount}){strictSourcesOnly ? ' · Nghiêm ngặt' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClearSources}
                  aria-label="Tắt toàn bộ nguồn tài liệu"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {isNonDefaultRole && activeRole && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]">
                <UserCog className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <span>{activeRole.name}</span>
                <button
                  type="button"
                  onClick={() => onSelectRole(null)}
                  aria-label="Quay về vai trò mặc định"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {activeContexts.map((ctx) => (
              <div
                key={ctx.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <Layers className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <span className="max-w-[140px] truncate">{ctx.title}</span>
                <button
                  type="button"
                  onClick={() => onToggleContext(ctx.id)}
                  aria-label={`Gỡ tri thức nền ${ctx.title}`}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Auto-growing Textarea */}
        <div className="px-4 pt-3.5 pb-1.5">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Hỏi bất cứ điều gì, gõ / để mở lệnh tắt…"
            aria-label="Nhập tin nhắn cho AI"
            className="max-h-[200px] min-h-[26px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none"
          />
        </div>

        {/* Strictly Minimal Bottom Toolbar */}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          {/* Left: ONE "+" menu button + quiet Model picker */}
          <div className="flex items-center gap-1">
            {/* + Menu Popover */}
            <div ref={plusMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setPlusOpen((v) => !v);
                  setPlusSubView('root');
                }}
                aria-expanded={plusOpen}
                aria-label="Mở menu tùy chọn đầu vào"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>

              {plusOpen && (
                <div
                  className="absolute bottom-full left-0 z-30 mb-2 w-64 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  {plusSubView === 'root' && (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPlusOpen(false);
                          fileInputRef.current?.click();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <Paperclip className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                        <span>Đính kèm ảnh / tệp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPlusOpen(false);
                          onOpenNotebook();
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <BookOpen className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Nguồn tài liệu (Notebook)</span>
                        </span>
                        {activeSourcesCount > 0 && (
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {activeSourcesCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleWebSearch(!webSearchEnabled);
                          setPlusOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Globe className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Tìm kiếm Web</span>
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {webSearchEnabled ? 'Bật' : 'Tắt'}
                        </span>
                      </button>

                      <div className="my-1 border-t border-[var(--border-hairline)]" />

                      <button
                        type="button"
                        onClick={() => setPlusSubView('roles')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <UserCog className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Chọn Vai trò AI</span>
                        </span>
                        <span className="max-w-[90px] truncate text-[11px] text-[var(--text-muted)]">
                          {activeRole?.name || 'Mặc định'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPlusSubView('contexts')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Layers className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Tri thức nền cố định</span>
                        </span>
                        {activeContextIds.length > 0 && (
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {activeContextIds.length}
                          </span>
                        )}
                      </button>
                    </div>
                  )}

                  {plusSubView === 'roles' && (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setPlusSubView('root')}
                        className="mb-1 flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <span>← Chọn Vai trò AI</span>
                      </button>
                      {roles.map((r) => {
                        const selected =
                          activeRoleId === r.id || (!activeRoleId && Boolean(r.isDefault));
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              onSelectRole(r.isDefault ? null : r.id);
                              setPlusOpen(false);
                              setPlusSubView('root');
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium">{r.name}</div>
                              <div className="truncate text-[11px] text-[var(--text-muted)]">
                                {r.description}
                              </div>
                            </div>
                            {selected && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {plusSubView === 'contexts' && (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setPlusSubView('root')}
                        className="mb-1 flex w-full items-center justify-between px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <span>← Tri thức nền cố định</span>
                      </button>
                      {contexts.length === 0 ? (
                        <div className="px-2.5 py-3 text-xs text-[var(--text-muted)]">
                          Chưa có tri thức nền nào. Thêm trong mục Tùy chỉnh.
                        </div>
                      ) : (
                        contexts.map((c) => {
                          const enabled = activeContextIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => onToggleContext(c.id)}
                              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <span className="truncate">{c.title}</span>
                              {enabled && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quiet Model Picker */}
            <div ref={modelMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setModelOpen((v) => !v)}
                aria-expanded={modelOpen}
                aria-label="Chọn mô hình AI"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <span>{currentModelLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" strokeWidth={1.75} />
              </button>

              {modelOpen && (
                <div
                  className="absolute bottom-full left-0 z-30 mb-2 w-56 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  {settings.activeProvider === 'gemini' ? (
                    GEMINI_MODELS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onSelectModel(m.id);
                          setModelOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <div>
                          <div className="font-medium">{m.label}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{m.note}</div>
                        </div>
                        {model === m.id && <Check className="h-3.5 w-3.5" strokeWidth={1.75} />}
                      </button>
                    ))
                  ) : (
                    <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                      Đang dùng nguồn {settings.activeProvider === 'bridge' ? 'RON-SHO Bridge PC' : `Ollama (${settings.ollamaModel})`}. Đổi nhà cung cấp trong Cài đặt.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Voice Mic + Live waveform + Circular Send / Stop */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleVoiceDictation}
              aria-label={isRecording ? 'Dừng nhập giọng nói' : 'Nhập bằng giọng nói tiếng Việt'}
              title="Nhập giọng nói (vi-VN)"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                isRecording
                  ? 'bg-red-500/15 text-red-400'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isRecording ? (
                <MicOff className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Mic className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenLive}
              aria-label="Mở chế độ Live Voice và Vision"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <AudioLines className="h-4 w-4" strokeWidth={1.75} />
              <span>Live</span>
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Dừng phản hồi"
                className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90"
              >
                <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Gửi tin nhắn"
                className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
