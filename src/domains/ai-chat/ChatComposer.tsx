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
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  UserCog,
  X,
} from 'lucide-react';
import { GEMINI_MODELS, transcribeAudioFile } from '../../core/aiGateway';
import { createId } from '../../core/db';
import { filterSlashCommands } from '../../core/logic';
import { extractTextFromFile, readFileAsDataUrl } from '../../core/pdfExtract';
import type {
  AiExperienceMode,
  AiRole,
  AppSettings,
  Attachment,
  ContextBlock,
  SlashCommand,
} from '../../core/types';
import {
  AI_EXPERIENCE_MODES,
  analyzeDemandWorkflow,
  getExperienceModeSpec,
  SKILL_CATALOG,
  type RuntimeProbeSnapshot,
} from '../../core/workspaceV3';

interface ChatComposerProps {
  sessionId?: string | null;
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
  onSend: (text?: string) => void;
  onStop: () => void;
  onOpenLive: () => void;
  experienceMode?: AiExperienceMode;
  onSelectExperienceMode?: (mode: AiExperienceMode) => void;
  activeSkillId?: string | null;
  onSelectActiveSkill?: (skillId: string | null) => void;
  onOpenSkillLibrary?: () => void;
  hasActivePage?: boolean;
  activePageTitle?: string | null;
  includeActivePage?: boolean;
  onToggleIncludeActivePage?: (include: boolean) => void;
  hasActiveArtifact?: boolean;
  planModeEnabled?: boolean;
  onTogglePlanMode?: () => void;
  multiLayerGp07?: boolean;
  onToggleMultiLayerGp07?: () => void;
  runtimeSnapshot?: RuntimeProbeSnapshot;
  onNotify: (msg: string) => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  sessionId = null,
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
  experienceMode = 'auto',
  onSelectExperienceMode,
  activeSkillId = null,
  onSelectActiveSkill,
  onOpenSkillLibrary,
  hasActivePage = false,
  activePageTitle = null,
  includeActivePage = true,
  onToggleIncludeActivePage,
  hasActiveArtifact = false,
  planModeEnabled = false,
  onTogglePlanMode,
  multiLayerGp07 = false,
  onToggleMultiLayerGp07,
  runtimeSnapshot,
  onNotify,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Synchronous local draft prevents async IndexedDB/useLiveQuery feedback loops that jump cursor & break Vietnamese IME
  const [localDraft, setLocalDraft] = useState(draft);
  const localDraftRef = useRef(localDraft);
  localDraftRef.current = localDraft;
  const isComposingRef = useRef(false);
  const dirtyRef = useRef(false);
  const lastPersistedRef = useRef(draft);
  const lastSessionIdRef = useRef<string | null>(sessionId);
  const persistTimerRef = useRef<number | null>(null);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;

  const schedulePersistDraft = (nextVal: string, immediate = false) => {
    if (persistTimerRef.current) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    if (immediate) {
      lastPersistedRef.current = nextVal;
      dirtyRef.current = false;
      onDraftChangeRef.current(nextVal);
      return;
    }
    persistTimerRef.current = window.setTimeout(() => {
      persistTimerRef.current = null;
      if (isComposingRef.current) return;
      const latest = localDraftRef.current;
      lastPersistedRef.current = latest;
      dirtyRef.current = false;
      onDraftChangeRef.current(latest);
    }, 280);
  };

  // Reset localDraft cleanly when switching sessions
  useEffect(() => {
    if (lastSessionIdRef.current !== sessionId) {
      if (persistTimerRef.current) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      lastSessionIdRef.current = sessionId;
      dirtyRef.current = false;
      isComposingRef.current = false;
      lastPersistedRef.current = draft;
      setLocalDraft(draft);
    }
  }, [sessionId, draft]);

