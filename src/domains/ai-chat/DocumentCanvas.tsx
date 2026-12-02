import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bold,
  Check,
  CheckSquare,
  Code2,
  Columns2,
  Copy,
  Download,
  Edit3,
  Eraser,
  Eye,
  FileText,
  FileUp,
  Flag,
  Focus,
  GitBranch,
  Globe,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  History,
  Image as ImageIcon,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListTree,
  Loader2,
  Lock,
  Maximize2,
  MessageSquarePlus,
  MessageSquareQuote,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Star,
  Table,
  Tag,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  acceptAiSegmentInContent,
  acceptAllAiSegmentsInContent,
  addDocumentTag,
  analyzeDocumentTags,
  buildMarkdownTocSnippet,
  computeDocumentAnalytics,
  countAiAuthoredSegments,
  createRevisionSnapshot,
  csvToMarkdownTable,
  detectEditorSlashQuery,
  extractDocumentHeadings,
  formatViDateTime,
  removeAiSegmentInContent,
  removeDocumentTag,
  splitContentByAiAuthorship,
  stripAiContentMarkers,
  wrapAiGeneratedContent,
  type TocHeading,
} from '../../core/logic';
import {
  detectExternalEditConflict,
  sanitizeOrphanedAiMarkers,
  shouldCreateAutoVersion,
  toggleChecklistItemSafely,
} from '../../core/shipCheckpoints';
import { db } from '../../core/db';
import { extractOwnerLearningCandidate } from '../../core/experienceSkillTree';
import { extractTextFromFile, readFileAsDataUrl } from '../../core/pdfExtract';
import { buildWordDocxBlob } from '../../core/officeCodec';
import type { Project, WorkspacePage } from '../../core/types';
import type { RecordedActionType } from '../../core/teachTask';
import { computeLineDiff } from '../../core/workspaceV3';
import { DiagramBlock } from './DiagramBlock';
import { DocumentAnalyticsPanel } from './DocumentAnalyticsPanel';
import { ProgressBar } from './ProgressBar';
import {
  CollapsedTocTrigger,
  MobileTableOfContents,
  TableOfContents,
} from './TableOfContents';

interface DocumentCanvasProps {
  page: WorkspacePage | null;
  project: Project | null;
  pageHistory?: string[];
  previousPage?: { id: string; title: string } | null;
  onNavigatePreviousPage?: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOpenMobileDrawer: () => void;
  copilotOpen: boolean;
  artifactOpen?: boolean;
  onToggleCopilot: () => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onEditorModeChange?: (mode: 'view' | 'split' | 'edit') => void;
  onFilterByTag?: (tag: string) => void;
  onAskCopilotWithPrompt: (prompt: string) => void;
  onUpdatePage: (pageId: string, patch: Partial<WorkspacePage>) => Promise<void>;
  onDeletePage?: (page: WorkspacePage) => void;
  onCreatePage: () => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
  onRecordWorkspaceEvent?: (event: {
    actionType: RecordedActionType;
    semanticTarget: string;
    inputRef: string;
    beforeState: string;
    afterState: string;
    expectedEffect: string;
    actualObservedEffect: string;
    evidenceRef: string;
  }) => void;
}

interface EditorSlashItem {
  id: string;
  tier: 'ai' | 'basic';
  label: string;
  description: string;
  keywords: string;
  icon: React.ReactNode;
  run: () => void;
}

const FULL_WIDTH_STORAGE_KEY = 'ron_sho_doc_full_width_v1';
const TOC_ENABLED_STORAGE_KEY = 'ron_sho_doc_toc_enabled_v1';
const AI_HIGHLIGHT_STORAGE_KEY = 'ron_sho_doc_ai_highlight_v1';