  // Accept external draft updates (e.g. cleared after send or pre-filled prompt) without overwriting active keystrokes
  useEffect(() => {
    if (lastSessionIdRef.current !== sessionId) return;
    if (dirtyRef.current || isComposingRef.current) return;
    if (draft !== lastPersistedRef.current && draft !== localDraftRef.current) {
      lastPersistedRef.current = draft;
      setLocalDraft(draft);
    }
  }, [draft, sessionId]);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, []);

  const [plusOpen, setPlusOpen] = useState(false);
  const [plusSubView, setPlusSubView] = useState<'root' | 'roles' | 'contexts'>('root');
  const [modeOpen, setModeOpen] = useState(false);
  const [operatorModesOpen, setOperatorModesOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [slashDismissed, setSlashDismissed] = useState(false);
  const [dismissedSkillSuggestionId, setDismissedSkillSuggestionId] = useState<string | null>(null);

  const slashMatches = useMemo(() => filterSlashCommands(localDraft, commands), [localDraft, commands]);
  const showSlashMenu = !slashDismissed && slashMatches.length > 0;

  const activeSkill = useMemo(
    () => (activeSkillId ? SKILL_CATALOG.find((s) => s.id === activeSkillId) ?? null : null),
    [activeSkillId],
  );

  const workflowAnalysis = useMemo(() => {
    if (!localDraft.trim()) return null;
    const runtime: RuntimeProbeSnapshot = runtimeSnapshot ?? {
      settings,
      serverGeminiConfigured: true,
      bridgeConnected: null,
      isOnline: true,
      enabledSourcesCount: activeSourcesCount,
      webSearchEnabled,
      authSignedIn: false,
    };
    const analyzed = analyzeDemandWorkflow({
      demandText: localDraft,
      hasActivePage,
      enabledSourcesCount: activeSourcesCount,
      webSearchEnabled,
      hasActiveArtifact,
      runtime,
    });
    if (!analyzed) return null;
    const dismissKey = analyzed.primarySkill?.id ?? analyzed.recommendedMode;
    if (dismissKey === dismissedSkillSuggestionId) return null;
    if (activeSkillId && analyzed.primarySkill?.id === activeSkillId) return null;
    if (!analyzed.primarySkill && analyzed.recommendedMode === 'ask') return null;
    return analyzed;
  }, [
    localDraft,
    activeSkillId,
    dismissedSkillSuggestionId,
    hasActivePage,
    hasActiveArtifact,
    activeSourcesCount,
    webSearchEnabled,
    runtimeSnapshot,
    settings,
  ]);

  const currentModeSpec = useMemo(
    () => getExperienceModeSpec(experienceMode),
    [experienceMode],
  );
  const autoModeSpec = useMemo(
    () => AI_EXPERIENCE_MODES.find((m) => m.id === 'auto') ?? AI_EXPERIENCE_MODES[0],
    [],
  );
  const operatorModeSpecs = useMemo(
    () => AI_EXPERIENCE_MODES.filter((m) => m.id !== 'auto'),
    [],
  );

  useEffect(() => {
    setSlashIndex(0);
    setSlashDismissed(false);
  }, [localDraft]);

  // Auto-grow textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [localDraft]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!plusOpen && !modelOpen && !modeOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (plusOpen && plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusOpen(false);
        setPlusSubView('root');
      }
      if (modeOpen && modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setModeOpen(false);
      }
      if (modelOpen && modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusOpen(false);
        setPlusSubView('root');
        setModeOpen(false);
        setModelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [plusOpen, modelOpen, modeOpen]);

  const activeRole = useMemo(() => {
    return roles.find((r) => r.id === activeRoleId) ?? null;
  }, [roles, activeRoleId]);

  const isNonDefaultRole = Boolean(activeRole && !activeRole.isDefault);

  const activeContexts = useMemo(
    () => contexts.filter((c) => activeContextIds.includes(c.id)),
    [contexts, activeContextIds],
  );

  const activeToolsCount =
    (webSearchEnabled ? 1 : 0) +
    (activeSourcesCount > 0 ? 1 : 0) +
    (isNonDefaultRole ? 1 : 0) +
    activeContexts.length +
    (activeSkill ? 1 : 0) +
    (experienceMode !== 'auto' ? 1 : 0);

  // Notion AI-style quiet top chip row (active page chip + attached/active items)
  const showActivePageChip = Boolean(hasActivePage && activePageTitle && includeActivePage);
  const hasOptionalChips =
    showActivePageChip ||
    attachments.length > 0 ||
    webSearchEnabled ||
    activeSourcesCount > 0 ||
    isNonDefaultRole ||
    activeContexts.length > 0 ||
    Boolean(activeSkill);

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

  const triggerSend = () => {
    const textToSend = localDraftRef.current;
    if (isStreaming || (!textToSend.trim() && attachments.length === 0)) return;
    if (persistTimerRef.current) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    dirtyRef.current = false;
    lastPersistedRef.current = '';
    setLocalDraft('');
    onSend(textToSend);
  };

  const applySlashCommand = (cmd: SlashCommand) => {
    setLocalDraft(cmd.template);
    schedulePersistDraft(cmd.template, true);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || isComposingRef.current) return;

    if (showSlashMenu) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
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

    const useCtrlEnter = settings.sendKey === 'ctrl_enter';
    if (useCtrlEnter) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        triggerSend();
      }
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      triggerSend();
    }
  };

  const toggleVoiceDictation = async () => {
    if (isTranscribing) return;

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Trình duyệt hiện tại không hỗ trợ ghi âm micro.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const res = typeof reader.result === 'string' ? reader.result : '';
              const comma = res.indexOf(',');
              resolve(comma >= 0 ? res.slice(comma + 1) : res);
            };
            reader.onerror = () => reject(new Error('Không thể đọc bản ghi âm.'));
            reader.readAsDataURL(blob);
          });

          const result = await transcribeAudioFile({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            apiKey: settings.geminiApiKey,
          });

          if (result.text.trim()) {
            const current = localDraftRef.current;
            const nextVal = current ? `${current.trimEnd()} ${result.text.trim()}` : result.text.trim();
            setLocalDraft(nextVal);
            schedulePersistDraft(nextVal, true);
          } else {
            onNotify('Không nhận diện được lời nói trong đoạn ghi âm.');
          }
        } catch (err: unknown) {
          onNotify(err instanceof Error ? err.message : 'Không thể chuyển giọng nói thành văn bản.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      onNotify('Không thể truy cập micro. Hãy kiểm tra quyền micro của trình duyệt.');
    }
  };

  const currentModelLabel = useMemo(() => {
    if (settings.activeProvider === 'bridge') return 'Bridge PC';
    if (settings.activeProvider === 'ollama') return settings.ollamaModel || 'Ollama';
    const found = GEMINI_MODELS.find((m) => m.id === model);
    return found ? found.label : model === 'auto' ? 'Auto' : model;
  }, [settings.activeProvider, settings.ollamaModel, model]);

  const canSend = !isStreaming && (localDraft.trim().length > 0 || attachments.length > 0);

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
        accept="image/*,.txt,.md,.csv,.json,.pdf,.xlsx,.xls,.docx,.ts,.tsx,.js,.py,.html,.css"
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
        {/* Notion-style Top Context Chip Row (Active page chip + active attachments/overrides) */}
        {hasOptionalChips && (
          <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5">
            {showActivePageChip && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 px-2 py-0.5 text-[11.5px] text-[var(--text-secondary)]">
                <FileText className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                <span className="max-w-[160px] truncate text-[var(--text-primary)]">
                  {activePageTitle}
                </span>
                {onToggleIncludeActivePage && (
                  <button
                    type="button"
                    onClick={() => onToggleIncludeActivePage(false)}
                    aria-label="Tách trang hiện tại khỏi ngữ cảnh AI"
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}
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
            {activeSkill && (
              <div
                data-testid="active-skill-chip"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-rust)]" strokeWidth={1.75} />
                <span className="font-mono text-[10px] text-[var(--accent-rust)]">
                  {activeSkill.groupId}
                </span>
                <span className="max-w-[150px] truncate">{activeSkill.name}</span>
                {onSelectActiveSkill && (
                  <button
                    type="button"
                    onClick={() => onSelectActiveSkill(null)}
                    aria-label={`Gỡ kỹ năng ${activeSkill.name}`}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Multi-Signal AUTO Intelligence & Lazy Skill Recommendation Banner */}
        {workflowAnalysis && (onSelectActiveSkill || onSelectExperienceMode) && (
          <div
            data-testid="lazy-skill-suggestion"
            className="mx-3 mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px]"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent-rust)]" strokeWidth={1.75} />
                <span className="truncate">
                  {workflowAnalysis.primarySkill ? (
                    <>
                      Đề xuất [{workflowAnalysis.primarySkill.groupId}]:{' '}
                      <strong className="font-medium text-[var(--text-primary)]">
                        {workflowAnalysis.primarySkill.name}
                      </strong>
                    </>
                  ) : (
                    <strong className="font-medium text-[var(--text-primary)]">
                      {workflowAnalysis.rationale}
                    </strong>
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-[var(--text-muted)]">
                <span>{workflowAnalysis.rationale}</span>
                {workflowAnalysis.runtimeReadiness !== 'ready' && (
                  <span className="font-medium text-[var(--accent-rust)]">
                    · {workflowAnalysis.runtimeNotice}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {workflowAnalysis.primarySkill && onSelectActiveSkill && (
                <button
                  type="button"
                  data-testid="apply-suggested-skill-btn"
                  onClick={() => onSelectActiveSkill(workflowAnalysis.primarySkill!.id)}
                  className="rounded px-2 py-0.5 font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
                >
                  Kích hoạt
                </button>
              )}
              {onSelectExperienceMode &&
                experienceMode !== workflowAnalysis.recommendedMode &&
                workflowAnalysis.recommendedMode !== 'ask' && (
                  <button
                    type="button"
                    onClick={() => onSelectExperienceMode(workflowAnalysis.recommendedMode)}
                    className="rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                  >
                    Dùng {workflowAnalysis.recommendedMode.toUpperCase()}
                  </button>
                )}
              <button
                type="button"
                onClick={() =>
                  setDismissedSkillSuggestionId(
                    workflowAnalysis.primarySkill?.id ?? workflowAnalysis.recommendedMode,
                  )
                }
                aria-label="Bỏ qua gợi ý quy trình"
                className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        {/* Auto-growing Textarea (min-h-[44px] for comfortable Vietnamese input) */}
        <div className="px-4 pt-3.5 pb-1.5">
          <textarea
            ref={textareaRef}
            rows={2}
            value={localDraft}
            onChange={(e) => {
              const val = e.target.value;
              dirtyRef.current = true;
              setLocalDraft(val);
              if (!isComposingRef.current) {
                schedulePersistDraft(val);
              }
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const val = e.currentTarget.value;
              dirtyRef.current = true;
              setLocalDraft(val);
              schedulePersistDraft(val);
            }}
            onBlur={() => {
              if (dirtyRef.current && !isComposingRef.current) {
                schedulePersistDraft(localDraftRef.current, true);
              }
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Hỏi bất cứ điều gì, gõ / để mở lệnh tắt…"
            aria-label="Nhập tin nhắn cho AI"
            className="max-h-[200px] min-h-[44px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none"
          />
        </div>

        {/* Notion AI Minimal Single-Row Bottom Toolbar: + (Attach/Voice) · Sliders (All AI Controls) | Auto v · Send */}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-1">
          <div className="flex items-center gap-0.5">
            {/* + Quick Attach & Voice Menu */}
            <div ref={plusMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setPlusOpen((v) => !v);
                  setModeOpen(false);
                  setPlusSubView('root');
                }}
                aria-expanded={plusOpen}
                aria-label="Đính kèm tệp hoặc giọng nói"
                title="Đính kèm tệp, ảnh hoặc giọng nói"
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] transition-colors md:min-h-0 md:min-w-0 md:h-7 md:w-7 ${
                  isRecording
                    ? 'bg-red-500/15 text-red-400'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>

              {plusOpen && (
                <div
                  className="absolute bottom-full left-0 z-30 mb-2 w-60 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <Paperclip className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Đính kèm ảnh / tệp / PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      void toggleVoiceDictation();
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <span className="flex items-center gap-2.5">
                      {isRecording ? (
                        <MicOff className="h-3.5 w-3.5 text-red-400" strokeWidth={1.75} />
                      ) : (
                        <Mic className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      )}
                      <span>{isRecording ? 'Dừng ghi âm micro' : 'Nhập bằng giọng nói'}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPlusOpen(false);
                      onOpenLive();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <AudioLines className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Live Voice & Vision</span>
                  </button>
                </div>
              )}
            </div>

            {/* Single Unified AI Controls Drawer (Sliders — Notion AI compaction) */}
            <div ref={modeMenuRef} className="relative">
              <button
                type="button"
                data-testid="experience-mode-selector"
                onClick={() => {
                  setModeOpen((v) => !v);
                  setPlusOpen(false);
                  setPlusSubView('root');
                }}
                aria-expanded={modeOpen}
                aria-label="Ngăn công cụ AI (Chế độ, Kỹ năng, Web, Nguồn, Vai trò)"
                title={`Công cụ AI · ${currentModeSpec.code}`}
                className={`relative flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[8px] px-1.5 transition-colors md:min-h-0 md:min-w-0 md:h-7 ${
                  activeToolsCount > 0
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {experienceMode !== 'auto' && (
                  <span className="font-mono text-[10px] font-semibold">
                    {currentModeSpec.code}
                  </span>
                )}
                {activeToolsCount > 0 && experienceMode === 'auto' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                )}
              </button>

              {modeOpen && (
                <div
                  role="menu"
                  aria-label="Ngăn công cụ và chế độ AI"
                  className="absolute bottom-full left-0 z-30 mb-2 w-[280px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  {plusSubView === 'root' && (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleWebSearch(!webSearchEnabled);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2">
                          <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Tìm kiếm Web</span>
                        </span>
                        <span className={`text-[11px] font-medium ${webSearchEnabled ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'}`}>
                          {webSearchEnabled ? 'Bật' : 'Tắt'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setModeOpen(false);
                          onOpenNotebook();
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2">
                          <BookOpen className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Nguồn tài liệu (Notebook)</span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {activeSourcesCount > 0 ? activeSourcesCount : 'Tắt'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPlusSubView('roles')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2">
                          <UserCog className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Vai trò AI</span>
                        </span>
                        <span className="max-w-[100px] truncate text-[11px] text-[var(--text-muted)]">
                          {activeRole?.name || 'Mặc định'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPlusSubView('contexts')}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span className="flex items-center gap-2">
                          <Layers className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                          <span>Tri thức nền cố định</span>
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {activeContextIds.length > 0 ? activeContextIds.length : '0'}
                        </span>
                      </button>

                      {onSelectExperienceMode && (
                        <>
                          <div className="my-1 border-t border-[var(--border-hairline)]" />
                          <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                            Chế độ vận hành
                          </div>
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={experienceMode === 'auto'}
                            data-testid="experience-mode-opt-auto"
                            onClick={() => {
                              onSelectExperienceMode('auto');
                              setModeOpen(false);
                            }}
                            className="flex w-full items-start justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                                  {autoModeSpec.code}
                                </span>
                                <span className="text-xs text-[var(--text-primary)]">
                                  · {autoModeSpec.label}
                                </span>
                              </div>
                            </div>
                            {experienceMode === 'auto' && (
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                            )}
                          </button>

                          <button
                            type="button"
                            data-testid="operator-modes-toggle"
                            onClick={() => setOperatorModesOpen((v) => !v)}
                            aria-expanded={operatorModesOpen || experienceMode !== 'auto'}
                            className="flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          >
                            <span>Chế độ chuyên sâu (7 Operator)</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                operatorModesOpen || experienceMode !== 'auto' ? 'rotate-180' : ''
                              }`}
                              strokeWidth={1.75}
                            />
                          </button>

                          {(operatorModesOpen || experienceMode !== 'auto') && (
                            <div
                              data-testid="operator-modes-list"
                              className="mt-0.5 max-h-48 space-y-0.5 overflow-y-auto"
                            >
                              {operatorModeSpecs.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={experienceMode === m.id}
                                  data-testid={`experience-mode-opt-${m.id}`}
                                  onClick={() => {
                                    onSelectExperienceMode(m.id);
                                    setModeOpen(false);
                                  }}
                                  className="flex w-full items-start justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                                        {m.code}
                                      </span>
                                      <span className="text-xs text-[var(--text-secondary)]">
                                        · {m.label}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                                      {m.shortHint}
                                    </p>
                                  </div>
                                  {experienceMode === m.id && (
                                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}

                      {onOpenSkillLibrary && (
                        <>
                          <div className="my-1 border-t border-[var(--border-hairline)]" />
                          <button
                            type="button"
                            onClick={() => {
                              setModeOpen(false);
                              onOpenSkillLibrary();
                            }}
                            className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Thư viện Kỹ năng (01–07)</span>
                          </button>
                        </>
                      )}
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
                              setPlusSubView('root');
                              setModeOpen(false);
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
          </div>

          {/* Right: Multi-Layer GP-07 · Plan Mode · Model Picker · Direct Live Voice · Send / Stop */}
          <div className="flex items-center gap-1">
            {onToggleMultiLayerGp07 && (
              <button
                type="button"
                data-testid="composer-multilayer-btn"
                onClick={onToggleMultiLayerGp07}
                aria-pressed={multiLayerGp07}
                title="Tư duy đa lớp GP-07: (1) Nhập vai phân tích → (2) Tự phản biện lỗ hổng & giả định ẩn → (3) Chốt kết luận kèm độ tin cậy"
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-[8px] px-2 text-xs font-medium transition-colors whitespace-nowrap md:h-8 md:min-h-0 ${
                  multiLayerGp07
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">GP-07</span>
              </button>
            )}

            {onTogglePlanMode && (
              <button
                type="button"
                data-testid="composer-plan-mode-btn"
                onClick={onTogglePlanMode}
                aria-pressed={planModeEnabled}
                title="Chế độ Lập kế hoạch trước khi thực thi (Plan–Execute–Rewind)"
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-[8px] px-2 text-xs font-medium transition-colors whitespace-nowrap md:h-8 md:min-h-0 ${
                  planModeEnabled
                    ? 'bg-[var(--accent-forest-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Target className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">Plan</span>
              </button>
            )}

            <div ref={modelMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setModelOpen((v) => !v)}
                aria-expanded={modelOpen}
                aria-label="Chọn mô hình AI"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:min-h-0 md:h-8 md:px-2"
              >
                <span className="max-w-[120px] truncate">{currentModelLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} />
              </button>

              {modelOpen && (
                <div
                  className="absolute bottom-full right-0 z-30 mb-2 w-64 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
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
                        className="flex min-h-[40px] w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] md:min-h-0"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-medium">{m.label}</div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {m.note}
                          </div>
                        </div>
                        {model === m.id && (
                          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                      Đang dùng nguồn{' '}
                      {settings.activeProvider === 'bridge'
                        ? 'RON-SHO Bridge PC'
                        : `Ollama (${settings.ollamaModel})`}
                      . Đổi nhà cung cấp trong Cài đặt.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Direct Live Voice / Đàm thoại button right inside Input Box */}
            <button
              type="button"
              data-testid="composer-live-voice-btn"
              onClick={onOpenLive}
              title="Đàm thoại trực tiếp (Live Voice)"
              aria-label="Đàm thoại trực tiếp (Live Voice)"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-8 md:w-8 md:min-h-0 md:min-w-0"
            >
              <AudioLines className="h-4 w-4" strokeWidth={1.85} />
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Dừng phản hồi"
                className="ml-0.5 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 md:min-h-0 md:min-w-0 md:h-8 md:w-8"
              >
                <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={triggerSend}
                disabled={!canSend}
                aria-label="Gửi tin nhắn"
                className="ml-0.5 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30 md:min-h-0 md:min-w-0 md:h-8 md:w-8"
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