export const DocumentCanvas: React.FC<DocumentCanvasProps> = ({
  page,
  project,
  pageHistory = [],
  previousPage = null,
  onNavigatePreviousPage,
  sidebarOpen,
  onToggleSidebar,
  onOpenMobileDrawer,
  copilotOpen,
  artifactOpen = false,
  onToggleCopilot,
  focusMode = false,
  onToggleFocusMode,
  onEditorModeChange,
  onFilterByTag,
  onAskCopilotWithPrompt,
  onUpdatePage,
  onDeletePage,
  onCreatePage,
  onOpenSettings,
  onNotify,
  onRecordWorkspaceEvent,
}) => {
  const [mode, setMode] = useState<'view' | 'split' | 'edit'>('view');
  const [manualTocWithCopilot, setManualTocWithCopilot] = useState(false);

  // Reset manual TOC override whenever Co-Pilot opens/closes so Auto-Collapse stays helpful but respects explicit user choice
  useEffect(() => {
    setManualTocWithCopilot(false);
  }, [copilotOpen]);

  useEffect(() => {
    onEditorModeChange?.(mode);
  }, [mode, onEditorModeChange]);
  const [fullWidth, setFullWidth] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FULL_WIDTH_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [tocEnabled, setTocEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TOC_ENABLED_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [highlightAiContent, setHighlightAiContent] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AI_HIGHLIGHT_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [customTagOpen, setCustomTagOpen] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');
  const [tagsPanelOpen, setTagsPanelOpen] = useState(false);
  const [dismissedTags, setDismissedTags] = useState<string[]>([]);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [compareVersionNum, setCompareVersionNum] = useState<number | null>(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentExcerptDraft, setCommentExcerptDraft] = useState('');
  const [commentNoteDraft, setCommentNoteDraft] = useState('');
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchIdx, setFindMatchIdx] = useState(0);
  const [externalConflict, setExternalConflict] = useState<{
    remoteTitle: string;
    remoteContent: string;
  } | null>(null);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [embedModalOpen, setEmbedModalOpen] = useState(false);
  const [embedUrlInput, setEmbedUrlInput] = useState('');
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    startIndex: number;
    cursorIndex: number;
    topPx: number;
  }>({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
  const [slashIndex, setSlashIndex] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const docContainerRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const lastPageIdRef = useRef<string | null>(null);

  // Per-page Undo/Redo stacks & auto-version timestamp
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const [undoRedoTick, setUndoRedoTick] = useState(0);
  const lastAutoVersionAtRef = useRef<number>(0);

  // Debounced auto-save draft state & reading progress
  const [draftTitle, setDraftTitle] = useState(page?.title ?? '');
  const [draftContent, setDraftContent] = useState(page?.content ?? '');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [scrollProgressPct, setScrollProgressPct] = useState(0);

  const draftTitleRef = useRef(draftTitle);
  draftTitleRef.current = draftTitle;
  const draftContentRef = useRef(draftContent);
  draftContentRef.current = draftContent;

  const dirtyTitleRef = useRef(false);
  const dirtyContentRef = useRef(false);
  const isComposingRef = useRef(false);
  const inFlightSaveCountRef = useRef(0);
  const lastSavedTitleRef = useRef<string>(page?.title ?? '');
  const lastSavedContentRef = useRef<string>(page?.content ?? '');
  const pageRef = useRef(page);
  pageRef.current = page;

  const pendingPatchRef = useRef<{
    pageId: string;
    patch: Partial<WorkspacePage>;
  } | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const onUpdatePageRef = useRef(onUpdatePage);
  onUpdatePageRef.current = onUpdatePage;

  const onRecordRef = useRef(onRecordWorkspaceEvent);
  onRecordRef.current = onRecordWorkspaceEvent;

  const pushUndoSnapshot = (prevVal: string) => {
    const stack = undoStackRef.current;
    if (stack[stack.length - 1] === prevVal) return;
    stack.push(prevVal);
    if (stack.length > 50) stack.shift();
    redoStackRef.current = [];
    setUndoRedoTick((t) => t + 1);
  };

  const applyUndo = () => {
    const prevVal = undoStackRef.current.pop();
    if (prevVal === undefined) return;
    redoStackRef.current.push(draftContentRef.current);
    dirtyContentRef.current = true;
    setDraftContent(prevVal);
    setUndoRedoTick((t) => t + 1);
  };

  const applyRedo = () => {
    const nextVal = redoStackRef.current.pop();
    if (nextVal === undefined) return;
    undoStackRef.current.push(draftContentRef.current);
    dirtyContentRef.current = true;
    setDraftContent(nextVal);
    setUndoRedoTick((t) => t + 1);
  };

  const flushPendingSave = async () => {
    if (isComposingRef.current) return;
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;

    const prevTitle = lastSavedTitleRef.current;
    const prevContent = lastSavedContentRef.current;
    const savedTitle = pending.patch.title;
    const rawSavedContent = pending.patch.content;
    const savedContent =
      rawSavedContent !== undefined ? sanitizeOrphanedAiMarkers(rawSavedContent) : undefined;

    const finalPatch: Partial<WorkspacePage> = {
      ...pending.patch,
      updatedAt: Date.now(),
    };
    if (savedContent !== undefined) {
      finalPatch.content = savedContent;
      if (savedContent !== rawSavedContent) {
        setDraftContent(savedContent);
      }
    }

    // Auto-create version snapshot during sustained human editing
    const currentPageObj = pageRef.current;
    if (
      currentPageObj &&
      currentPageObj.id === pending.pageId &&
      savedContent !== undefined &&
      shouldCreateAutoVersion({
        lastVersionAt: lastAutoVersionAtRef.current,
        prevContent,
        nextContent: savedContent,
      })
    ) {
      const nextVersions = createRevisionSnapshot(
        {
          ...currentPageObj,
          title: savedTitle ?? currentPageObj.title,
          content: prevContent,
        },
        'Tự động lưu mốc chỉnh sửa',
      );
      finalPatch.versions = nextVersions;
      lastAutoVersionAtRef.current = Date.now();
    }

    if (savedTitle !== undefined) lastSavedTitleRef.current = savedTitle;
    if (savedContent !== undefined) lastSavedContentRef.current = savedContent;

    inFlightSaveCountRef.current += 1;
    try {
      await onUpdatePageRef.current(pending.pageId, finalPatch);
      if (savedTitle !== undefined && draftTitleRef.current === savedTitle) {
        dirtyTitleRef.current = false;
      }
      if (
        savedContent !== undefined &&
        (draftContentRef.current === savedContent || draftContentRef.current === rawSavedContent)
      ) {
        dirtyContentRef.current = false;
      }
      if (!dirtyTitleRef.current && !dirtyContentRef.current && !pendingPatchRef.current) {
        setSaveStatus('saved');
      }
      if (onRecordRef.current) {
        if (savedTitle !== undefined && savedTitle !== prevTitle) {
          onRecordRef.current({
            actionType: 'set_title',
            semanticTarget: 'Tiêu đề trang tài liệu',
            inputRef: savedTitle,
            beforeState: `title="${prevTitle || '(trống)'}"`,
            afterState: `title="${savedTitle}"`,
            expectedEffect: 'Tiêu đề trang được lưu vào IndexedDB',
            actualObservedEffect: `Đã lưu tiêu đề "${savedTitle}"`,
            evidenceRef: `page:${pending.pageId}`,
          });
        }
        if (savedContent !== undefined && savedContent !== prevContent) {
          const prevChecks = (prevContent.match(/^\s*[-*]\s+\[[ xX]\]/gm) ?? []).length;
          const nextChecks = (savedContent.match(/^\s*[-*]\s+\[[ xX]\]/gm) ?? []).length;
          const isChecklistAdd = nextChecks > prevChecks;
          onRecordRef.current({
            actionType: isChecklistAdd ? 'generate_checklist' : 'set_content',
            semanticTarget: isChecklistAdd
              ? 'Danh sách kiểm tra (Checklist) trong tài liệu'
              : 'Nội dung chính của trang tài liệu',
            inputRef: savedContent.slice(0, 140),
            beforeState: `${prevContent.length} ký tự (${prevChecks} mục checklist)`,
            afterState: `${savedContent.length} ký tự (${nextChecks} mục checklist)`,
            expectedEffect: isChecklistAdd
              ? 'Chèn danh sách checklist vào trang'
              : 'Lưu nội dung Markdown vào trang',
            actualObservedEffect: `Trang hiện có ${savedContent.length} ký tự và ${nextChecks} mục checklist`,
            evidenceRef: `page:${pending.pageId}`,
          });
        }
      }
    } catch {
      setSaveStatus('idle');
    } finally {
      inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
    }
  };

  // Debounced auto-save triggered ONLY by local user edits (never bounced by Dexie echoes)
  useEffect(() => {
    if (!page || lastPageIdRef.current !== page.id) return;
    if (isComposingRef.current) return;

    const titleDirty = dirtyTitleRef.current && draftTitle !== lastSavedTitleRef.current;
    const contentDirty = dirtyContentRef.current && draftContent !== lastSavedContentRef.current;

    if (!titleDirty && !contentDirty) {
      if (pendingPatchRef.current?.pageId === page.id) {
        pendingPatchRef.current = null;
      }
      return;
    }

    const patch: Partial<WorkspacePage> = {};
    if (titleDirty) patch.title = draftTitle;
    if (contentDirty) patch.content = draftContent;

    pendingPatchRef.current = { pageId: page.id, patch };
    setSaveStatus('saving');

    const timerId = window.setTimeout(() => {
      void flushPendingSave();
    }, 450);
    debounceTimerRef.current = timerId;

    return () => {
      window.clearTimeout(timerId);
      if (debounceTimerRef.current === timerId) {
        debounceTimerRef.current = null;
      }
    };
  }, [page?.id, draftTitle, draftContent]);

  // Flush any pending draft cleanly on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const pending = pendingPatchRef.current;
      if (pending) {
        pendingPatchRef.current = null;
        void onUpdatePageRef.current(pending.pageId, {
          ...pending.patch,
          updatedAt: Date.now(),
        });
      }
    };
  }, []);

  // Sync external updates (AI tools, cloud sync, version restore, checkbox toggles) + detect unsaved local conflicts
  useEffect(() => {
    if (!page || lastPageIdRef.current !== page.id) return;
    if (inFlightSaveCountRef.current > 0 || isComposingRef.current) return;

    const hasConflict = detectExternalEditConflict({
      isLocalDirty: dirtyContentRef.current || dirtyTitleRef.current,
      remoteContent: page.content,
      lastSavedContent: lastSavedContentRef.current,
      localDraftContent: draftContentRef.current,
    });
    if (hasConflict) {
      setExternalConflict({
        remoteTitle: page.title,
        remoteContent: page.content,
      });
      return;
    }

    if (
      !dirtyTitleRef.current &&
      page.title !== lastSavedTitleRef.current &&
      page.title !== draftTitleRef.current
    ) {
      lastSavedTitleRef.current = page.title;
      setDraftTitle(page.title);
    }
    if (
      !dirtyContentRef.current &&
      page.content !== lastSavedContentRef.current &&
      page.content !== draftContentRef.current
    ) {
      lastSavedContentRef.current = page.content;
      setDraftContent(page.content);
    }
  }, [page?.id, page?.title, page?.content]);

  const mdBodyHeadings = useMemo(
    () => extractDocumentHeadings(draftContent),
    [draftContent],
  );
  const [scannedHeadings, setScannedHeadings] = useState<TocHeading[]>([]);

  const suggestedTagEntries = useMemo(
    () =>
      analyzeDocumentTags(
        draftTitle,
        draftContent,
        [...(page?.tags ?? []), ...dismissedTags],
        5,
      ),
    [draftTitle, draftContent, page?.tags, dismissedTags],
  );

  const authorshipSegments = useMemo(
    () => splitContentByAiAuthorship(draftContent),
    [draftContent],
  );

  const aiSegmentsCount = useMemo(
    () => countAiAuthoredSegments(draftContent),
    [draftContent],
  );

  const docAnalytics = useMemo(
    () =>
      computeDocumentAnalytics({
        title: draftTitle,
        content: draftContent,
        versions: page?.versions ?? [],
      }),
    [draftTitle, draftContent, page?.versions],
  );

  const effectiveHeadings = useMemo(() => {
    if (scannedHeadings.length > 0) return scannedHeadings;
    const title = draftTitle.trim();
    const list: TocHeading[] = [];
    if (title) {
      list.push({
        id: 'doc-title-heading',
        level: 1,
        text: title,
        lineNumber: 0,
        charOffset: 0,
        isTitle: true,
      });
    }
    return [...list, ...mdBodyHeadings];
  }, [scannedHeadings, draftTitle, mdBodyHeadings]);

  useEffect(() => {
    if (!page) return;
    if (lastPageIdRef.current !== page.id) {
      // Flush previous page edits before switching
      if (pendingPatchRef.current && pendingPatchRef.current.pageId !== page.id) {
        isComposingRef.current = false;
        void flushPendingSave();
      }
      lastPageIdRef.current = page.id;
      dirtyTitleRef.current = false;
      dirtyContentRef.current = false;
      lastSavedTitleRef.current = page.title;
      lastSavedContentRef.current = page.content;
      setDraftTitle(page.title);
      setDraftContent(page.content);
      setSaveStatus('idle');
      setScrollProgressPct(0);
      setHistoryOpen(false);
      setAnalyticsOpen(false);
      setMoreMenuOpen(false);
      setMobileTocOpen(false);
      setCustomTagOpen(false);
      setTagsPanelOpen(false);
      setCustomTagInput('');
      setDismissedTags([]);
      setExternalConflict(null);
      setFindBarOpen(false);
      setFindQuery('');
      setFindMatchIdx(0);
      undoStackRef.current = [];
      redoStackRef.current = [];
      lastAutoVersionAtRef.current = 0;
      setUndoRedoTick((t) => t + 1);
      setScannedHeadings([]);
      setActiveHeadingId(null);
      setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
      setMode(page.content.trim().length === 0 ? 'edit' : 'view');
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [page?.id]);

  // Keyboard shortcuts: Ctrl+E (cycle View / Split / Edit), Ctrl+F (Find in page)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        void flushPendingSave();
        setMode((m) => (m === 'view' ? 'split' : m === 'split' ? 'edit' : 'view'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindBarOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  // Reading progress is tracked and rendered by <ProgressBar /> below the topbar.

  // Keep activeHeadingId synced with scanned headings
  useEffect(() => {
    if (effectiveHeadings.length === 0) {
      setActiveHeadingId(null);
      return;
    }
    if (!activeHeadingId || !effectiveHeadings.some((h) => h.id === activeHeadingId)) {
      setActiveHeadingId(effectiveHeadings[0].id);
    }
  }, [effectiveHeadings, activeHeadingId]);

  // Scroll Spy is owned directly by TableOfContents (IntersectionObserver + computeScrollSpyActiveId)

  // Close mobile TOC on Escape
  useEffect(() => {
    if (!mobileTocOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileTocOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileTocOpen]);

  // Close "..." menu on outside click / Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  // Auto-grow editor textarea smoothly while preserving scroll position (prevents jump while typing)
  useEffect(() => {
    if (mode !== 'edit' && mode !== 'split') return;
    const el = textareaRef.current;
    if (!el) return;
    const scroller = scrollContainerRef.current;
    const prevScrollTop = scroller?.scrollTop ?? 0;
    const nextHeight = Math.max(el.scrollHeight, 520);
    if (el.offsetHeight < nextHeight || Math.abs(el.offsetHeight - nextHeight) > 48) {
      el.style.height = 'auto';
      el.style.height = `${Math.max(el.scrollHeight, 520)}px`;
      if (scroller) {
        scroller.scrollTop = prevScrollTop;
      }
    }
  }, [draftContent, mode]);

  const sortedVersions = useMemo(() => {
    if (!page) return [];
    return [...page.versions].sort((a, b) => b.version - a.version);
  }, [page?.versions]);

  const toggleFullWidth = () => {
    setFullWidth((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(FULL_WIDTH_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setMoreMenuOpen(false);
  };

  const toggleTocEnabled = (keepMenuOpen = false) => {
    setTocEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(TOC_ENABLED_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    if (!keepMenuOpen) setMoreMenuOpen(false);
  };

  const toggleHighlightAiContent = (keepMenuOpen = false) => {
    setHighlightAiContent((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AI_HIGHLIGHT_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    if (!keepMenuOpen) setMoreMenuOpen(false);
  };

  const handleJumpToHeading = (heading: TocHeading) => {
    setActiveHeadingId(heading.id);
    setMobileTocOpen(false);

    const container = scrollContainerRef.current;

    if (heading.isTitle) {
      if (container) {
        container.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (mode === 'edit') {
        titleInputRef.current?.focus();
      }
      return;
    }

    if (mode === 'view') {
      if (!container) return;
      const target =
        container.querySelector<HTMLElement>(`[data-toc-id="${CSS.escape(heading.id)}"]`) ??
        document.getElementById(heading.id);
      if (target) {
        const containerTop = container.getBoundingClientRect().top;
        const targetTop =
          container.scrollTop + (target.getBoundingClientRect().top - containerTop) - 24;
        container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
      return;
    }

    // In Edit mode: focus textarea, jump cursor to heading line, and scroll smoothly
    const ta = textareaRef.current;
    if (ta) {
      ta.focus();
      ta.setSelectionRange(heading.charOffset, heading.charOffset);
      if (container && page) {
        const totalLines = Math.max(1, page.content.split('\n').length);
        const ratio = Math.max(0, (heading.lineNumber - 1) / totalLines);
        const approxY = ta.offsetTop + ratio * ta.scrollHeight - 48;
        container.scrollTo({ top: Math.max(0, approxY), behavior: 'smooth' });
      }
    }
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [] as number[];
    const haystack = draftContent.toLowerCase();
    const indices: number[] = [];
    let pos = 0;
    while (pos < haystack.length) {
      const idx = haystack.indexOf(q, pos);
      if (idx === -1) break;
      indices.push(idx);
      pos = idx + Math.max(1, q.length);
    }
    return indices;
  }, [draftContent, findQuery]);

  if (!page) {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-3 md:px-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenMobileDrawer}
              aria-label="Mở thanh bên"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
            >
              <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            {!sidebarOpen && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label="Hiện thanh bên"
                className="hidden h-7 w-7 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
              >
                <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
            <span className="text-xs font-medium text-[var(--text-secondary)]">Workspace</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Mở Cài đặt"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-semibold tracking-tight text-[var(--text-primary)]">
            RS
          </div>
          <h1 className="mt-4 text-[32px] font-bold leading-[1.15] tracking-tight text-[var(--text-primary)] md:text-[40px]">
            Chưa có trang tài liệu
          </h1>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-[var(--text-muted)]">
            Tạo trang mới để bắt đầu soạn thảo ghi chú, bảng biểu, danh sách công việc và làm việc cùng AI Co-Pilot.
          </p>
          <button
            type="button"
            onClick={onCreatePage}
            className="mt-5 min-h-[44px] rounded-[8px] bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 md:min-h-0"
          >
            + Tạo trang mới
          </button>
        </div>
      </div>
    );
  }

  const replaceSlashTokenWith = async (snippet: string) => {
    const base = draftContent;
    const start = slashState.startIndex >= 0 ? slashState.startIndex : base.length;
    const end = slashState.cursorIndex >= start ? slashState.cursorIndex : start;
    const next = base.slice(0, start) + snippet + base.slice(end);
    setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
    pushUndoSnapshot(base);
    dirtyContentRef.current = false;
    lastSavedContentRef.current = next;
    setDraftContent(next);
    pendingPatchRef.current = null;
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setSaveStatus('saving');
    inFlightSaveCountRef.current += 1;
    try {
      await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
      setSaveStatus('saved');
    } finally {
      inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
    }
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const clearSlashTokenOnly = async () => {
    if (slashState.startIndex < 0) return;
    const base = draftContent;
    const start = slashState.startIndex;
    const end = Math.max(start, slashState.cursorIndex);
    const next = base.slice(0, start) + base.slice(end);
    setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
    pushUndoSnapshot(base);
    dirtyContentRef.current = false;
    lastSavedContentRef.current = next;
    setDraftContent(next);
    inFlightSaveCountRef.current += 1;
    try {
      await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
    } finally {
      inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
    }
  };

  const insertSnippet = async (snippet: string) => {
    const el = textareaRef.current;
    const base = draftContent;
    pushUndoSnapshot(base);
    if ((mode === 'edit' || mode === 'split') && el) {
      const start = el.selectionStart ?? base.length;
      const end = el.selectionEnd ?? base.length;
      const next = base.slice(0, start) + snippet + base.slice(end);
      dirtyContentRef.current = false;
      lastSavedContentRef.current = next;
      setDraftContent(next);
      pendingPatchRef.current = null;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSaveStatus('saving');
      inFlightSaveCountRef.current += 1;
      try {
        await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
        setSaveStatus('saved');
      } finally {
        inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
      }
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + snippet.length, start + snippet.length);
      });
    } else {
      const sep = base.trim() ? '\n\n' : '';
      const next = `${base.trimEnd()}${sep}${snippet}`;
      dirtyContentRef.current = false;
      lastSavedContentRef.current = next;
      setDraftContent(next);
      setSaveStatus('saving');
      inFlightSaveCountRef.current += 1;
      try {
        await onUpdatePage(page.id, {
          content: next,
          updatedAt: Date.now(),
        });
        setSaveStatus('saved');
      } finally {
        inFlightSaveCountRef.current = Math.max(0, inFlightSaveCountRef.current - 1);
      }
      setMode('edit');
    }
  };

  // Two-tier Notion Slash Commands: Tier 1 AI Suggestions -> Tier 2 Basic Blocks
  const allSlashItems: EditorSlashItem[] = [
    {
      id: 'ai-summary',
      tier: 'ai',
      label: 'Tóm tắt',
      description: 'AI Co-Pilot tóm tắt ý chính & hành động từ trang này',
      keywords: 'tom tat summary brief ai',
      icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        onAskCopilotWithPrompt(
          'Hãy tóm tắt ngắn gọn các ý chính, số liệu cốt lõi và 3 hành động ưu tiên từ tài liệu đang mở.',
        );
      },
    },
    {
      id: 'ai-gp07',
      tier: 'ai',
      label: 'Phản biện GP-07',
      description: 'Soi lỗ hổng logic, giả định ẩn và rủi ro thực thi',
      keywords: 'phan bien gp07 gp-07 rui ro ai',
      icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        onAskCopilotWithPrompt(
          'Áp dụng khung Phản biện GP-07 cho tài liệu đang mở: chỉ ra giả định ẩn, lỗ hổng logic, kịch bản rủi ro nhất và đề xuất khắc phục.',
        );
      },
    },
    {
      id: 'ai-plan',
      tier: 'ai',
      label: 'Tạo kế hoạch',
      description: 'Lập lộ trình hành động & bảng mốc thời gian cụ thể',
      keywords: 'tao ke hoach lo trinh plan roadmap ai',
      icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        onAskCopilotWithPrompt(
          'Dựa trên tài liệu đang mở, lập kế hoạch hành động chi tiết theo từng giai đoạn, mốc thời gian và tiêu chí hoàn thành.',
        );
      },
    },
    {
      id: 'ai-diagram',
      tier: 'ai',
      label: 'Vẽ sơ đồ AI',
      description: 'AI tự thiết kế sơ đồ kiến trúc / Mermaid chèn thẳng vào trang',
      keywords: 've so do mermaid diagram chart flow ai',
      icon: <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        onAskCopilotWithPrompt(
          'Hãy thiết kế một sơ đồ kiến trúc / luồng xử lý Mermaid rõ ràng cho tài liệu đang mở và dùng công cụ insert_diagram_block để chèn thẳng vào trang.',
        );
      },
    },
    {
      id: 'ai-meeting',
      tier: 'ai',
      label: 'Ghi chú họp',
      description: 'Chèn khung biên bản họp & tổng hợp mục hành động',
      keywords: 'ghi chu hop meeting bien ban ai',
      icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void replaceSlashTokenWith(
          '## Biên bản họp\n\n- **Thời gian:** \n- **Mục tiêu:** \n\n### Quyết định chính\n- \n\n### Hành động tiếp theo\n- [ ] Việc 1 — Người phụ trách\n',
        );
      },
    },
    {
      id: 'ai-draft-block',
      tier: 'ai',
      label: 'Khối đề xuất AI',
      description: 'Chèn khối nội dung có gắn nhãn phân biệt đề xuất AI',
      keywords: 'khoi de xuat ai highlight block goi y',
      icon: <Highlighter className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void replaceSlashTokenWith(
          `\n${wrapAiGeneratedContent('### Đề xuất từ AI\n- Ghi nhận nội dung AI gợi ý tại đây…')}\n`,
        );
      },
    },
    {
      id: 'basic-text',
      tier: 'basic',
      label: 'Văn bản',
      description: 'Đoạn văn bản thông thường',
      keywords: 'van ban text paragraph',
      icon: <Type className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith(''),
    },
    {
      id: 'basic-h1',
      tier: 'basic',
      label: 'Tiêu đề H1',
      description: 'Tiêu đề mục lớn (40px)',
      keywords: 'h1 tieu de heading 1',
      icon: <Heading1 className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith('# '),
    },
    {
      id: 'basic-h2',
      tier: 'basic',
      label: 'Tiêu đề H2',
      description: 'Tiêu đề phần (22px)',
      keywords: 'h2 tieu de heading 2',
      icon: <Heading2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith('## '),
    },
    {
      id: 'basic-h3',
      tier: 'basic',
      label: 'Tiêu đề H3',
      description: 'Tiêu đề phụ (18px)',
      keywords: 'h3 tieu de heading 3',
      icon: <Heading3 className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith('### '),
    },
    {
      id: 'basic-todo',
      tier: 'basic',
      label: 'Danh sách việc',
      description: 'Checklist đánh dấu hoàn thành',
      keywords: 'danh sach viec checklist todo',
      icon: <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith('- [ ] '),
    },
    {
      id: 'basic-table',
      tier: 'basic',
      label: 'Bảng',
      description: 'Bảng dữ liệu Markdown 3 cột',
      keywords: 'bang table du lieu',
      icon: <Table className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () =>
        void replaceSlashTokenWith(
          '| Hạng mục | Phụ trách | Trạng thái |\n| :--- | :--- | :--- |\n| Mục 1 | Ron | Đang làm |\n',
        ),
    },
    {
      id: 'basic-mermaid',
      tier: 'basic',
      label: 'Sơ đồ / Mermaid',
      description: 'Sơ đồ luồng, kiến trúc hệ thống (Mermaid hoặc ASCII)',
      keywords: 'so do mermaid diagram chart flowchart kien truc',
      icon: <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () =>
        void replaceSlashTokenWith(
          '```mermaid\nflowchart LR\n  A[Tín hiệu / Đầu vào] --> B[Phân tích AI]\n  B --> C[Kiểm chứng]\n  C --> D[Triển khai thực tế]\n```\n',
        ),
    },
    {
      id: 'basic-callout',
      tier: 'basic',
      label: 'Callout ghi chú',
      description: 'Khối nhấn mạnh ghi chú, mẹo hoặc cảnh báo',
      keywords: 'callout ghi chu note tip warning box',
      icon: <MessageSquareQuote className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () =>
        void replaceSlashTokenWith(
          '> [!NOTE]\n> Ghi chú quan trọng hoặc tóm tắt nhanh tại đây.\n',
        ),
    },
    {
      id: 'basic-code',
      tier: 'basic',
      label: 'Khối mã',
      description: 'Khối mã nguồn có nút sao chép nhanh',
      keywords: 'khoi ma code block',
      icon: <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith('```ts\n// Mã nguồn\n```\n'),
    },
    {
      id: 'basic-file',
      tier: 'basic',
      label: 'Chèn tệp / PDF / CSV',
      description: 'Tải lên PDF, CSV, Markdown, JSON hoặc ảnh trực tiếp vào trang',
      keywords: 'tep file pdf csv upload nhap du lieu',
      icon: <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        fileInputRef.current?.click();
      },
    },
    {
      id: 'basic-embed',
      tier: 'basic',
      label: 'Nhúng liên kết / Video',
      description: 'Nhúng YouTube hoặc thẻ liên kết web vào tài liệu',
      keywords: 'nhung embed youtube link url video',
      icon: <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => {
        void clearSlashTokenOnly();
        setEmbedModalOpen(true);
      },
    },
    {
      id: 'basic-toc',
      tier: 'basic',
      label: 'Mục lục (TOC)',
      description: 'Chèn danh sách liên kết tới các tiêu đề H1–H3',
      keywords: 'muc luc toc table of contents outline',
      icon: <ListTree className="h-3.5 w-3.5" strokeWidth={1.75} />,
      run: () => void replaceSlashTokenWith(buildMarkdownTocSnippet(mdBodyHeadings)),
    },
  ];

  const filteredSlashItems = slashState.open
    ? allSlashItems.filter((item) => {
        if (!slashState.query) return true;
        const q = slashState.query.toLowerCase();
        return (
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.keywords.includes(q)
        );
      })
    : [];

  const aiSlashItems = filteredSlashItems.filter((i) => i.tier === 'ai');
  const basicSlashItems = filteredSlashItems.filter((i) => i.tier === 'basic');
  const orderedSlashItems = [...aiSlashItems, ...basicSlashItems];

  const wrapEditorSelection = (prefix: string, suffix: string, placeholder: string) => {
    const el = textareaRef.current;
    const base = draftContentRef.current;
    pushUndoSnapshot(base);
    const start = el?.selectionStart ?? base.length;
    const end = el?.selectionEnd ?? base.length;
    const selected = base.slice(start, end) || placeholder;
    const next = base.slice(0, start) + prefix + selected + suffix + base.slice(end);
    dirtyContentRef.current = true;
    setDraftContent(next);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
      }
    });
  };

  const jumpToFindMatch = (nextIdx: number) => {
    if (findMatches.length === 0) return;
    const normalized = ((nextIdx % findMatches.length) + findMatches.length) % findMatches.length;
    setFindMatchIdx(normalized);
    const charPos = findMatches[normalized];
    if (mode === 'view') {
      setMode('split');
    }
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(charPos, charPos + findQuery.trim().length);
      }
    });
  };

  const handleEditorChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    pushUndoSnapshot(draftContentRef.current);
    dirtyContentRef.current = true;
    setDraftContent(val);

    if (isComposingRef.current) return;

    const detected = detectEditorSlashQuery(val, cursor);
    if (detected.active) {
      const linesBefore = val.slice(0, cursor).split('\n').length;
      const lineHeight = focusMode ? 31 : 26;
      const computedTop = Math.min(Math.max(linesBefore * lineHeight + 8, 36), 460);
      setSlashState({
        open: true,
        query: detected.query,
        startIndex: detected.startIndex,
        cursorIndex: cursor,
        topPx: computedTop,
      });
      setSlashIndex(0);
    } else if (slashState.open) {
      setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || isComposingRef.current) return;

    // Formatting & Undo/Redo keyboard shortcuts
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        applyUndo();
        return;
      }
      if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        applyRedo();
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        wrapEditorSelection('**', '**', 'chữ đậm');
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        wrapEditorSelection('*', '*', 'chữ nghiêng');
        return;
      }
      if (key === 'l' && e.shiftKey) {
        e.preventDefault();
        wrapEditorSelection('[', '](https://)', 'liên kết');
        return;
      }
    }

    if (!slashState.open || orderedSlashItems.length === 0) {
      if (e.key === 'Escape' && slashState.open) {
        e.preventDefault();
        setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setSlashState({ open: false, query: '', startIndex: -1, cursorIndex: 0, topPx: 44 });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSlashIndex((i) => (i + 1) % orderedSlashItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSlashIndex((i) => (i - 1 + orderedSlashItems.length) % orderedSlashItems.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      orderedSlashItems[slashIndex]?.run();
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

  const ingestDroppedOrSelectedFile = async (file: File) => {
    if (file.type.startsWith('image/')) {
      await embedImageFile(file);
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    try {
      const extracted = await extractTextFromFile(file);
      if (!extracted.trim()) {
        onNotify(`Tệp “${file.name}” không có nội dung văn bản.`);
        return;
      }

      if (ext === 'csv') {
        const tableMd = csvToMarkdownTable(extracted);
        await insertSnippet(`\n\n### Bảng dữ liệu: ${file.name}\n\n${tableMd}\n\n`);
        onNotify(`Đã chuyển đổi CSV “${file.name}” thành bảng Markdown.`);
      } else if (ext === 'xlsx' || ext === 'xls') {
        await insertSnippet(`\n\n### Bảng tính Excel: ${file.name}\n\n${extracted.slice(0, 24000).trim()}\n\n`);
        onNotify(`Đã nhập dữ liệu Excel “${file.name}” vào tài liệu.`);
      } else if (ext === 'docx') {
        await insertSnippet(`\n\n### Tài liệu Word: ${file.name}\n\n${extracted.slice(0, 24000).trim()}\n\n`);
        onNotify(`Đã trích xuất nội dung Word “${file.name}” vào tài liệu.`);
      } else if (ext === 'md' || ext === 'markdown' || ext === 'txt') {
        await insertSnippet(`\n\n${extracted.trim()}\n\n`);
        onNotify(`Đã nhập nội dung từ “${file.name}”.`);
      } else if (ext === 'pdf') {
        await insertSnippet(
          `\n\n### Trích xuất từ PDF: ${file.name}\n\n${extracted.slice(0, 12000).trim()}\n\n`,
        );
        onNotify(`Đã trích xuất văn bản từ PDF “${file.name}”.`);
      } else {
        const lang = ['json', 'ts', 'tsx', 'js', 'jsx', 'py', 'html', 'css', 'sql', 'yaml', 'yml', 'sh'].includes(ext)
          ? ext
          : 'text';
        await insertSnippet(
          `\n\n### Tệp: ${file.name}\n\n\`\`\`${lang}\n${extracted.slice(0, 12000).trim()}\n\`\`\`\n\n`,
        );
        onNotify(`Đã chèn khối mã từ “${file.name}”.`);
      }
    } catch {
      onNotify(`Không thể đọc tệp “${file.name}”.`);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await ingestDroppedOrSelectedFile(file);
          return;
        }
      }
    }
  };

  const handleCanvasDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      if (!isDraggingFile) setIsDraggingFile(true);
    }
  };

  const handleCanvasDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setIsDraggingFile(false);
    }
  };

  const handleCanvasDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    for (const f of files.slice(0, 3)) {
      await ingestDroppedOrSelectedFile(f);
    }
  };

  const handleInsertEmbedUrl = async () => {
    const raw = embedUrlInput.trim();
    if (!raw) return;
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    await insertSnippet(`\n\n${url}\n\n`);
    setEmbedUrlInput('');
    setEmbedModalOpen(false);
    onNotify('Đã nhúng liên kết vào tài liệu.');
  };

  const handleSaveRevision = async () => {
    const versions = createRevisionSnapshot(page, 'Lưu thủ công');
    await onUpdatePage(page.id, { versions, updatedAt: Date.now() });
    const latestVer = versions[versions.length - 1].version;
    onRecordRef.current?.({
      actionType: 'save_document',
      semanticTarget: `Lưu mốc lịch sử v${latestVer}`,
      inputRef: `v${latestVer}`,
      beforeState: `${page.versions.length} phiên bản`,
      afterState: `${versions.length} phiên bản (v${latestVer})`,
      expectedEffect: 'Lưu bản chụp phiên bản tài liệu vào IndexedDB',
      actualObservedEffect: `Đã lưu mốc lịch sử v${latestVer}`,
      evidenceRef: `page:${page.id}@v${latestVer}`,
    });
    setMoreMenuOpen(false);
    onNotify(`Đã lưu mốc lịch sử v${latestVer}.`);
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
    const cleanBody = stripAiContentMarkers(page.content);
    const fullMd = `# ${page.title || 'Trang chưa đặt tên'}\n\n${cleanBody}`;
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
    onRecordRef.current?.({
      actionType: 'export_markdown',
      semanticTarget: `Xuất tệp Markdown ${slug}.md`,
      inputRef: `${slug}.md`,
      beforeState: `Tài liệu "${page.title || 'Trang chưa đặt tên'}"`,
      afterState: `Đã xuất ${slug}.md (${fullMd.length} ký tự)`,
      expectedEffect: 'Tạo và tải tệp Markdown khớp tài liệu hiện tại',
      actualObservedEffect: `Đã xuất tệp ${slug}.md (${fullMd.length} ký tự)`,
      evidenceRef: `export:${slug}.md`,
    });
    onNotify(`Đã xuất tệp ${slug}.md.`);
  };

  const handleExportDocx = async () => {
    try {
      const cleanBody = stripAiContentMarkers(page.content);
      const blob = await buildWordDocxBlob(page.title || 'Trang chưa đặt tên', cleanBody);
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
      a.download = `${slug}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Đã xuất tệp Word ${slug}.docx.`);
    } catch {
      onNotify('Không thể xuất tệp Word (.docx).');
    }
  };

  const handleAddTag = async (rawTag: string) => {
    const next = addDocumentTag(page.tags, rawTag);
    if (next.length === (page.tags?.length ?? 0)) return;
    await onUpdatePage(page.id, { tags: next, updatedAt: Date.now() });
    onNotify(`Đã gắn thẻ #${next[next.length - 1]}.`);
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    const next = removeDocumentTag(page.tags, tagToRemove);
    await onUpdatePage(page.id, { tags: next, updatedAt: Date.now() });
  };

  const handleToggleHighPriority = async (keepMenuOpen = false) => {
    const next = !page.highPriority;
    await onUpdatePage(page.id, { highPriority: next, updatedAt: Date.now() });
    if (!keepMenuOpen) setMoreMenuOpen(false);
    onNotify(
      next
        ? `Đã đánh dấu High-Priority cho “${page.title || 'Trang chưa đặt tên'}”.`
        : `Đã bỏ đánh dấu High-Priority cho “${page.title || 'Trang chưa đặt tên'}”.`,
    );
  };

  const handleAcceptAllSuggestedTags = async () => {
    if (suggestedTagEntries.length === 0) return;
    let next = page.tags ?? [];
    for (const entry of suggestedTagEntries) {
      next = addDocumentTag(next, entry.tag);
    }
    await onUpdatePage(page.id, { tags: next, updatedAt: Date.now() });
    onNotify(`Đã áp dụng ${suggestedTagEntries.length} thẻ đề xuất.`);
  };

  const handleDismissSuggestedTag = (tag: string) => {
    setDismissedTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
  };

  const handleSubmitCustomTag = async () => {
    const val = customTagInput.trim();
    if (!val) {
      setCustomTagOpen(false);
      return;
    }
    await handleAddTag(val);
    setCustomTagInput('');
    setCustomTagOpen(false);
  };

  const handleAcceptAiSegment = async (aiIndex: number) => {
    const next = acceptAiSegmentInContent(page.content, aiIndex);
    if (next === page.content) return;
    await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
    onNotify('Đã chấp nhận đoạn đề xuất của AI thành nội dung chính thức.');
  };

  const handleRemoveAiSegment = async (aiIndex: number) => {
    const next = removeAiSegmentInContent(page.content, aiIndex);
    if (next === page.content) return;
    await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
    onNotify('Đã xóa đoạn đề xuất của AI.');
  };

  const handleAcceptAllAiSegments = async () => {
    const next = acceptAllAiSegmentsInContent(page.content);
    if (next === page.content) return;
    await onUpdatePage(page.id, { content: next, updatedAt: Date.now() });
    setMoreMenuOpen(false);
    onNotify('Đã chấp nhận toàn bộ nội dung do AI đề xuất.');
  };

  let checkboxCounter = 0;

  return (
    <div
      data-focus-mode={focusMode ? 'true' : 'false'}
      className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
      onPaste={handlePaste}
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={(e) => void handleCanvasDrop(e)}
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void embedImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,.xlsx,.xls,.docx,.md,.markdown,.txt,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.yaml,.yml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void ingestDroppedOrSelectedFile(f);
          e.target.value = '';
        }}
      />

      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/90 backdrop-blur-xs">
          <div className="text-center">
            <FileUp className="mx-auto h-7 w-7 text-[var(--text-primary)]" strokeWidth={1.75} />
            <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              Thả tệp vào trang tài liệu
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Hỗ trợ Ảnh, PDF, Excel (.xlsx), Word (.docx), CSV, Markdown và mã nguồn
            </p>
          </div>
        </div>
      )}

      {/* Focus Mode Floating Minimal Exit Bar */}
      {focusMode && (
        <div
          data-testid="focus-mode-bar"
          className="absolute right-4 top-4 z-20 flex items-center gap-1.5 sm:right-6"
        >
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'view' ? 'edit' : 'view'))}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 px-2.5 text-xs font-medium text-[var(--text-secondary)] backdrop-blur-xs transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:min-h-0 md:h-[30px]"
          >
            {mode === 'view' ? (
              <>
                <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Soạn thảo</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Xem</span>
              </>
            )}
          </button>
          {onToggleFocusMode && (
            <button
              type="button"
              data-testid="exit-focus-mode-btn"
              onClick={onToggleFocusMode}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 px-2.5 text-xs font-medium text-[var(--text-primary)] backdrop-blur-xs transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap md:min-h-0 md:h-[30px]"
            >
              <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Thoát Focus Mode</span>
              <kbd className="hidden rounded border border-[var(--border-hairline)] px-1 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                Esc
              </kbd>
            </button>
          )}
        </div>
      )}

      {/* Notion-Calibrated Sticky Topbar: Left Breadcrumb only, Right <= 4 Primary Actions + (...) Menu */}
      {!focusMode && (
      <header
        data-testid="document-sticky-header"
        className="sticky top-0 z-20 flex min-h-[48px] shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-2 backdrop-blur-sm md:h-[44px] md:min-h-0 md:gap-2 md:px-4"
      >
        {/* Left: Mobile drawer button + Desktop expand (if collapsed) + Breadcrumb */}
        <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Mở thanh bên"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>

          {!sidebarOpen && (
            <button
              type="button"
              data-testid="restore-sidebar-btn"
              onClick={onToggleSidebar}
              aria-label="Hiện thanh bên"
              title="Hiện thanh bên"
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
            >
              <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}

          <nav aria-label="Đường dẫn trang" className="flex min-w-0 items-center gap-1.5">
            {project && (
              <>
                <span className="hidden max-w-[140px] truncate sm:inline">{project.name}</span>
                <span aria-hidden="true" className="hidden sm:inline opacity-50">
                  /
                </span>
              </>
            )}
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--text-primary)]">
              <FileText className="hidden h-3.5 w-3.5 shrink-0 opacity-60 sm:block" strokeWidth={1.75} />
              <span className="truncate">{draftTitle || 'Trang chưa đặt tên'}</span>
              {page.readOnlyLocked && (
                <span
                  data-testid="doc-readonly-badge"
                  title="Trang đang khóa Chỉ đọc — AI sẽ tạo bản sao liên kết thay vì ghi đè"
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-400"
                >
                  <Lock className="h-2.5 w-2.5" />
                  <span>Chỉ đọc</span>
                </span>
              )}
              {page.visibility === 'client_shared' && (
                <span
                  data-testid="doc-visibility-badge"
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400"
                >
                  <Globe className="h-2.5 w-2.5" />
                  <span>Chia sẻ KH</span>
                </span>
              )}
            </span>
            {previousPage && onNavigatePreviousPage && (
              <button
                type="button"
                data-testid="doc-back-btn"
                onClick={() => {
                  void flushPendingSave();
                  onNavigatePreviousPage();
                }}
                aria-label={`Quay lại tài liệu trước: ${previousPage.title || 'Trang chưa đặt tên'}`}
                title={`Quay lại tài liệu trước: ${previousPage.title || 'Trang chưa đặt tên'}${pageHistory.length > 1 ? ` (${pageHistory.length} trang trong lịch sử)` : ''}`}
                className="ml-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:h-[26px] md:min-h-0 md:min-w-0"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="hidden sm:inline">Quay lại:</span>
                <span className="hidden max-w-[130px] truncate md:inline">
                  {previousPage.title || 'Tài liệu trước'}
                </span>
              </button>
            )}
          </nav>
        </div>

        {/* Right: Serene Notion-Style Topbar (View/Split/Edit switch · Star · Co-Pilot · ...) */}
        <div className="flex shrink-0 items-center gap-1">
          {/* 1. Streamlined 2-Mode Switch: Trang đọc / Sửa nhanh · Chia đôi (Split) */}
          <div
            role="group"
            aria-label="Chế độ hiển thị tài liệu"
            className="inline-flex items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5"
          >
            <button
              type="button"
              data-testid="mode-quick-edit-btn"
              onClick={() => {
                void flushPendingSave();
                setMode(mode === 'edit' ? 'view' : 'edit');
              }}
              aria-pressed={mode === 'edit'}
              aria-label={mode === 'edit' ? 'Về trang đọc' : 'Sửa nhanh'}
              title={mode === 'edit' ? 'Đang sửa — bấm để về Trang đọc (Ctrl+E)' : 'Trang đọc / Sửa nhanh (Ctrl+E)'}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-[6px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap md:h-[26px] md:min-h-0 ${
                mode !== 'split'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {mode === 'edit' ? (
                <>
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Đọc trang</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden sm:inline">Sửa nhanh</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="mode-split-btn"
              onClick={() => {
                void flushPendingSave();
                setMode(mode === 'split' ? 'view' : 'split');
              }}
              aria-pressed={mode === 'split'}
              title="Chia đôi: Soạn Markdown + Xem trực tiếp song song"
              className={`hidden h-[26px] items-center gap-1 rounded-[6px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap md:inline-flex ${
                mode === 'split'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Chia đôi</span>
            </button>
          </div>

          {/* 2. Ghi chú sửa (Inline Comment) */}
          <button
            type="button"
            data-testid="doc-add-comment-btn"
            onClick={() => {
              const sel = window.getSelection?.()?.toString()?.trim() ?? '';
              if (sel) setCommentExcerptDraft(sel.slice(0, 140));
              setCommentsOpen((v) => !v);
            }}
            aria-label="Ghi chú sửa trên văn bản"
            title="Bôi đen đoạn văn & thêm Ghi chú sửa → AI Fix All Comments"
            className={`hidden h-[30px] items-center justify-center gap-1 rounded-[8px] px-2 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] md:inline-flex ${
              commentsOpen || (page.inlineComments ?? []).filter((c) => !c.resolved).length > 0
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={1.75} />
            {(page.inlineComments ?? []).filter((c) => !c.resolved).length > 0 && (
              <span className="font-mono text-[10.5px] tabular-nums">
                {(page.inlineComments ?? []).filter((c) => !c.resolved).length}
              </span>
            )}
          </button>

          {/* 2b. Yêu thích (Star) */}
          <button
            type="button"
            onClick={() => onUpdatePage(page.id, { pinned: !page.pinned })}
            aria-label={page.pinned ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
            title={page.pinned ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
            className={`hidden h-[30px] w-[30px] items-center justify-center rounded-[8px] transition-colors hover:bg-[var(--bg-hover)] md:flex ${
              page.pinned ? 'text-amber-400' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Star
              className={`h-4 w-4 ${page.pinned ? 'fill-current' : ''}`}
              strokeWidth={1.75}
            />
          </button>

          {/* 3. Mở / Đóng AI Co-Pilot (Desktop; Mobile uses Bottom Tab Bar 'Hỏi AI') */}
          <button
            type="button"
            data-testid="topbar-copilot-btn"
            onClick={onToggleCopilot}
            aria-label={copilotOpen ? 'Đóng AI Co-Pilot' : 'Mở AI Co-Pilot'}
            title={copilotOpen ? 'Đóng AI Co-Pilot' : 'Mở AI Co-Pilot'}
            className={`hidden h-[30px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap md:inline-flex ${
              copilotOpen
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {copilotOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>AI Co-Pilot</span>
          </button>

          {/* All Secondary Page Tools tucked neatly inside (...) */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-expanded={moreMenuOpen}
              aria-label="Tùy chọn trang"
              title="Tùy chọn trang"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:min-w-0 md:h-[30px] md:w-[30px]"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />
            </button>

            {moreMenuOpen && (
              <div
                className="absolute right-0 top-full z-30 mt-1.5 w-60 max-h-[80vh] overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
                style={{ boxShadow: 'var(--shadow-popover)' }}
                role="menu"
              >
                <div className="px-2.5 py-1 text-[10px] text-[var(--text-muted)] tabular-nums">
                  Cập nhật {formatViDateTime(page.updatedAt)} · {docAnalytics.wordCount} từ · {docAnalytics.readingTimeLabel}
                  {scrollProgressPct > 0 ? ` · ${scrollProgressPct}%` : ''}
                </div>
                <div className="my-1 border-t border-[var(--border-hairline)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setFindBarOpen(true);
                    requestAnimationFrame(() => findInputRef.current?.focus());
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Tìm trong trang</span>
                  </span>
                  <kbd className="font-mono text-[10px] text-[var(--text-muted)]">Ctrl+F</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setTagsPanelOpen((v) => !v);
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    <Tag className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Quản lý thẻ tài liệu</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {(page.tags ?? []).length}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={toggleFullWidth}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    {fullWidth ? (
                      <Minimize2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    )}
                    <span>Toàn chiều rộng</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {fullWidth ? 'Bật' : 'Tắt'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={Boolean(page.highPriority)}
                  data-testid="menu-high-priority"
                  onClick={() => void handleToggleHighPriority(true)}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    <Flag
                      className={`h-3.5 w-3.5 ${
                        page.highPriority
                          ? 'fill-red-500 text-red-500'
                          : 'text-[var(--text-secondary)]'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span>Ưu tiên cao (High-Priority)</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border transition-colors ${
                      page.highPriority
                        ? 'border-red-500 bg-red-500'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <span
                      className={`block h-3 w-3 rounded-full transition-transform ${
                        page.highPriority
                          ? 'translate-x-[15px] bg-white'
                          : 'translate-x-[2px] bg-[var(--text-muted)]'
                      }`}
                    />
                  </span>
                </button>

                {/* V5 Read-Only Preservation Lock & Page Visibility */}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={Boolean(page.readOnlyLocked)}
                  data-testid="menu-readonly-lock"
                  onClick={() => {
                    const nextLocked = !page.readOnlyLocked;
                    void onUpdatePage(page.id, { readOnlyLocked: nextLocked, updatedAt: Date.now() });
                    onNotify(
                      nextLocked
                        ? 'Đã khóa Chỉ đọc trang gốc — AI sẽ chỉ tạo bản sao liên kết.'
                        : 'Đã mở khóa chỉnh sửa cho trang này.',
                    );
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    {page.readOnlyLocked ? (
                      <Lock className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.75} />
                    ) : (
                      <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    )}
                    <span>Bảo vệ gốc (Chỉ đọc)</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {page.readOnlyLocked ? 'Đang khóa' : 'Mở'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-visibility-toggle"
                  onClick={() => {
                    const nextVis =
                      page.visibility === 'client_shared' ? 'internal' : 'client_shared';
                    void onUpdatePage(page.id, { visibility: nextVis, updatedAt: Date.now() });
                    onNotify(
                      nextVis === 'client_shared'
                        ? 'Đã chuyển trang sang quyền Chia sẻ khách hàng.'
                        : 'Đã chuyển trang về Nội bộ.',
                    );
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-1.5"
                >
                  <span className="inline-flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Quyền trang</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {page.visibility === 'client_shared' ? 'Chia sẻ KH' : 'Nội bộ'}
                  </span>
                </button>

                {onToggleFocusMode && (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={focusMode}
                    data-testid="menu-focus-mode"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setHistoryOpen(false);
                      onToggleFocusMode();
                    }}
                    className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Focus className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                      <span>Focus Mode</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border transition-colors ${
                        focusMode
                          ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span
                        className={`block h-3 w-3 rounded-full transition-transform ${
                          focusMode
                            ? 'translate-x-[15px] bg-[var(--btn-primary-fg)]'
                            : 'translate-x-[2px] bg-[var(--text-muted)]'
                        }`}
                      />
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={tocEnabled}
                  data-testid="menu-toc-toggle"
                  aria-label="Hiện hoặc ẩn mục lục tài liệu"
                  onClick={() => {
                    if (window.innerWidth < 1024) {
                      setMoreMenuOpen(false);
                      setMobileTocOpen(true);
                    } else {
                      toggleTocEnabled(true);
                    }
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <ListTree className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Mục lục</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {effectiveHeadings.length}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border transition-colors ${
                        tocEnabled
                          ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span
                        className={`block h-3 w-3 rounded-full transition-transform ${
                          tocEnabled
                            ? 'translate-x-[15px] bg-[var(--btn-primary-fg)]'
                            : 'translate-x-[2px] bg-[var(--text-muted)]'
                        }`}
                      />
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={highlightAiContent}
                  data-testid="menu-ai-highlight"
                  onClick={() => toggleHighlightAiContent(true)}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <Highlighter className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Nổi bật nội dung AI</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    {aiSegmentsCount > 0 && (
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {aiSegmentsCount}
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border transition-colors ${
                        highlightAiContent
                          ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span
                        className={`block h-3 w-3 rounded-full transition-transform ${
                          highlightAiContent
                            ? 'translate-x-[15px] bg-[var(--btn-primary-fg)]'
                            : 'translate-x-[2px] bg-[var(--text-muted)]'
                        }`}
                      />
                    </span>
                  </span>
                </button>

                {aiSegmentsCount > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menu-accept-all-ai"
                    onClick={() => void handleAcceptAllAiSegments()}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                  >
                    <Check className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Chấp nhận tất cả đề xuất AI</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={analyticsOpen}
                  data-testid="menu-analytics"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setHistoryOpen(false);
                    setAnalyticsOpen((v) => !v);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <BarChart3 className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Analytics tài liệu</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {docAnalytics.wordCount} từ
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setAnalyticsOpen(false);
                    setHistoryOpen((v) => !v);
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Lịch sử phiên bản ({page.versions.length})</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleSaveRevision()}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <Save className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Lưu mốc lịch sử</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void onUpdatePage(page.id, { pinned: !page.pinned });
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] sm:hidden"
                >
                  <Star className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>{page.pinned ? 'Bỏ Yêu thích' : 'Thêm vào Yêu thích'}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleExportMd();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Xuất tệp Markdown (.md)</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleExportDocx();
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0 md:py-2"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                  <span>Xuất tệp Word (.docx)</span>
                </button>

                {onDeletePage && (
                  <>
                    <div className="my-1 border-t border-[var(--border-hairline)]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onDeletePage(page);
                      }}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-red-400 hover:bg-red-500/10 md:min-h-0 md:py-2"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Xóa trang này</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      )}

      {/* Reading ProgressBar tucked directly beneath the topbar */}
      <ProgressBar
        scrollContainerRef={scrollContainerRef}
        recalcKey={`${page.id}:${mode}:${draftContent.length}:${focusMode}:${fullWidth}`}
        onProgressChange={setScrollProgressPct}
      />

      {/* V5 Inline Highlight Comments & AI Fix All Comments Panel */}
      {commentsOpen && (
        <div
          data-testid="doc-inline-comments-panel"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/80 px-4 py-3 text-xs md:px-6"
        >
          <div className="mx-auto max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)]">
                Ghi chú sửa trên văn bản ({(page.inlineComments ?? []).filter((c) => !c.resolved).length} mở)
              </span>
              <div className="flex items-center gap-2">
                {(page.inlineComments ?? []).some((c) => !c.resolved) && (
                  <button
                    type="button"
                    data-testid="doc-ai-fix-comments-btn"
                    onClick={async () => {
                      const openComments = (page.inlineComments ?? []).filter((c) => !c.resolved);
                      if (openComments.length === 0) return;
                      const nextVersions = createRevisionSnapshot(
                        { ...page, title: draftTitle, content: draftContent },
                        'Trước khi AI Sửa theo Ghi chú',
                      );
                      await onUpdatePage(page.id, { versions: nextVersions });
                      const listText = openComments
                        .map(
                          (c, i) =>
                            `${i + 1}. Đoạn "${c.selectedText}" → Yêu cầu sửa: ${c.comment}`,
                        )
                        .join('\n');
                      onAskCopilotWithPrompt(
                        `Hãy áp dụng chính xác tất cả các ghi chú sửa sau cho tài liệu "${draftTitle || 'hiện tại'}" và giữ nguyên cấu trúc các phần khác:\n${listText}`,
                      );
                      onNotify('Đã lưu mốc Undo và gửi toàn bộ Ghi chú sửa cho AI Co-Pilot.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-[11.5px] font-medium text-white"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>AI Sửa theo Ghi chú</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCommentsOpen(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                data-testid="doc-comment-excerpt-input"
                value={commentExcerptDraft}
                onChange={(e) => setCommentExcerptDraft(e.target.value)}
                placeholder="Đoạn văn bản đã bôi đen (hoặc gõ từ khóa đoạn cần sửa)..."
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs sm:col-span-5"
              />
              <input
                type="text"
                data-testid="doc-comment-note-input"
                value={commentNoteDraft}
                onChange={(e) => setCommentNoteDraft(e.target.value)}
                placeholder="Ghi chú yêu cầu AI sửa đoạn này..."
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs sm:col-span-5"
              />
              <button
                type="button"
                data-testid="doc-comment-save-btn"
                onClick={async () => {
                  if (!commentNoteDraft.trim()) return;
                  const nextItem = {
                    id: `cmt_${Date.now().toString(36)}`,
                    selectedText: commentExcerptDraft.trim() || 'Toàn đoạn liên quan',
                    comment: commentNoteDraft.trim(),
                    resolved: false,
                    createdAt: Date.now(),
                  };
                  await onUpdatePage(page.id, {
                    inlineComments: [...(page.inlineComments ?? []), nextItem],
                    updatedAt: Date.now(),
                  });
                  const ownerLearning = extractOwnerLearningCandidate({
                    source: 'inline_comment',
                    ownerAction: nextItem.comment,
                    contextTitle: `${page.title || 'Tài liệu'} · "${nextItem.selectedText.slice(0, 60)}"`,
                  });
                  await db.knowledge_queue.put({
                    id: ownerLearning.id,
                    title: ownerLearning.title,
                    content: ownerLearning.content,
                    sourceSessionId: page.id,
                    status: 'pending',
                    createdAt: Date.now(),
                  });
                  setCommentExcerptDraft('');
                  setCommentNoteDraft('');
                  onNotify('Đã thêm ghi chú sửa & ghi nhận bài học Owner-Experience vào Hàng chờ Tri thức.');
                }}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-active)] px-3 py-1.5 font-medium text-[var(--text-primary)] sm:col-span-2"
              >
                + Thêm
              </button>
            </div>

            {(page.inlineComments ?? []).length > 0 && (
              <div className="space-y-1.5">
                {(page.inlineComments ?? []).map((cmt) => (
                  <div
                    key={cmt.id}
                    className={`flex items-start justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 ${
                      cmt.resolved ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] text-[var(--accent-primary)]">
                        “{cmt.selectedText}”
                      </span>
                      <span className="mx-1.5 text-[var(--text-muted)]">→</span>
                      <span className="text-[var(--text-primary)]">{cmt.comment}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdatePage(page.id, {
                            inlineComments: (page.inlineComments ?? []).map((c) =>
                              c.id === cmt.id ? { ...c, resolved: !c.resolved } : c,
                            ),
                          })
                        }
                        className="rounded px-1.5 py-0.5 text-[11px] text-emerald-500 hover:bg-[var(--bg-hover)]"
                      >
                        {cmt.resolved ? 'Mở lại' : 'Xong'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdatePage(page.id, {
                            inlineComments: (page.inlineComments ?? []).filter(
                              (c) => c.id !== cmt.id,
                            ),
                          })
                        }
                        aria-label="Xóa ghi chú"
                        className="rounded p-0.5 text-[var(--text-muted)] hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* External Edit Conflict Banner (Non-Destructive) */}
      {externalConflict && (
        <div
          role="alert"
          data-testid="external-conflict-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs text-[var(--text-primary)] md:px-6"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.75} />
            <span>Trang này vừa có bản cập nhật mới từ Cloud hoặc AI trong khi bạn đang gõ dở.</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExternalConflict(null)}
              className="rounded-md border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-hover)]"
            >
              Giữ bản đang gõ
            </button>
            <button
              type="button"
              onClick={() => {
                dirtyTitleRef.current = false;
                dirtyContentRef.current = false;
                lastSavedTitleRef.current = externalConflict.remoteTitle;
                lastSavedContentRef.current = externalConflict.remoteContent;
                setDraftTitle(externalConflict.remoteTitle);
                setDraftContent(externalConflict.remoteContent);
                setExternalConflict(null);
                onNotify('Đã áp dụng bản cập nhật mới nhất.');
              }}
              className="rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--btn-primary-fg)]"
            >
              Áp dụng bản mới
            </button>
          </div>
        </div>
      )}

      {/* Inline Find-in-Page Bar (Ctrl+F) */}
      {findBarOpen && (
        <div
          data-testid="doc-find-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs md:px-6"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setFindMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToFindMatch(e.shiftKey ? findMatchIdx - 1 : findMatchIdx + 1);
                } else if (e.key === 'Escape') {
                  setFindBarOpen(false);
                }
              }}
              placeholder="Tìm từ khóa trong tài liệu…"
              aria-label="Tìm trong tài liệu"
              className="w-full max-w-xs rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {findQuery.trim()
                ? `${findMatches.length > 0 ? findMatchIdx + 1 : 0}/${findMatches.length}`
                : '0 kết quả'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => jumpToFindMatch(findMatchIdx - 1)}
              className="rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={findMatches.length === 0}
              onClick={() => jumpToFindMatch(findMatchIdx + 1)}
              className="rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              Tiếp
            </button>
            <button
              type="button"
              onClick={() => setFindBarOpen(false)}
              aria-label="Đóng thanh tìm kiếm"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Quiet Compact Edit Formatting Strip (shown ONLY in Edit / Split mode) */}
      {!focusMode && (mode === 'edit' || mode === 'split') && (
        <div
          data-testid="edit-rich-toolbar"
          data-undo-tick={undoRedoTick}
          className="flex items-center justify-between gap-2 overflow-x-auto whitespace-nowrap border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 px-4 py-1 md:px-6"
        >
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={applyUndo}
              disabled={undoStackRef.current.length === 0}
              title="Hoàn tác (Ctrl+Z)"
              aria-label="Hoàn tác"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={applyRedo}
              disabled={redoStackRef.current.length === 0}
              title="Làm lại (Ctrl+Shift+Z)"
              aria-label="Làm lại"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <span className="mx-1 h-3.5 w-px bg-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => wrapEditorSelection('**', '**', 'chữ đậm')}
              title="In đậm (Ctrl+B)"
              aria-label="In đậm"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => wrapEditorSelection('*', '*', 'chữ nghiêng')}
              title="In nghiêng (Ctrl+I)"
              aria-label="In nghiêng"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => wrapEditorSelection('[', '](https://)', 'liên kết')}
              title="Chèn liên kết (Ctrl+Shift+L)"
              aria-label="Chèn liên kết"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('\n- Mục mới\n')}
              title="Danh sách gạch đầu dòng"
              aria-label="Chèn danh sách"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => insertSnippet('\n- [ ] Việc cần làm\n')}
              title="Chèn Checklist"
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Checklist</span>
            </button>
            <button
              type="button"
              onClick={() =>
                insertSnippet(
                  '\n```mermaid\nflowchart LR\n  A[Đầu vào] --> B[Xử lý]\n  B --> C[Kiểm chứng]\n```\n',
                )
              }
              title="Chèn Sơ đồ Mermaid"
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Sơ đồ</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Nhập PDF, CSV, Word, Excel hoặc mã nguồn"
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Nhập tệp</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFindBarOpen((v) => !v);
                requestAnimationFrame(() => findInputRef.current?.focus());
              }}
              title="Tìm trong trang (Ctrl+F)"
              aria-label="Tìm trong trang"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            {aiSegmentsCount > 0 && (
              <button
                type="button"
                data-testid="clean-ai-tags-btn"
                onClick={() => void handleAcceptAllAiSegments()}
                title="Gỡ toàn bộ thẻ đánh dấu AI và giữ nguyên văn bản sạch"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[6px] px-2 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Eraser className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Dọn thẻ AI ({aiSegmentsCount})</span>
              </button>
            )}
          </div>
          <span className="hidden shrink-0 text-[11px] text-[var(--text-muted)] xl:inline">
            Gõ <kbd className="rounded border border-[var(--border-hairline)] px-1 font-mono">/</kbd> để chèn khối
          </span>
        </div>
      )}

      {embedModalOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 md:px-6">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            type="url"
            value={embedUrlInput}
            onChange={(e) => setEmbedUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleInsertEmbedUrl();
              } else if (e.key === 'Escape') {
                setEmbedModalOpen(false);
              }
            }}
            placeholder="Dán liên kết YouTube hoặc URL trang web để nhúng…"
            aria-label="URL cần nhúng"
            className="min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleInsertEmbedUrl()}
            className="rounded-[8px] bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
          >
            Chèn vào trang
          </button>
          <button
            type="button"
            onClick={() => setEmbedModalOpen(false)}
            aria-label="Đóng khung nhúng"
            className="flex h-7 w-7 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Spacious Notion-Style Document Scroll Area + Flexible Resizable Right TableOfContents */}
      <div
        ref={scrollContainerRef}
        data-testid="document-scroll-container"
        className={`min-h-0 flex-1 overflow-y-auto transition-[padding] duration-200 ${
          focusMode
            ? 'px-6 py-16 sm:px-14 md:px-20 lg:px-28 lg:py-20'
            : 'px-4 py-6 pb-24 sm:px-8 md:py-8 md:pb-10 lg:px-10'
        }`}
      >
        <div
          className={`mx-auto flex w-full items-start justify-center gap-6 xl:gap-8 ${
            focusMode
              ? 'max-w-[760px]'
              : fullWidth
                ? 'max-w-none'
                : tocEnabled && (!copilotOpen || manualTocWithCopilot) && !historyOpen && !analyticsOpen
                  ? 'max-w-[1260px]'
                  : 'max-w-[960px]'
          }`}
        >
          <div
            ref={docContainerRef}
            data-doc-container="true"
            className={`min-w-0 flex-1 transition-[max-width] duration-200 ${
              focusMode ? 'max-w-[760px]' : fullWidth ? 'max-w-none' : 'max-w-[920px]'
            }`}
          >
          {/* Real Semantic <h1> Notion-Calibrated Clean Bold Title */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h1
              data-doc-title="true"
              className={`font-editorial m-0 min-w-0 flex-1 scroll-mt-6 break-words font-bold leading-[1.18] tracking-[-0.028em] text-[var(--text-primary)] transition-[font-size] duration-200 ${
                focusMode ? 'text-[34px] md:text-[42px]' : 'text-[30px] md:text-[36px]'
              }`}
            >
              {mode === 'edit' || mode === 'split' ? (
                <input
                  ref={titleInputRef}
                  type="text"
                  value={draftTitle}
                  onChange={(e) => {
                    dirtyTitleRef.current = true;
                    setDraftTitle(e.target.value);
                  }}
                  onCompositionStart={() => {
                    isComposingRef.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    isComposingRef.current = false;
                    dirtyTitleRef.current = true;
                    setDraftTitle(e.currentTarget.value);
                  }}
                  onBlur={() => void flushPendingSave()}
                  placeholder="Tiêu đề trang…"
                  aria-label="Tiêu đề tài liệu"
                  className="w-full border-0 bg-transparent text-[inherit] font-[inherit] leading-[inherit] tracking-[inherit] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none"
                />
              ) : (
                <span
                  onClick={() => {
                    setMode('edit');
                    requestAnimationFrame(() => titleInputRef.current?.focus());
                  }}
                  title="Nhấn để sửa tiêu đề"
                  className={`block cursor-text ${
                    draftTitle.trim() ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {draftTitle.trim() || 'Tiêu đề trang…'}
                </span>
              )}
            </h1>

            {(saveStatus !== 'idle' || mode !== 'view') && (
              <span
                role="status"
                aria-live="polite"
                data-testid="doc-save-status"
                className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap"
              >
                {saveStatus === 'saving' ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-rust)]" strokeWidth={1.75} />
                    <span className="text-[var(--accent-rust)]">Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={2} />
                    <span className="text-[var(--accent-primary)]">Đã lưu</span>
                  </>
                )}
              </span>
            )}
          </div>

          {/* Discreet Active Tags ONLY if applied or explicitly opened from "..." menu (Notion AI calm canvas) */}
          {!focusMode && ((page.tags ?? []).length > 0 || tagsPanelOpen || page.highPriority) && (
            <div
              data-testid="document-tags-bar"
              className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs"
            >
              {page.highPriority && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400">
                  <Flag className="h-3 w-3 fill-red-500 text-red-500" strokeWidth={1.75} />
                  <span>Ưu tiên cao</span>
                </span>
              )}

              {(page.tags ?? []).map((tag) => (
                <span
                  key={tag}
                  data-testid="applied-tag-btn"
                  className="inline-flex min-h-[38px] items-center overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap md:min-h-[24px] md:text-[11px]"
                >
                  <button
                    type="button"
                    data-testid="applied-tag-filter-btn"
                    onClick={() => onFilterByTag?.(tag)}
                    title={`Lọc tài liệu theo thẻ #${tag}`}
                    className="inline-flex min-h-[38px] items-center pl-3 pr-1.5 py-1.5 hover:text-[var(--text-primary)] md:min-h-[24px] md:pl-2 md:pr-1 md:py-0.5"
                  >
                    <span>#{tag}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="applied-tag-remove-btn"
                    aria-label={`Gỡ thẻ ${tag}`}
                    onClick={() => void handleRemoveTag(tag)}
                    className="inline-flex min-h-[38px] min-w-[36px] items-center justify-center px-2 py-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-[24px] md:min-w-0 md:px-1 md:py-0.5 md:hover:bg-transparent"
                  >
                    <X className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                  </button>
                </span>
              ))}

              {tagsPanelOpen && (
                <>
                  {customTagOpen ? (
                    <input
                      type="text"
                      autoFocus
                      value={customTagInput}
                      onChange={(e) => setCustomTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSubmitCustomTag();
                        } else if (e.key === 'Escape') {
                          setCustomTagInput('');
                          setCustomTagOpen(false);
                        }
                      }}
                      onBlur={() => void handleSubmitCustomTag()}
                      placeholder="Nhập thẻ mới…"
                      aria-label="Nhập tên thẻ mới"
                      className="min-h-[38px] w-36 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none md:h-[24px] md:min-h-0 md:w-32 md:px-2 md:text-[11px]"
                    />
                  ) : (
                    <button
                      type="button"
                      data-testid="add-custom-tag-btn"
                      onClick={() => setCustomTagOpen(true)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-md px-3 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:h-[24px] md:min-h-0 md:px-2 md:text-[11px]"
                    >
                      <Plus className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                      <span>Thêm thẻ</span>
                    </button>
                  )}

                  {suggestedTagEntries.map((entry) => (
                    <span
                      key={entry.tag}
                      className="inline-flex min-h-[38px] items-center overflow-hidden rounded-md border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)] whitespace-nowrap md:h-[24px] md:min-h-0 md:text-[11px]"
                    >
                      <button
                        type="button"
                        data-testid="suggested-tag-btn"
                        onClick={() => void handleAddTag(entry.tag)}
                        title={`${entry.reason} — Nhấn để gắn thẻ #${entry.tag}`}
                        className="inline-flex min-h-[38px] items-center gap-1 pl-3 pr-1.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-full md:min-h-0 md:pl-2 md:pr-1"
                      >
                        <Plus className="h-3 w-3 md:h-2.5 md:w-2.5" strokeWidth={2} />
                        <span>{entry.tag}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="dismiss-suggested-tag-btn"
                        aria-label={`Bỏ qua gợi ý thẻ ${entry.tag}`}
                        onClick={() => handleDismissSuggestedTag(entry.tag)}
                        className="inline-flex min-h-[38px] min-w-[36px] items-center justify-center px-2 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-full md:min-h-0 md:min-w-0 md:px-1"
                      >
                        <X className="h-3.5 w-3.5 md:h-2.5 md:w-2.5" strokeWidth={1.75} />
                      </button>
                    </span>
                  ))}

                  {suggestedTagEntries.length >= 2 && (
                    <button
                      type="button"
                      data-testid="apply-all-suggested-tags-btn"
                      onClick={() => void handleAcceptAllSuggestedTags()}
                      className="inline-flex min-h-[38px] items-center rounded-md px-2.5 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] hover:underline whitespace-nowrap md:min-h-0 md:px-1 md:text-[11px] md:hover:bg-transparent"
                    >
                      Áp dụng hết
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTagsPanelOpen(false)}
                    className="ml-auto inline-flex min-h-[38px] items-center rounded-md px-2.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:px-1 md:text-[11px] md:hover:bg-transparent"
                  >
                    Xong
                  </button>
                </>
              )}
            </div>
          )}

          <div className={`${focusMode ? 'my-7' : 'my-5'} border-t border-[var(--border-hairline)]`} />

          {/* Document Body: View / Split Live Preview / Edit */}
          <div className={mode === 'split' ? 'grid grid-cols-1 gap-6 lg:grid-cols-2' : ''}>
          {(mode === 'edit' || mode === 'split') && (
            <div className="relative">
              {!focusMode && aiSegmentsCount > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--ai-highlight-border)] bg-[var(--ai-highlight-bg)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--ai-highlight-label)]" strokeWidth={1.75} />
                    <span>
                      Đang có <strong className="font-semibold text-[var(--text-primary)]">{aiSegmentsCount}</strong> đoạn AI đề xuất.
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleAcceptAllAiSegments()}
                    className="inline-flex min-h-[38px] items-center rounded-[6px] px-3 py-1 text-xs font-medium text-[var(--ai-highlight-label)] hover:bg-[var(--bg-hover)] md:min-h-0 md:px-2 md:py-0.5"
                  >
                    Dọn thẻ AI
                  </button>
                </div>
              )}
              <textarea
                ref={textareaRef}
                value={draftContent}
                onChange={handleEditorChange}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  dirtyContentRef.current = true;
                  setDraftContent(e.currentTarget.value);
                }}
                onKeyDown={handleEditorKeyDown}
                onBlur={() => void flushPendingSave()}
                placeholder="Gõ / để chèn khối hoặc gọi AI, kéo thả Ảnh / PDF / CSV / mã nguồn, hoặc viết Markdown & sơ đồ Mermaid trực tiếp…"
                aria-label="Nội dung tài liệu Markdown"
                className={`min-h-[520px] w-full resize-none border-0 bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:outline-none ${
                  focusMode
                    ? 'text-[17px] leading-[1.8] md:text-[18px]'
                    : 'text-[15.5px] leading-[1.68]'
                }`}
              />

              {/* Caret-positioned 2-Tier Notion Slash Command Menu (/) */}
              {slashState.open && orderedSlashItems.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Trình đơn lệnh gạch chéo"
                  style={{ top: `${slashState.topPx}px`, boxShadow: 'var(--shadow-popover)' }}
                  className="absolute left-0 z-30 max-h-[320px] w-full max-w-sm overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5"
                >
                  {aiSlashItems.length > 0 && (
                    <div className="mb-1">
                      <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        Gợi ý AI
                      </div>
                      {aiSlashItems.map((item) => {
                        const idx = orderedSlashItems.findIndex((x) => x.id === item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={idx === slashIndex}
                            onMouseEnter={() => setSlashIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              item.run();
                            }}
                            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left transition-colors md:min-h-0 ${
                              idx === slashIndex
                                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                              {item.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                                {item.label}
                              </div>
                              <div className="truncate text-[11px] text-[var(--text-muted)]">
                                {item.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {aiSlashItems.length > 0 && basicSlashItems.length > 0 && (
                    <div className="my-1.5 border-t border-[var(--border-hairline)]" />
                  )}

                  {basicSlashItems.length > 0 && (
                    <div>
                      <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        Khối cơ bản
                      </div>
                      {basicSlashItems.map((item) => {
                        const idx = orderedSlashItems.findIndex((x) => x.id === item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={idx === slashIndex}
                            onMouseEnter={() => setSlashIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              item.run();
                            }}
                            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left transition-colors md:min-h-0 ${
                              idx === slashIndex
                                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                              {item.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                                {item.label}
                              </div>
                              <div className="truncate text-[11px] text-[var(--text-muted)]">
                                {item.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-1 flex items-center justify-between border-t border-[var(--border-hairline)] px-2.5 pt-1.5 pb-0.5 text-[10px] text-[var(--text-muted)]">
                    <span>↑↓ Chọn · Enter Chèn</span>
                    <span>Esc Đóng</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {(mode === 'view' || mode === 'split') && (
            <div
              data-testid="document-prose-body"
              className={`ron-doc-prose min-h-[320px] ${
                mode === 'split'
                  ? 'rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-5'
                  : ''
              } ${focusMode ? 'ron-doc-focus' : ''}`}
              onDoubleClick={() => {
                if (mode === 'view') setMode('edit');
              }}
              title={mode === 'view' ? 'Nhấp đúp để chỉnh sửa nhanh' : undefined}
            >
              {draftContent.trim().length === 0 ? (
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="text-[15px] text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  Trang trống — nhấn vào đây để bắt đầu viết hoặc gõ / để mở lệnh khối…
                </button>
              ) : (
                (() => {
                  let headingCounter = 0;
                  const nextHeadingMeta = () => mdBodyHeadings[headingCounter++];
                  const markdownComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
                    h1({ children, ...props }) {
                      const meta = nextHeadingMeta();
                      return (
                        <h1
                          id={meta?.id}
                          data-toc-id={meta?.id}
                          className="scroll-mt-6"
                          {...props}
                        >
                          {children}
                        </h1>
                      );
                    },
                    h2({ children, ...props }) {
                      const meta = nextHeadingMeta();
                      return (
                        <h2
                          id={meta?.id}
                          data-toc-id={meta?.id}
                          className="scroll-mt-6"
                          {...props}
                        >
                          {children}
                        </h2>
                      );
                    },
                    h3({ children, ...props }) {
                      const meta = nextHeadingMeta();
                      return (
                        <h3
                          id={meta?.id}
                          data-toc-id={meta?.id}
                          className="scroll-mt-6"
                          {...props}
                        >
                          {children}
                        </h3>
                      );
                    },
                    input({ type, checked }) {
                      if (type !== 'checkbox') return null;
                      const currentIdx = checkboxCounter++;
                      return (
                        <label className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center -ml-2 md:ml-0 md:min-h-[26px] md:min-w-[26px] md:mr-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(checked)}
                            onChange={() => {
                              const baseMd = draftContentRef.current;
                              const nextMd = toggleChecklistItemSafely(baseMd, currentIdx);
                              pushUndoSnapshot(baseMd);
                              dirtyContentRef.current = false;
                              lastSavedContentRef.current = nextMd;
                              setDraftContent(nextMd);
                              void onUpdatePage(page.id, {
                                content: nextMd,
                                updatedAt: Date.now(),
                              });
                              onRecordRef.current?.({
                                actionType: 'toggle_checklist_item',
                                semanticTarget: `Đánh dấu mục checklist #${currentIdx + 1}`,
                                inputRef: String(currentIdx),
                                beforeState: checked ? '[x]' : '[ ]',
                                afterState: checked ? '[ ]' : '[x]',
                                expectedEffect: `Cập nhật trạng thái mục checklist #${currentIdx + 1}`,
                                actualObservedEffect: `Mục #${currentIdx + 1} chuyển sang ${checked ? '[ ]' : '[x]'}`,
                                evidenceRef: `page:${page.id}#check-${currentIdx}`,
                              });
                            }}
                            className="h-[18px] w-[18px] cursor-pointer rounded accent-[var(--text-primary)] md:h-4 md:w-4"
                          />
                        </label>
                      );
                    },
                    li({ className, children, ...props }) {
                      const isTask = className?.includes('task-list-item');
                      return (
                        <li
                          className={
                            isTask
                              ? 'list-none -ml-5 flex items-center gap-0.5 leading-[1.6]'
                              : undefined
                          }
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
                    blockquote({ children }) {
                      const flatText = React.Children.toArray(children)
                        .map((child) => {
                          if (typeof child === 'string') return child;
                          if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
                            const inner = child.props.children;
                            if (typeof inner === 'string') return inner;
                            if (Array.isArray(inner)) {
                              return inner
                                .map((c) => (typeof c === 'string' ? c : ''))
                                .join('');
                            }
                          }
                          return '';
                        })
                        .join(' ')
                        .trim();

                      const calloutMatch = flatText.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]/i);
                      if (calloutMatch) {
                        const kind = calloutMatch[1].toUpperCase();
                        const Icon =
                          kind === 'WARNING'
                            ? AlertTriangle
                            : kind === 'TIP'
                              ? Lightbulb
                              : Info;
                        const label =
                          kind === 'WARNING'
                            ? 'Lưu ý quan trọng'
                            : kind === 'TIP'
                              ? 'Gợi ý'
                              : kind === 'IMPORTANT'
                                ? 'Điểm cốt lõi'
                                : 'Ghi chú';
                        const cleanedBody = flatText.replace(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*/i, '');
                        return (
                          <div className="my-4 flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3.5 text-[15px] leading-relaxed text-[var(--text-primary)]">
                            <Icon
                              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                              strokeWidth={1.75}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="mb-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                                {label}
                              </div>
                              <p className="!my-0 text-[15px] leading-relaxed text-[var(--text-primary)]">
                                {cleanedBody || children}
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return <blockquote>{children}</blockquote>;
                    },
                    a({ href, children, ...props }) {
                      const url = href || '';
                      const ytMatch = url.match(
                        /(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
                      );
                      const childText = String(children ?? '').trim();
                      if (ytMatch && (childText === url || childText.startsWith('http'))) {
                        return (
                          <div className="my-4 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)]">
                            <div className="aspect-video w-full">
                              <iframe
                                src={`https://www.youtube.com/embed/${ytMatch[1]}`}
                                title="Video nhúng YouTube"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                className="h-full w-full border-0"
                              />
                            </div>
                          </div>
                        );
                      }
                      return (
                        <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
                          {children}
                        </a>
                      );
                    },
                    code({ className, children, ...props }) {
                      const match = /language-([a-zA-Z0-9_-]+)/.exec(className || '');
                      const lang = (match?.[1] || '').toLowerCase();
                      const text = String(children).replace(/\n$/, '');
                      const isBlock = Boolean(match) || text.includes('\n');
                      if (
                        isBlock &&
                        (lang === 'mermaid' ||
                          lang === 'diagram' ||
                          lang === 'ascii' ||
                          lang === 'flow' ||
                          lang === 'chart')
                      ) {
                        return <DiagramBlock language={lang} code={text} />;
                      }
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
                                className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
                  };

                  return authorshipSegments.map((seg, segIdx) => {
                    if (seg.source === 'ai' && highlightAiContent) {
                      return (
                        <section
                          key={`ai-${seg.aiIndex}-${segIdx}`}
                          data-testid="ai-authored-block"
                          data-ai-segment-index={seg.aiIndex}
                          aria-label="Nội dung do AI đề xuất"
                          onDoubleClick={(e) => e.stopPropagation()}
                          className="my-5 rounded-xl border border-dashed border-[var(--ai-highlight-border)] bg-[var(--ai-highlight-bg)] px-4 py-3.5 transition-colors"
                        >
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ai-highlight-border)] pb-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--ai-highlight-label)]">
                              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>Đề xuất bởi AI</span>
                            </span>
                            {!focusMode && (
                              <div className="flex items-center gap-1.5 md:gap-1">
                                <button
                                  type="button"
                                  data-testid="accept-ai-block-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (typeof seg.aiIndex === 'number') {
                                      void handleAcceptAiSegment(seg.aiIndex);
                                    }
                                  }}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap md:h-[26px] md:min-h-0 md:gap-1 md:px-2 md:text-[11px]"
                                >
                                  <Check className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={2} />
                                  <span>Chấp nhận</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid="remove-ai-block-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (typeof seg.aiIndex === 'number') {
                                      void handleRemoveAiSegment(seg.aiIndex);
                                    }
                                  }}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[7px] px-3 text-xs text-[var(--text-muted)] transition-colors hover:bg-red-500/10 hover:text-red-400 whitespace-nowrap md:h-[26px] md:min-h-0 md:gap-1 md:px-2 md:text-[11px]"
                                >
                                  <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                                  <span>Xóa</span>
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={markdownComponents}
                            >
                              {seg.content}
                            </ReactMarkdown>
                          </div>
                        </section>
                      );
                    }

                    return (
                      <ReactMarkdown
                        key={`user-${segIdx}`}
                        remarkPlugins={[remarkGfm]}
                        components={markdownComponents}
                      >
                        {seg.content}
                      </ReactMarkdown>
                    );
                  });
                })()
              )}
            </div>
          )}
          </div>

          </div>

          {/* Sticky Right-Side Table of Contents Sidebar (Auto-collapses when AI Co-Pilot, Focus, Split, or Artifact is open; respects manual override) */}
          {!focusMode &&
            !artifactOpen &&
            !historyOpen &&
            !analyticsOpen &&
            mode !== 'split' &&
            tocEnabled &&
            (!copilotOpen || manualTocWithCopilot) && (
              <TableOfContents
                containerRef={docContainerRef}
                scrollContainerRef={scrollContainerRef}
                pageTitle={page.title}
                content={page.content}
                mode={mode === 'edit' ? 'edit' : 'view'}
                activeHeadingId={activeHeadingId}
                onActiveHeadingChange={setActiveHeadingId}
                onSelectHeading={handleJumpToHeading}
                onHeadingsChange={setScannedHeadings}
                onHide={() => {
                  if (copilotOpen && manualTocWithCopilot) {
                    setManualTocWithCopilot(false);
                  } else {
                    toggleTocEnabled(true);
                  }
                }}
              />
            )}

          {/* Minimal Notion-style Collapsed Edge Handle when TOC is hidden OR auto-collapsed by AI Co-Pilot */}
          {!focusMode &&
            !artifactOpen &&
            !historyOpen &&
            !analyticsOpen &&
            mode !== 'split' &&
            (!tocEnabled || (copilotOpen && !manualTocWithCopilot)) && (
              <CollapsedTocTrigger
                headings={effectiveHeadings}
                activeHeadingId={activeHeadingId}
                onExpand={() => {
                  if (copilotOpen) {
                    setManualTocWithCopilot(true);
                    if (!tocEnabled) toggleTocEnabled(false);
                  } else {
                    toggleTocEnabled(true);
                  }
                }}
              />
            )}
        </div>
      </div>

      {/* Mobile / Tablet Slide-Over TOC Sheet */}
      <MobileTableOfContents
        open={!focusMode && mobileTocOpen}
        headings={effectiveHeadings}
        activeHeadingId={activeHeadingId}
        onSelectHeading={handleJumpToHeading}
        onClose={() => setMobileTocOpen(false)}
      />

      {/* Document Analytics Slide-Over Panel */}
      {!focusMode && analyticsOpen && (
        <DocumentAnalyticsPanel
          page={page}
          analytics={docAnalytics}
          onClose={() => setAnalyticsOpen(false)}
          onSaveRevision={() => void handleSaveRevision()}
          onRestoreVersion={(v) => void handleRestoreVersion(v)}
        />
      )}

      {/* Revision History Slide-Over Popover */}
      {!focusMode && historyOpen && (
        <div
          className="absolute right-0 top-[44px] bottom-0 z-20 flex w-80 max-w-full flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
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
                className="rounded-[8px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                + Lưu mốc
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Đóng lịch sử phiên bản"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:min-w-0 md:h-7 md:w-7"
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
              sortedVersions.map((ver) => {
                const isComparing = compareVersionNum === ver.version;
                const verDiff = isComparing ? computeLineDiff(ver.content, page.content) : null;
                return (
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
                      <div className="text-[11px] text-[var(--text-secondary)]">{ver.note}</div>
                    )}
                    <div className="line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {ver.content.slice(0, 110) || '(Trang trống)'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(ver.version)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] md:min-h-0"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                        <span>Khôi phục bản này</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`version-diff-toggle-${ver.version}`}
                        onClick={() =>
                          setCompareVersionNum((curr) => (curr === ver.version ? null : ver.version))
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0"
                      >
                        <span>{isComparing ? 'Ẩn so sánh' : 'So sánh thay đổi'}</span>
                      </button>
                    </div>
                    {isComparing && verDiff && (
                      <div
                        data-testid={`version-diff-view-${ver.version}`}
                        className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--code-bg)] p-2 font-mono text-[10px]"
                      >
                        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1 text-[10px]">
                          <span className="text-[var(--text-muted)]">v{ver.version} → Hiện tại</span>
                          <span className="tabular-nums">
                            <span className="text-emerald-600 dark:text-emerald-400">+{verDiff.addedCount}</span>{' '}
                            <span className="text-red-600 dark:text-red-400">-{verDiff.removedCount}</span>
                          </span>
                        </div>
                        {verDiff.entries
                          .filter((e) => e.type !== 'unchanged')
                          .slice(0, 40)
                          .map((entry, idx) => (
                            <div
                              key={`${entry.type}-${idx}`}
                              className={`whitespace-pre-wrap break-words rounded px-1 py-0.5 ${
                                entry.type === 'added'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                                  : 'bg-red-500/15 text-red-700 dark:text-red-200'
                              }`}
                            >
                              {entry.type === 'added' ? '+' : '-'} {entry.text || ' '}
                            </div>
                          ))}
                        {verDiff.addedCount === 0 && verDiff.removedCount === 0 && (
                          <div className="text-[var(--text-muted)]">Không có khác biệt so với bản hiện tại.</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
