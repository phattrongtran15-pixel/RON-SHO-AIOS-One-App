import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  AudioLines,
  Blocks,
  Bot,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Cpu,
  FileSpreadsheet,
  FileText,
  Flag,
  Folder,
  FolderSearch,
  GitBranch,
  Globe,
  GraduationCap,
  Grid2x2,
  GripVertical,
  Home,
  Inbox,
  Keyboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  NotebookPen,
  Palette,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Star,
  Terminal,
  Trash2,
  UserCircle2,
  Users,
  Wand2,
  WifiOff,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { PinLockOverlay } from './components/AuthPinLockControls';
import { FloatingCuteDot } from './components/FloatingCuteDot';
import { QuickStartChecklistCard } from './components/QuickStartChecklistCard';
import { resolveActiveRoute } from './core/routeRegistry';
import { MobileGlassDrawer } from './components/MobileGlassDrawer';
import {
  MOBILE_MORE_ICON_COMPACT,
  MobileMoreGridView,
} from './components/MobileMoreGridView';
import { MobileProactiveCompanion } from './components/MobileProactiveCompanion';
import { InputModal, ToastBar, type ToastMessage } from './components/Modal';
import {
  hasCompletedOnboarding,
  OnboardingTour,
} from './components/OnboardingTour';
import { ParallelWorkerDrawer } from './components/ParallelWorkerDrawer';
import { fetchServerAiStatus } from './core/aiGateway';
import { pingBridgeLive } from './core/bridgeLiveClient';
import {
  deleteAutomationFromCloud,
  deleteMediaAssetFromCloud,
  deletePageFromCloud,
  deleteProjectFromCloud,
  fetchCloudWorkspace,
  saveMediaAssetToCloud,
  subscribeCloudPages,
  subscribeCloudTeamBotRooms,
  syncAutomationToCloud,
  syncLocalAgentTaskToCloud,
  syncPageToCloud,
  syncProjectToCloud,
  syncSessionToCloud,
  syncTeamBotRoomToCloud,
  syncTeamBotToCloud,
} from './core/cloudSync';
import { CommandPalette } from './core/CommandPalette';
import {
  createId,
  db,
  DEFAULT_SETTINGS,
  initializeDatabase,
  loadLastUiState,
  saveLastUiState,
} from './core/db';
import {
  findReusableEmptySession,
  formatViDateTime,
  isItemPinned,
  togglePinnedItem,
  type PinnedSidebarItem,
} from './core/logic';
import type {
  ArtifactItem,
  ChatWorkspaceView,
  DomainId,
  MediaAsset,
  Pipeline,
  Project,
  Session,
  SystemControlTab,
  TriggerItem,
  WorkspacePage,
  WorkspaceRole,
} from './core/types';
import {
  getPreviousValidPageId,
  popPreviousValidPage,
  pushPageHistory,
} from './core/workspaceV3';
import {
  clampSidebarWidth,
  clampSidebarWidthForViewport,
  getMaxSidebarWidthForViewport,
  DEFAULT_SIDEBAR_SECTION_ORDER,
  DEFAULT_SIDEBAR_TOOL_ORDER,
  isDefaultSidebarLayout,
  moveSidebarSectionByOffset,
  normalizeOrderedIds,
  parseStoredIdList,
  parseStoredSidebarOrder,
  parseStoredSidebarWidth,
  reorderListById,
  reorderSidebarSections,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_ORDER_STORAGE_KEY,
  SIDEBAR_PINS_ORDER_STORAGE_KEY,
  SIDEBAR_PROJECTS_ORDER_STORAGE_KEY,
  SIDEBAR_SECTION_LABELS,
  SIDEBAR_TOOLS_ORDER_STORAGE_KEY,
  SIDEBAR_WIDTH_STORAGE_KEY,
  type SidebarSectionId,
  type SidebarToolId,
} from './core/sidebarLayout';
import {
  loadMasterInstructions,
  saveMasterInstructions,
  type MasterInstructionsConfig,
} from './core/masterInstructions';
import {
  loadMobileMoreOrder,
  loadMobilePinnedTabs,
  MOBILE_MORE_CATALOG,
  saveMobileMoreOrder,
  saveMobilePinnedTabs,
  toggleMobilePinnedTab,
  type MobileMoreItemId,
} from './core/mobileNative';
import { getPageTransitionConfig } from './core/motionConfig';
import {
  loadLocalPinLockRecord,
  type LocalPinLockRecord,
} from './core/pinAuthSecurity';
import { useOnlineStatus } from './core/usePWAInstall';
import { WorkspaceDomain } from './domains/ai-chat';
import { SettingsModal, type SettingsModalTab } from './domains/ai-chat/SettingsModal';
import { SystemControlDomain } from './domains/system-control';
import {
  auth,
  googleWorkspaceSignIn,
  workspaceSignOut,
} from './lib/firebase';

function parseDomainFromHash(): DomainId {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'system') return 'system';
  return 'workspace';
}

const COMPACT_PAGES_PER_PROJECT = 3;
const PINNED_ITEMS_STORAGE_KEY = 'ron_sho_sidebar_pins_v1';
const WORKSPACE_ROLE_STORAGE_KEY = 'ron_sho_workspace_role_v1';

const ROLE_LABELS: Record<WorkspaceRole, { label: string; short: string; desc: string }> = {
  owner: { label: 'Chủ sở hữu (Owner)', short: 'Owner', desc: 'Toàn quyền dự án, tự động hóa & kiểm soát' },
  manager: { label: 'Quản lý (Manager)', short: 'Manager', desc: 'Quản lý dự án, tài liệu & kỹ năng nhóm' },
  member: { label: 'Thành viên (Member)', short: 'Member', desc: 'Soạn thảo tài liệu & làm việc cùng AI' },
};

function loadWorkspaceRole(): WorkspaceRole {
  try {
    const raw = localStorage.getItem(WORKSPACE_ROLE_STORAGE_KEY);
    if (raw === 'owner' || raw === 'manager' || raw === 'member') return raw;
  } catch {
    // ignore
  }
  return 'owner';
}

function loadPinnedItems(): PinnedSidebarItem[] {
  try {
    const raw = localStorage.getItem(PINNED_ITEMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PinnedSidebarItem[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [domain, setDomain] = useState<DomainId>(() => parseDomainFromHash());
  // AI-First Launch Screen: boot directly into clean AI Chat Workspace
  const [workspaceView, setWorkspaceView] = useState<ChatWorkspaceView>('chat');
  const [systemInitialTab, setSystemInitialTab] = useState<SystemControlTab>('specs_tree');
  const [dotHelpOpen, setDotHelpOpen] = useState(false);
  const [showAllRecentChats, setShowAllRecentChats] = useState(false);
  const [specsTreeVisited, setSpecsTreeVisited] = useState(false);
  const [workerTried, setWorkerTried] = useState(false);
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole>(() => loadWorkspaceRole());
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [pinRecord, setPinRecord] = useState<LocalPinLockRecord | null>(() =>
    loadLocalPinLockRecord(),
  );
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() =>
    Boolean(loadLocalPinLockRecord()?.enabled),
  );
  const [masterInstructions, setMasterInstructions] = useState<MasterInstructionsConfig>(() =>
    loadMasterInstructions(),
  );
  const [mobilePinnedTabs, setMobilePinnedTabs] = useState<MobileMoreItemId[]>(() =>
    loadMobilePinnedTabs(),
  );
  const [mobileMoreOrder, setMobileMoreOrder] = useState<MobileMoreItemId[]>(() =>
    loadMobileMoreOrder(),
  );

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      return parseStoredSidebarWidth(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    } catch {
      return SIDEBAR_DEFAULT_WIDTH;
    }
  });
  const maxSidebarWidth = getMaxSidebarWidthForViewport(viewportWidth);
  const effectiveSidebarWidth = clampSidebarWidthForViewport(sidebarWidth, viewportWidth);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [sidebarOrder, setSidebarOrder] = useState<SidebarSectionId[]>(() => {
    try {
      return parseStoredSidebarOrder(localStorage.getItem(SIDEBAR_ORDER_STORAGE_KEY));
    } catch {
      return [...DEFAULT_SIDEBAR_SECTION_ORDER];
    }
  });
  // Intra-group custom orders (2-tier Drag & Drop)
  const [toolsOrder, setToolsOrder] = useState<SidebarToolId[]>(() => {
    try {
      return parseStoredIdList(
        localStorage.getItem(SIDEBAR_TOOLS_ORDER_STORAGE_KEY),
        DEFAULT_SIDEBAR_TOOL_ORDER,
      );
    } catch {
      return [...DEFAULT_SIDEBAR_TOOL_ORDER];
    }
  });
  const [projectsOrder, setProjectsOrder] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SIDEBAR_PROJECTS_ORDER_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });
  const [draggedSectionId, setDraggedSectionId] = useState<SidebarSectionId | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<SidebarSectionId | null>(null);
  const [draggedToolId, setDraggedToolId] = useState<SidebarToolId | null>(null);
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [dropProjectTargetId, setDropProjectTargetId] = useState<string | null>(null);
  const [draggedPinId, setDraggedPinId] = useState<string | null>(null);
  const [mobileReorderMode, setMobileReorderMode] = useState(false);

  const [focusMode, setFocusMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false);

  // Detect active soft keyboard / focused text input on mobile (<768px) so the bottom nav never overlaps the chat composer
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let baselineHeight = window.visualViewport?.height ?? window.innerHeight;

    const isTextEditable = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return !['checkbox', 'radio', 'range', 'button', 'submit', 'file', 'color'].includes(type);
      }
      return el.isContentEditable;
    };

    const evaluate = () => {
      if (window.innerWidth >= 768) {
        setMobileKeyboardOpen(false);
        return;
      }
      const vvHeight = window.visualViewport?.height ?? window.innerHeight;
      if (vvHeight > baselineHeight) baselineHeight = vvHeight;
      const shrunkByKeyboard = baselineHeight - vvHeight > 140;
      const focusedEditable = isTextEditable(document.activeElement);
      setMobileKeyboardOpen(shrunkByKeyboard || focusedEditable);
    };

    const onFocusIn = (e: FocusEvent) => {
      if (window.innerWidth < 768 && isTextEditable(e.target)) {
        setMobileKeyboardOpen(true);
      }
    };
    const onFocusOut = () => {
      window.setTimeout(evaluate, 80);
    };

    window.addEventListener('resize', evaluate);
    window.visualViewport?.addEventListener('resize', evaluate);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('resize', evaluate);
      window.visualViewport?.removeEventListener('resize', evaluate);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // 5-Group Sidebar disclosure states
  const [aiWorkspaceOpen, setAiWorkspaceOpen] = useState(true);
  const [toolsSkillsOpen, setToolsSkillsOpen] = useState(false);
  const [systemControlOpen, setSystemControlOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);

  const [projectsSectionOpen, setProjectsSectionOpen] = useState(true);
  const [generalDocsOpen, setGeneralDocsOpen] = useState(true);
  const [favoritesOpen, setFavoritesOpen] = useState(true);
  const [pinsOpen, setPinsOpen] = useState(() => loadPinnedItems().length > 0);
  const [pinPickerOpen, setPinPickerOpen] = useState(false);
  const [pinnedItems, setPinnedItems] = useState<PinnedSidebarItem[]>(() => loadPinnedItems());

  const [showAllTreePages, setShowAllTreePages] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({
    proj_ops_dec: true,
    proj_career_q1: true,
    proj_ronsho_build: true,
  });

  // Cross-tier workspace signals
  const [copilotModeRequest, setCopilotModeRequest] = useState<{
    mode: 'split' | 'expanded' | 'toggle-sheet';
    nonce: number;
  } | null>(null);
  const [liveTriggerNonce, setLiveTriggerNonce] = useState(0);
  const [openTeachNonce, setOpenTeachNonce] = useState(0);
  const [openWorkforceNonce, setOpenWorkforceNonce] = useState(0);
  const [pendingPromptRequest, setPendingPromptRequest] = useState<{
    prompt: string;
    nonce: number;
  } | null>(null);

  const initialUi = useMemo(() => loadLastUiState(), []);
  const [activePageId, setActivePageId] = useState<string | null>(initialUi.activePageId ?? null);
  const [pageHistory, setPageHistory] = useState<string[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    initialUi.activeProjectId ?? null,
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialUi.activeSessionId ?? null,
  );

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteInitialTag, setPaletteInitialTag] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsModalTab>('general');
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState<boolean | null>(null);
  const [bridgeLastSyncedAt, setBridgeLastSyncedAt] = useState<number | null>(null);
  const [workerDrawerOpen, setWorkerDrawerOpen] = useState(false);
  const [activeWorkerCount, setActiveWorkerCount] = useState(0);
  const [authUser, setAuthUser] = useState<User | null>(null);

  // Custom modal states (zero window.prompt / alert)
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [renamingPage, setRenamingPage] = useState<WorkspacePage | null>(null);
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [renamingSession, setRenamingSession] = useState<Session | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('skipTour')) return false;
    } catch {
      // ignore URL search parse error
    }
    return !hasCompletedOnboarding();
  });

  // Toast with 5-second Undo support
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const inboxRef = useRef<HTMLDivElement>(null);
  const pinPickerRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const lastEditorModeRef = useRef<'view' | 'split' | 'edit'>('view');
  const sidebarAutoCollapsedBySplitRef = useRef(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWidthRef = useRef(SIDEBAR_DEFAULT_WIDTH);

  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (isOnline) setOfflineBannerDismissed(false);
  }, [isOnline]);

  useEffect(() => {
    if (!mobileDrawerOpen) setMobileReorderMode(false);
  }, [mobileDrawerOpen]);

  // Persist Sidebar width & section order cleanly
  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_ORDER_STORAGE_KEY, JSON.stringify(sidebarOrder));
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_TOOLS_ORDER_STORAGE_KEY, JSON.stringify(toolsOrder));
    } catch {
      // ignore
    }
  }, [toolsOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_PROJECTS_ORDER_STORAGE_KEY, JSON.stringify(projectsOrder));
    } catch {
      // ignore
    }
  }, [projectsOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_PINS_ORDER_STORAGE_KEY,
        JSON.stringify(pinnedItems.map((i) => i.id)),
      );
    } catch {
      // ignore
    }
  }, [pinnedItems]);

  // Desktop Resizable Sidebar pointer/mouse drag lifecycle (no text selection while dragging)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isResizingSidebar) return;
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onMove = (ev: PointerEvent | MouseEvent) => {
      const delta = ev.clientX - resizeStartXRef.current;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      setSidebarWidth(clampSidebarWidthForViewport(resizeStartWidthRef.current + delta, vw));
    };
    const onStop = () => {
      setIsResizingSidebar(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerup', onStop);
    window.addEventListener('mouseup', onStop);
    window.addEventListener('pointercancel', onStop);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerup', onStop);
      window.removeEventListener('mouseup', onStop);
      window.removeEventListener('pointercancel', onStop);
    };
  }, [isResizingSidebar]);

  // Persist universal Pins & Workspace Team Role immediately
  useEffect(() => {
    try {
      localStorage.setItem(PINNED_ITEMS_STORAGE_KEY, JSON.stringify(pinnedItems));
    } catch {
      // ignore storage quota errors
    }
  }, [pinnedItems]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKSPACE_ROLE_STORAGE_KEY, workspaceRole);
    } catch {
      // ignore
    }
  }, [workspaceRole]);

  const recheckServerAiStatus = async () => {
    const st = await fetchServerAiStatus();
    setServerGeminiConfigured(st.serverGeminiConfigured);
    return st;
  };

  // Boot Dexie & check server Gemini status (skips /api/ai/status on GitHub Pages static host)
  useEffect(() => {
    Promise.all([
      initializeDatabase(),
      fetchServerAiStatus().then((st) =>
        setServerGeminiConfigured(st.serverGeminiConfigured),
      ),
    ]).finally(() => setReady(true));
  }, []);

  // Close Inbox, Pin Picker & Account popovers on outside click or Escape
  useEffect(() => {
    if (!inboxOpen && !pinPickerOpen && !accountMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (inboxOpen && inboxRef.current && !inboxRef.current.contains(e.target as Node)) {
        setInboxOpen(false);
      }
      if (pinPickerOpen && pinPickerRef.current && !pinPickerRef.current.contains(e.target as Node)) {
        setPinPickerOpen(false);
      }
      if (
        accountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInboxOpen(false);
        setPinPickerOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [inboxOpen, pinPickerOpen, accountMenuOpen]);

  // Subscribe to Firebase Google Auth and merge Firestore workspace silently on sign-in
  useEffect(() => {
    let unsubCloudPages: (() => void) | null = null;
    let unsubCloudBotRooms: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (unsubCloudPages) {
        unsubCloudPages();
        unsubCloudPages = null;
      }
      if (unsubCloudBotRooms) {
        unsubCloudBotRooms();
        unsubCloudBotRooms = null;
      }
      if (!user) return;

      void (async () => {
        try {
          const snapshot = await fetchCloudWorkspace(user);
          if (!snapshot) return;

          for (const remoteProj of snapshot.projects) {
            const local = await db.projects.get(remoteProj.id);
            if (!local || remoteProj.updatedAt > local.updatedAt) {
              await db.projects.put(remoteProj);
            }
          }
          for (const remotePage of snapshot.pages) {
            const local = await db.pages.get(remotePage.id);
            if (!local || remotePage.updatedAt > local.updatedAt) {
              await db.pages.put({
                ...remotePage,
                versions: local?.versions ?? remotePage.versions ?? [],
                tags: remotePage.tags ?? local?.tags,
                highPriority: remotePage.highPriority ?? local?.highPriority,
              });
            }
          }
          for (const remoteSess of snapshot.sessions) {
            const local = await db.sessions.get(remoteSess.id);
            if (!local || remoteSess.updatedAt > local.updatedAt) {
              await db.sessions.put(remoteSess);
            }
          }
          for (const remoteAsset of snapshot.mediaAssets) {
            const local = await db.media_assets.get(remoteAsset.id);
            if (!local) {
              await db.media_assets.put(remoteAsset);
            }
          }
          const remotePipelines = snapshot.pipelines ?? [];
          const remoteTriggers = snapshot.triggers ?? [];
          const remoteBots = snapshot.teamBots ?? [];
          const remoteRooms = snapshot.teamBotRooms ?? [];
          const remoteLocalTasks = snapshot.localAgentTasks ?? [];

          for (const remotePipe of remotePipelines) {
            const local = await db.pipelines.get(remotePipe.id);
            if (!local || remotePipe.updatedAt > local.updatedAt) {
              await db.pipelines.put(remotePipe);
            }
          }
          for (const remoteTrig of remoteTriggers) {
            const local = await db.triggers.get(remoteTrig.id);
            if (!local) {
              await db.triggers.put(remoteTrig);
            }
          }
          for (const remoteBot of remoteBots) {
            const local = await db.team_bots.get(remoteBot.id);
            if (!local || remoteBot.updatedAt > local.updatedAt) {
              await db.team_bots.put(remoteBot);
            }
          }
          for (const remoteRoom of remoteRooms) {
            const local = await db.team_bot_rooms.get(remoteRoom.id);
            if (!local || remoteRoom.updatedAt > local.updatedAt) {
              await db.team_bot_rooms.put(remoteRoom);
            }
          }
          for (const remoteTask of remoteLocalTasks) {
            const local = await db.local_agent_tasks.get(remoteTask.id);
            if (!local || remoteTask.updatedAt > local.updatedAt) {
              await db.local_agent_tasks.put(remoteTask);
            }
          }

          const remoteProjIds = new Set(snapshot.projects.map((p) => p.id));
          const remotePageIds = new Set(snapshot.pages.map((p) => p.id));
          const remoteSessIds = new Set(snapshot.sessions.map((s) => s.id));
          const remoteAssetIds = new Set(snapshot.mediaAssets.map((a) => a.id));
          const remotePipeIds = new Set(remotePipelines.map((p) => p.id));
          const remoteTrigIds = new Set(remoteTriggers.map((t) => t.id));
          const remoteBotIds = new Set(remoteBots.map((b) => b.id));
          const remoteRoomIds = new Set(remoteRooms.map((r) => r.id));
          const remoteTaskIds = new Set(remoteLocalTasks.map((t) => t.id));

          const [
            localProjs,
            localPages,
            localSessions,
            localAssets,
            localPipes,
            localTrigs,
            localBots,
            localRooms,
            localTasks,
          ] = await Promise.all([
            db.projects.toArray(),
            db.pages.toArray(),
            db.sessions.toArray(),
            db.media_assets.toArray(),
            db.pipelines.toArray(),
            db.triggers.toArray(),
            db.team_bots.toArray(),
            db.team_bot_rooms.toArray(),
            db.local_agent_tasks.toArray(),
          ]);

          for (const p of localProjs) {
            if (!remoteProjIds.has(p.id)) void syncProjectToCloud(user, p).catch(() => {});
          }
          for (const pg of localPages) {
            if (!remotePageIds.has(pg.id)) void syncPageToCloud(user, pg).catch(() => {});
          }
          for (const s of localSessions) {
            if (!remoteSessIds.has(s.id) && s.messages.length > 0) {
              void syncSessionToCloud(user, s).catch(() => {});
            }
          }
          for (const a of localAssets) {
            if (!remoteAssetIds.has(a.id)) void saveMediaAssetToCloud(user, a).catch(() => {});
          }
          for (const pipe of localPipes) {
            if (!remotePipeIds.has(pipe.id)) {
              void syncAutomationToCloud(user, 'pipeline', pipe).catch(() => {});
            }
          }
          for (const trig of localTrigs) {
            if (!remoteTrigIds.has(trig.id)) {
              void syncAutomationToCloud(user, 'trigger', trig).catch(() => {});
            }
          }
          for (const bot of localBots) {
            if (!remoteBotIds.has(bot.id)) {
              void syncTeamBotToCloud(user, bot).catch(() => {});
            }
          }
          for (const room of localRooms) {
            if (!remoteRoomIds.has(room.id)) {
              void syncTeamBotRoomToCloud(user, room).catch(() => {});
            }
          }
          for (const task of localTasks) {
            if (!remoteTaskIds.has(task.id)) {
              void syncLocalAgentTaskToCloud(user, task).catch(() => {});
            }
          }

          // Attach live Firestore page & team_bot_rooms listeners after auth & initial profile ensure
          unsubCloudPages = subscribeCloudPages(user, (remotePages) => {
            void (async () => {
              for (const remotePage of remotePages) {
                const local = await db.pages.get(remotePage.id);
                if (!local || remotePage.updatedAt > local.updatedAt) {
                  await db.pages.put({
                    ...remotePage,
                    versions: local?.versions ?? [],
                    tags: remotePage.tags ?? local?.tags,
                    highPriority: remotePage.highPriority ?? local?.highPriority,
                  });
                }
              }
            })();
          });

          unsubCloudBotRooms = subscribeCloudTeamBotRooms(user, (liveRooms) => {
            void (async () => {
              for (const remoteRoom of liveRooms) {
                const local = await db.team_bot_rooms.get(remoteRoom.id);
                if (!local || remoteRoom.updatedAt > local.updatedAt) {
                  await db.team_bot_rooms.put(remoteRoom);
                }
              }
            })();
          });
        } catch (err) {
          console.error('Firestore initial sync error:', err);
        }
      })();
    });
    return () => {
      unsubscribe();
      if (unsubCloudPages) unsubCloudPages();
      if (unsubCloudBotRooms) unsubCloudBotRooms();
    };
  }, []);

  // Live Dexie Queries
  const settings =
    useLiveQuery(() => db.settings.get('primary'), [], DEFAULT_SETTINGS) ?? DEFAULT_SETTINGS;

  // Auto-ping RON-AIOS-Bridge-8001 healthcheck on boot and when URL/token changes (GP-02 honest status)
  useEffect(() => {
    if (!ready) return;
    const url = settings.bridgeBaseUrl?.trim() || '';
    if (!url) {
      setBridgeConnected(false);
      return;
    }
    let cancelled = false;
    void pingBridgeLive(url, settings.bridgeToken || '').then((snap) => {
      if (cancelled) return;
      setBridgeConnected(snap.connected);
      setBridgeLastSyncedAt(snap.lastSyncedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, settings.bridgeBaseUrl, settings.bridgeToken]);
  const pages = useLiveQuery(() => db.pages.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), [], []) ?? [];
  const sessions =
    useLiveQuery(() => db.sessions.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const artifacts = useLiveQuery(() => db.artifacts.toArray(), [], []) ?? [];
  const teamBotRooms =
    useLiveQuery(() => db.team_bot_rooms.toArray(), [], []) ?? [];
  const localAgentTasks =
    useLiveQuery(() => db.local_agent_tasks.toArray(), [], []) ?? [];
  const mediaAssets =
    useLiveQuery(() => db.media_assets.orderBy('createdAt').reverse().toArray(), [], []) ?? [];
  const sources =
    useLiveQuery(() => db.sources.orderBy('createdAt').reverse().toArray(), [], []) ?? [];
  const roles = useLiveQuery(() => db.roles.orderBy('createdAt').toArray(), [], []) ?? [];
  const contexts = useLiveQuery(() => db.contexts.orderBy('createdAt').toArray(), [], []) ?? [];
  const commands = useLiveQuery(() => db.commands.orderBy('createdAt').toArray(), [], []) ?? [];
  const pipelines =
    useLiveQuery(() => db.pipelines.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const pipelineRuns =
    useLiveQuery(() => db.pipeline_runs.orderBy('createdAt').reverse().toArray(), [], []) ?? [];
  const triggers = useLiveQuery(() => db.triggers.orderBy('createdAt').toArray(), [], []) ?? [];
  const auditLogs =
    useLiveQuery(() => db.audit_logs.orderBy('timestamp').reverse().toArray(), [], []) ?? [];

  // Persist active selections immediately
  useEffect(() => {
    if (!ready) return;
    saveLastUiState({ activePageId, activeProjectId, activeSessionId });
  }, [ready, activePageId, activeProjectId, activeSessionId]);

  // Select starter page automatically on boot if none saved
  useEffect(() => {
    if (!ready || pages.length === 0) return;
    if (!activePageId || !pages.some((p) => p.id === activePageId)) {
      const starter = pages.find((p) => p.id === 'page_plan_dec') ?? pages[0];
      setActivePageId(starter.id);
      setActiveProjectId(starter.projectId);
    }
  }, [ready, pages, activePageId]);

  // Select most recent Co-Pilot session if active ID is missing
  useEffect(() => {
    if (!ready) return;
    if (activeSessionId && sessions.some((s) => s.id === activeSessionId)) return;
    if (sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [ready, sessions, activeSessionId]);

  // Sync V3 Theme Engine (5 Surface Themes + 6 Accent Presets + Font Size + Density)
  useEffect(() => {
    const root = document.documentElement;
    const requestedSurface =
      settings.surfaceTheme ?? (settings.theme === 'light' ? 'paper' : 'charcoal');
    const applySurface = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const resolvedSurface =
        requestedSurface === 'system'
          ? prefersDark
            ? 'charcoal'
            : 'paper'
          : requestedSurface;
      const isDark = resolvedSurface === 'charcoal' || resolvedSurface === 'midnight';
      root.dataset.surface = resolvedSurface;
      root.dataset.accent = settings.accentPreset ?? 'cobalt';
      root.dataset.fontSize = settings.fontSize ?? 'md';
      root.dataset.density = settings.uiDensity ?? 'comfortable';
      if (isDark) {
        root.classList.add('dark');
        document
          .querySelector('meta[name="theme-color"]')
          ?.setAttribute('content', resolvedSurface === 'midnight' ? '#0b0f19' : '#191919');
      } else {
        root.classList.remove('dark');
        document
          .querySelector('meta[name="theme-color"]')
          ?.setAttribute('content', resolvedSurface === 'sepia' ? '#f8f4ea' : '#f7f7f5');
      }
    };
    applySurface();

    if (requestedSurface === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener?.('change', applySurface);
      return () => mq.removeEventListener?.('change', applySurface);
    }
    return undefined;
  }, [
    settings.surfaceTheme,
    settings.theme,
    settings.accentPreset,
    settings.fontSize,
    settings.uiDensity,
  ]);

  // Respect Interface Layout (Knowledge Work keeps System Control compact; System Ops expands it)
  useEffect(() => {
    if (settings.interfaceLayout === 'system_ops') {
      setSystemControlOpen(true);
    } else if (settings.interfaceLayout === 'knowledge') {
      setSystemControlOpen(false);
    }
  }, [settings.interfaceLayout]);

  // Sync 3-Domain switcher with URL hash (#workspace, #system)
  useEffect(() => {
    const onHashChange = () => setDomain(parseDomainFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateDomain = (next: DomainId) => {
    setDomain(next);
    const targetHash = `#${next}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  };

  // Global Ctrl+K (Search), Ctrl+/ (Shortcuts & Settings), and Escape (Exit Focus Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setSettingsTab('shortcuts');
        setSettingsOpen(true);
      } else if (
        e.key === 'Escape' &&
        focusMode &&
        !paletteOpen &&
        !settingsOpen &&
        !newProjectModalOpen &&
        !renamingPage
      ) {
        e.preventDefault();
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, paletteOpen, settingsOpen, newProjectModalOpen, renamingPage]);

  const showNotify = (text: string, undoAction?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: createId('toast'), text, undoAction });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  };

  const toggleTheme = async () => {
    const next = settings.theme === 'dark' ? 'light' : 'dark';
    await db.settings.update('primary', { theme: next });
  };

  const handleManualToggleSidebar = () => {
    sidebarAutoCollapsedBySplitRef.current = false;
    setSidebarOpen((v) => !v);
  };

  const handleStartSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    resizeStartXRef.current = e.clientX;
    resizeStartWidthRef.current = effectiveSidebarWidth;
    setIsResizingSidebar(true);
  };

  const handleResetSidebarWidth = () => {
    setSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
    showNotify(`Đã đưa độ rộng thanh bên về mặc định (${SIDEBAR_DEFAULT_WIDTH}px).`);
  };

  const handleResetSidebarLayout = () => {
    setSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
    setSidebarOrder([...DEFAULT_SIDEBAR_SECTION_ORDER]);
    setToolsOrder([...DEFAULT_SIDEBAR_TOOL_ORDER]);
    setProjectsOrder([]);
    setMobileReorderMode(false);
    showNotify('Đã đặt lại độ rộng và thứ tự thanh bên về mặc định.');
  };

  const handleEditorModeChange = (mode: 'view' | 'split' | 'edit') => {
    const prevMode = lastEditorModeRef.current;
    lastEditorModeRef.current = mode;
    if (typeof window === 'undefined' || window.innerWidth < 768) return;

    if (mode === 'split' && prevMode !== 'split') {
      if (sidebarOpen) {
        sidebarAutoCollapsedBySplitRef.current = true;
        setSidebarOpen(false);
      }
    } else if (mode !== 'split' && prevMode === 'split') {
      if (sidebarAutoCollapsedBySplitRef.current) {
        sidebarAutoCollapsedBySplitRef.current = false;
        setSidebarOpen(true);
      }
    }
  };

  const openSettingsAt = (tab: SettingsModalTab = 'general') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
    setAccountMenuOpen(false);
    setMobileDrawerOpen(false);
  };

  const openSystemControlAt = (tab: SystemControlTab) => {
    setSystemInitialTab(tab);
    navigateDomain('system');
    setMobileDrawerOpen(false);
  };

  const handleSignInGoogle = async () => {
    try {
      await googleWorkspaceSignIn();
      showNotify('Đã đăng nhập Google, đồng bộ Firestore và mở khóa Google Workspace.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đăng nhập Google.';
      showNotify(msg);
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      await workspaceSignOut();
      showNotify('Đã đăng xuất tài khoản Google.');
    } catch {
      showNotify('Không thể đăng xuất lúc này.');
    }
  };

  const handleCopyShareUrl = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showNotify('Đã sao chép liên kết chia sẻ ứng dụng vào bộ nhớ tạm.');
    } catch {
      showNotify(`Liên kết ứng dụng: ${shareUrl}`);
    }
  };

  // Universal Pin toggle & navigation
  const handleTogglePin = (candidate: Omit<PinnedSidebarItem, 'pinnedAt'>) => {
    const alreadyPinned = isItemPinned(pinnedItems, candidate.id);
    setPinnedItems((prev) => togglePinnedItem(prev, candidate));
    if (!alreadyPinned) {
      setPinsOpen(true);
      showNotify(`Đã ghim “${candidate.label}” vào mục Pin.`);
    } else {
      showNotify(`Đã bỏ ghim “${candidate.label}”.`);
    }
  };

  // Centralized page navigation helper that tracks Breadcrumb Back History cleanly
  const navigateToPage = (
    nextPageId: string,
    nextProjectId?: string | null,
    recordHistory = true,
  ) => {
    if (recordHistory) {
      setPageHistory((prev) => pushPageHistory(prev, activePageId, nextPageId));
    }
    setActivePageId(nextPageId);
    if (nextProjectId !== undefined) {
      setActiveProjectId(nextProjectId);
    }
    navigateDomain('workspace');
    setWorkspaceView('document');
    setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
    setMobileDrawerOpen(false);
  };

  const handleOpenPinnedItem = (item: PinnedSidebarItem) => {
    if (item.id.startsWith('session:')) {
      setActiveSessionId(item.targetId);
      navigateDomain('workspace');
      setWorkspaceView('chat');
      setMobileDrawerOpen(false);
      return;
    }
    if (item.id.startsWith('artifact:')) {
      setSelectedArtifactId(item.targetId);
      navigateDomain('workspace');
      setWorkspaceView('artifacts');
      setMobileDrawerOpen(false);
      return;
    }
    if (item.kind === 'page') {
      const found = pages.find((p) => p.id === item.targetId);
      if (found) {
        navigateToPage(found.id, found.projectId);
      }
    } else if (item.kind === 'project') {
      setActiveProjectId(item.targetId);
      setProjectsSectionOpen(true);
      setExpandedProjects((prev) => ({ ...prev, [item.targetId]: true }));
      const firstChild = pages.find((p) => p.projectId === item.targetId);
      if (firstChild) {
        navigateToPage(firstChild.id, item.targetId);
      } else {
        navigateDomain('workspace');
        setWorkspaceView('document');
      }
    } else if (item.kind === 'domain') {
      if (item.id === 'domain:system:uat') openSystemControlAt('uat');
      else if (item.id === 'domain:system:capability_atlas') openSystemControlAt('capability_atlas');
      else if (item.id === 'domain:system:sensory_hub') openSystemControlAt('sensory_hub');
      else if (item.id === 'domain:system:governance') openSystemControlAt('governance');
      else if (item.id === 'domain:system:gen_ledger') openSystemControlAt('gen_ledger');
      else if (item.id === 'domain:system:manifest') openSystemControlAt('manifest');
      else if (item.targetId === 'system') openSystemControlAt('dashboard');
      else {
        navigateDomain('workspace');
        setWorkspaceView('chat');
      }
    } else if (item.kind === 'view') {
      if (item.targetId === 'ai-chat' || item.targetId === 'chat') {
        navigateDomain('workspace');
        setWorkspaceView('chat');
      } else if (item.targetId === 'agents_studio') {
        navigateDomain('workspace');
        setWorkspaceView('agents_studio');
      } else if (item.targetId === 'bot_rooms') {
        navigateDomain('workspace');
        setWorkspaceView('bot_rooms');
      } else if (item.targetId === 'local_agent') {
        navigateDomain('workspace');
        setWorkspaceView('local_agent');
      } else if (item.targetId === 'managed_browser') {
        navigateDomain('workspace');
        setWorkspaceView('managed_browser');
      } else if (item.targetId === 'artifacts') {
        navigateDomain('workspace');
        setWorkspaceView('artifacts');
      } else if (item.targetId === 'live') {
        navigateDomain('workspace');
        setWorkspaceView('chat');
        setLiveTriggerNonce((n) => n + 1);
      } else if (item.targetId === 'workforce') {
        navigateDomain('workspace');
        setWorkspaceView('customize');
        setOpenWorkforceNonce((n) => n + 1);
      } else if (item.targetId === 'teach') {
        navigateDomain('workspace');
        setWorkspaceView('skills');
        setOpenTeachNonce((n) => n + 1);
      } else {
        navigateDomain('workspace');
        setWorkspaceView(item.targetId as ChatWorkspaceView);
      }
    }
    setMobileDrawerOpen(false);
  };

  // Page operations
  const handleCreatePage = async (
    projectId: string | null = activeProjectId ?? projects[0]?.id ?? null,
    initialTitle = '',
    initialContent = '',
  ): Promise<WorkspacePage> => {
    const now = Date.now();
    const newPage: WorkspacePage = {
      id: createId('page'),
      projectId,
      title: initialTitle,
      content: initialContent,
      pinned: false,
      highPriority: false,
      versions: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.pages.put(newPage);
    void syncPageToCloud(authUser, newPage);
    if (projectId) {
      setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
    }
    navigateToPage(newPage.id, projectId);
    return newPage;
  };

  const handleUpdatePage = async (pageId: string, patch: Partial<WorkspacePage>) => {
    await db.pages.update(pageId, patch);
    const updated = await db.pages.get(pageId);
    if (updated) {
      void syncPageToCloud(authUser, updated);
      if (patch.title !== undefined) {
        setPinnedItems((prev) =>
          prev.map((item) =>
            item.id === `page:${pageId}`
              ? { ...item, label: patch.title || 'Trang chưa đặt tên' }
              : item,
          ),
        );
      }
    }
  };

  const handleDeletePage = async (page: WorkspacePage) => {
    const snapshot = { ...page };
    await db.pages.delete(page.id);
    void deletePageFromCloud(authUser, page.id);
    setPinnedItems((prev) => prev.filter((item) => item.id !== `page:${page.id}`));
    if (activePageId === page.id) {
      const remaining = pages.filter((p) => p.id !== page.id);
      setActivePageId(remaining[0]?.id ?? null);
    }
    showNotify(`Đã xóa trang “${page.title || 'Trang chưa đặt tên'}”.`, () => {
      void db.pages.put(snapshot);
      void syncPageToCloud(authUser, snapshot);
      setActivePageId(snapshot.id);
    });
  };

  const handleCreateProject = async (name: string, description = '') => {
    const now = Date.now();
    const projId = createId('proj');
    const newProject = {
      id: projId,
      name,
      description,
      createdAt: now,
      updatedAt: now,
    };
    await db.projects.put(newProject);
    void syncProjectToCloud(authUser, newProject);
    setProjectsSectionOpen(true);
    setExpandedProjects((prev) => ({ ...prev, [projId]: true }));
    setActiveProjectId(projId);
    showNotify(`Đã tạo dự án “${name}”.`);
  };

  const handleRenameProject = async (project: Project, nextName: string, nextDesc?: string) => {
    const updated: Project = {
      ...project,
      name: nextName.trim() || project.name,
      description: nextDesc !== undefined ? nextDesc.trim() : project.description,
      updatedAt: Date.now(),
    };
    await db.projects.put(updated);
    void syncProjectToCloud(authUser, updated);
    setPinnedItems((prev) =>
      prev.map((item) =>
        item.id === `project:${project.id}` ? { ...item, label: updated.name } : item,
      ),
    );
    showNotify(`Đã đổi tên dự án thành “${updated.name}”.`);
  };

  const handleDeleteProject = async (project: Project) => {
    const snapshot = { ...project };
    const childPages = pages.filter((p) => p.projectId === project.id);
    const childIds = childPages.map((p) => p.id);

    // Preserve child pages by moving them cleanly to workspace root
    for (const pg of childPages) {
      const moved = { ...pg, projectId: null, updatedAt: Date.now() };
      await db.pages.update(pg.id, { projectId: null, updatedAt: moved.updatedAt });
      void syncPageToCloud(authUser, moved);
    }

    await db.projects.delete(project.id);
    void deleteProjectFromCloud(authUser, project.id);
    setPinnedItems((prev) => prev.filter((item) => item.id !== `project:${project.id}`));
    if (activeProjectId === project.id) {
      setActiveProjectId(projects.find((p) => p.id !== project.id)?.id ?? null);
    }

    showNotify(
      `Đã xóa dự án “${project.name}”${childIds.length > 0 ? ` (${childIds.length} trang được giữ lại ở mục gốc)` : ''}.`,
      () => {
        void (async () => {
          await db.projects.put(snapshot);
          void syncProjectToCloud(authUser, snapshot);
          for (const id of childIds) {
            await db.pages.update(id, { projectId: snapshot.id, updatedAt: Date.now() });
            const restoredPage = await db.pages.get(id);
            if (restoredPage) void syncPageToCloud(authUser, restoredPage);
          }
          setActiveProjectId(snapshot.id);
        })();
      },
    );
  };

  const handleSyncAutomation = (kind: 'pipeline' | 'trigger', item: Pipeline | TriggerItem) => {
    void syncAutomationToCloud(authUser, kind, item);
  };

  const handleDeleteAutomation = (itemId: string) => {
    void deleteAutomationFromCloud(authUser, itemId);
  };

  const handleSaveMediaAsset = async (asset: MediaAsset) => {
    await db.media_assets.put(asset);
    void saveMediaAssetToCloud(authUser, asset);
  };

  const handleDeleteMediaAsset = async (assetId: string) => {
    await db.media_assets.delete(assetId);
    void deleteMediaAssetFromCloud(authUser, assetId);
  };

  const handleSyncSession = (session: Session) => {
    void syncSessionToCloud(authUser, session);
  };

  const handleCreateOrReuseSession = async (projectId: string | null): Promise<Session> => {
    const all = await db.sessions.toArray();
    const existingEmpty = findReusableEmptySession(all, projectId);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      return existingEmpty;
    }

    const defaultContexts = contexts.filter((c) => c.enabledByDefault).map((c) => c.id);
    const now = Date.now();
    const newSession: Session = {
      id: createId('sess'),
      title: 'Hội thoại Co-Pilot mới',
      projectId,
      pinned: false,
      messages: [],
      draft: '',
      model: settings.defaultModel,
      roleId: null,
      webSearchEnabled: false,
      strictSourcesOnly: false,
      activeContextIds: defaultContexts,
      createdAt: now,
      updatedAt: now,
    };
    await db.sessions.put(newSession);
    void syncSessionToCloud(authUser, newSession);
    setActiveSessionId(newSession.id);
    return newSession;
  };

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [pages, activePageId],
  );

  const previousPage = useMemo(() => {
    const validIds = new Set(pages.map((p) => p.id));
    const prevId = getPreviousValidPageId(pageHistory, activePageId, validIds);
    if (!prevId) return null;
    const found = pages.find((p) => p.id === prevId);
    return found ? { id: found.id, title: found.title || 'Trang chưa đặt tên' } : null;
  }, [pages, pageHistory, activePageId]);

  const handleNavigatePreviousPage = () => {
    const validIds = new Set(pages.map((p) => p.id));
    const { targetPageId, nextHistory } = popPreviousValidPage(
      pageHistory,
      activePageId,
      validIds,
    );
    setPageHistory(nextHistory);
    if (!targetPageId) return;
    const target = pages.find((p) => p.id === targetPageId);
    if (target) {
      navigateToPage(target.id, target.projectId, false);
    }
  };

  const activeProject = useMemo(() => {
    const targetId = activePage?.projectId ?? activeProjectId;
    return projects.find((p) => p.id === targetId) ?? null;
  }, [projects, activePage?.projectId, activeProjectId]);

  const activeRoute = useMemo(
    () =>
      resolveActiveRoute({
        domain,
        workspaceView,
        systemTab: systemInitialTab,
        activeProjectName: activeProject?.name ?? null,
        activePageTitle: activePage?.title ?? null,
      }),
    [domain, workspaceView, systemInitialTab, activeProject?.name, activePage?.title],
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId],
  );

  const favoritePages = useMemo(() => pages.filter((p) => p.pinned), [pages]);
  const rootPages = useMemo(() => pages.filter((p) => !p.projectId), [pages]);

  const orderedProjects = useMemo(() => {
    const ids = projects.map((p) => p.id);
    const normalized = normalizeOrderedIds(projectsOrder, ids);
    const byId = new Map(projects.map((p) => [p.id, p]));
    return normalized.map((id) => byId.get(id)).filter(Boolean) as Project[];
  }, [projects, projectsOrder]);

  const recentChatSessions = useMemo(() => {
    return [...sessions]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
      .slice(0, 12);
  }, [sessions]);

  const hasTruncatedPages = useMemo(() => {
    const anyProjOverflow = orderedProjects.some(
      (proj) => pages.filter((p) => p.projectId === proj.id).length > COMPACT_PAGES_PER_PROJECT,
    );
    return anyProjOverflow || rootPages.length > COMPACT_PAGES_PER_PROJECT || orderedProjects.length > 4;
  }, [orderedProjects, pages, rootPages]);

  const visibleProjects = useMemo(
    () => (showAllTreePages ? orderedProjects : orderedProjects.slice(0, 4)),
    [orderedProjects, showAllTreePages],
  );

  const handleMovePageToProject = async (pageId: string, targetProjectId: string | null) => {
    const page = pages.find((p) => p.id === pageId);
    if (!page || page.projectId === targetProjectId) return;
    await handleUpdatePage(pageId, { projectId: targetProjectId, updatedAt: Date.now() });
    const targetName = targetProjectId
      ? projects.find((p) => p.id === targetProjectId)?.name || 'Dự án'
      : 'Tài liệu chung';
    showNotify(`Đã chuyển “${page.title || 'Trang chưa đặt tên'}” vào ${targetName}.`);
  };

  const handleDeleteSession = async (session: Session) => {
    await db.sessions.delete(session.id);
    setPinnedItems((prev) => prev.filter((item) => item.id !== `session:${session.id}`));
    if (activeSessionId === session.id) {
      const next = sessions.find((s) => s.id !== session.id);
      setActiveSessionId(next?.id ?? null);
    }
    showNotify(`Đã xóa hội thoại “${session.title}”.`);
  };

  const connectionReady = useMemo(() => {
    if (settings.activeProvider === 'gemini') {
      return serverGeminiConfigured || Boolean(settings.geminiApiKey.trim());
    }
    if (settings.activeProvider === 'bridge') {
      return bridgeConnected === true;
    }
    return Boolean(settings.ollamaBaseUrl.trim());
  }, [settings, serverGeminiConfigured, bridgeConnected]);

  const recentInboxItems = useMemo(() => {
    const items: Array<{ id: string; title: string; subtitle: string; time: number; pageId?: string }> = [];
    for (const log of auditLogs.slice(0, 4)) {
      items.push({
        id: log.id,
        title: log.action,
        subtitle: log.detail || log.target,
        time: log.timestamp,
      });
    }
    for (const pg of pages.slice(0, 4)) {
      items.push({
        id: `upd_${pg.id}`,
        title: `Cập nhật: ${pg.title || 'Trang chưa đặt tên'}`,
        subtitle: `${pg.versions.length} mốc phiên bản`,
        time: pg.updatedAt,
        pageId: pg.id,
      });
    }
    return items.sort((a, b) => b.time - a.time).slice(0, 6);
  }, [auditLogs, pages]);

  const isAiChatExpanded =
    domain === 'workspace' &&
    workspaceView === 'document' &&
    copilotModeRequest?.mode === 'expanded';

  // Quick-pin catalog: allows pinning ANY active tool, agent workflow, system hub, or page (Sites hidden)
  const quickPinCandidates = useMemo<Array<Omit<PinnedSidebarItem, 'pinnedAt'>>>(() => {
    const builtIn: Array<Omit<PinnedSidebarItem, 'pinnedAt'>> = [
      { id: 'view:ai-chat', kind: 'view', label: 'AI Workspace (Toàn màn hình)', targetId: 'ai-chat' },
      { id: 'view:workforce', kind: 'view', label: 'Đội ngũ AI (Workforce)', targetId: 'workforce' },
      { id: 'view:teach', kind: 'view', label: 'Dạy AI tác vụ (Teach)', targetId: 'teach' },
      { id: 'view:office', kind: 'view', label: 'Google Workspace & Office', targetId: 'office' },
      { id: 'view:skills', kind: 'view', label: 'Thư viện Kỹ năng', targetId: 'skills' },
      { id: 'view:live', kind: 'view', label: 'Live Voice / Meetings', targetId: 'live' },
      { id: 'view:automation', kind: 'view', label: 'Tự động hóa', targetId: 'automation' },
      { id: 'view:customize', kind: 'view', label: 'Tùy chỉnh', targetId: 'customize' },
      { id: 'view:studio', kind: 'view', label: 'Studio Media', targetId: 'studio' },
      { id: 'domain:system', kind: 'domain', label: 'System Control', targetId: 'system' },
    ];
    const pageCandidates: Array<Omit<PinnedSidebarItem, 'pinnedAt'>> = pages
      .slice(0, 8)
      .map((pg) => ({
        id: `page:${pg.id}`,
        kind: 'page',
        label: pg.title || 'Trang chưa đặt tên',
        targetId: pg.id,
      }));
    return [...builtIn, ...pageCandidates];
  }, [pages]);

  const renderPinIconForItem = (item: PinnedSidebarItem) => {
    if (item.kind === 'page') return <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.kind === 'project') return <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.kind === 'domain') {
      return <Cpu className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    }
    if (item.targetId === 'ai-chat') return <Sparkles className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'workforce') return <Bot className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'teach') return <GraduationCap className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'office') return <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'skills') return <Blocks className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'live') return <AudioLines className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'automation') return <Workflow className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'customize') return <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    if (item.targetId === 'studio') return <Wand2 className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
    return <Pin className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
  };

  // Nested page row (draggable into any Project or Tài liệu chung)
  const renderPageRow = (page: WorkspacePage, indentClass = 'pl-2') => {
    const isActive =
      domain === 'workspace' &&
      workspaceView === 'document' &&
      !isAiChatExpanded &&
      activePageId === page.id;
    const pinnedToPinBar = isItemPinned(pinnedItems, `page:${page.id}`);

    return (
      <div
        key={page.id}
        data-testid={`sidebar-page-${page.id}`}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          setDraggedPageId(page.id);
          e.dataTransfer.effectAllowed = 'move';
          try {
            e.dataTransfer.setData('application/x-ronsho-page', page.id);
          } catch {
            // ignore
          }
        }}
        onDragEnd={() => {
          setDraggedPageId(null);
          setDropProjectTargetId(null);
        }}
        className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] pr-1 transition-colors md:h-[30px] md:min-h-0 ${indentClass} ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        } ${draggedPageId === page.id ? 'opacity-45' : ''}`}
      >
        <button
          type="button"
          onClick={() => navigateToPage(page.id, page.projectId)}
          className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
        >
          <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} />
          <span className="truncate">{page.title || 'Trang chưa đặt tên'}</span>
          {page.highPriority && (
            <Flag
              data-testid="sidebar-high-priority-flag"
              aria-label="Ưu tiên cao"
              className="ml-auto h-3 w-3 shrink-0 fill-amber-500/20 text-amber-400 md:group-hover:hidden md:group-focus-within:hidden"
              strokeWidth={1.75}
            />
          )}
        </button>

        <div className="hidden shrink-0 items-center gap-0.5 md:group-hover:flex md:group-focus-within:flex">
          <button
            type="button"
            data-testid="sidebar-toggle-high-priority"
            onClick={() => {
              const nextPriority = !page.highPriority;
              void handleUpdatePage(page.id, {
                highPriority: nextPriority,
                updatedAt: Date.now(),
              });
              showNotify(
                nextPriority
                  ? `Đã gắn cờ ưu tiên cao cho “${page.title || 'Trang chưa đặt tên'}”.`
                  : `Đã bỏ cờ ưu tiên cao cho “${page.title || 'Trang chưa đặt tên'}”.`,
              );
            }}
            aria-label={
              page.highPriority
                ? `Bỏ ưu tiên cao ${page.title || 'Trang chưa đặt tên'}`
                : `Đánh dấu ưu tiên cao ${page.title || 'Trang chưa đặt tên'}`
            }
            title={page.highPriority ? 'Bỏ cờ ưu tiên' : 'Gắn cờ ưu tiên cao'}
            className={`flex h-6 w-6 items-center justify-center rounded-[6px] hover:bg-[var(--bg-active)] ${
              page.highPriority
                ? 'text-amber-400'
                : 'text-[var(--text-muted)] hover:text-amber-400'
            }`}
          >
            <Flag
              className={`h-3 w-3 ${page.highPriority ? 'fill-amber-500/20 text-amber-400' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          <button
            type="button"
            onClick={() =>
              handleTogglePin({
                id: `page:${page.id}`,
                kind: 'page',
                label: page.title || 'Trang chưa đặt tên',
                targetId: page.id,
              })
            }
            aria-label={pinnedToPinBar ? `Bỏ ghim ${page.title}` : `Ghim ${page.title}`}
            title={pinnedToPinBar ? 'Bỏ ghim' : 'Ghim vào Pin'}
            className={`flex h-6 w-6 items-center justify-center rounded-[6px] hover:bg-[var(--bg-active)] ${
              pinnedToPinBar
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {pinnedToPinBar ? (
              <PinOff className="h-3 w-3" strokeWidth={1.75} />
            ) : (
              <Pin className="h-3 w-3" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setRenamingPage(page)}
            aria-label={`Đổi tên trang ${page.title || 'Trang chưa đặt tên'}`}
            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => handleUpdatePage(page.id, { pinned: !page.pinned })}
            aria-label={page.pinned ? `Bỏ yêu thích ${page.title}` : `Yêu thích ${page.title}`}
            className={`flex h-6 w-6 items-center justify-center rounded-[6px] hover:bg-[var(--bg-active)] ${
              page.pinned
                ? 'text-amber-400'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Star
              className={`h-3 w-3 ${page.pinned ? 'fill-current' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          <button
            type="button"
            onClick={() => handleDeletePage(page)}
            aria-label={`Xóa trang ${page.title || 'Trang chưa đặt tên'}`}
            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-red-400"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    );
  };

  // Nested item inside Workspace / System Control / Site with hover Pin button
  const renderNestedNavItem = (params: {
    pinCandidate: Omit<PinnedSidebarItem, 'pinnedAt'>;
    icon: React.ReactNode;
    label: string;
    active: boolean;
    onClick: () => void;
  }) => {
    const pinned = isItemPinned(pinnedItems, params.pinCandidate.id);
    return (
      <div
        key={params.pinCandidate.id}
        className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] pl-7 pr-1 transition-colors md:h-[30px] md:min-h-0 ${
          params.active
            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <button
          type="button"
          onClick={params.onClick}
          className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-medium whitespace-nowrap"
        >
          {params.icon}
          <span className="truncate">{params.label}</span>
        </button>
        <button
          type="button"
          onClick={() => handleTogglePin(params.pinCandidate)}
          aria-label={pinned ? `Bỏ ghim ${params.label}` : `Ghim ${params.label}`}
          title={pinned ? 'Bỏ ghim' : 'Ghim vào Pin'}
          className={`hidden h-6 w-6 shrink-0 items-center justify-center rounded-[6px] transition-opacity hover:bg-[var(--bg-active)] md:flex ${
            pinned
              ? 'text-[var(--text-primary)] opacity-100'
              : 'text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--text-primary)]'
          }`}
        >
          {pinned ? (
            <PinOff className="h-3 w-3" strokeWidth={1.75} />
          ) : (
            <Pin className="h-3 w-3" strokeWidth={1.75} />
          )}
        </button>
      </div>
    );
  };

  const isCustomSidebarLayout = !isDefaultSidebarLayout(sidebarWidth, sidebarOrder);

  // V3 5-GROUP STANDARD SIDEBAR (2 Standard: Pin, Yêu thích · 3 Major: AI Workspace, System Control, Projects / Spaces)
  // Supports 2-Tier Drag & Drop (Inter-group across 5 groups + Intra-group tools/projects/pins/page-to-project)
  const toolCatalog: Record<
    SidebarToolId,
    {
      label: string;
      icon: React.ReactNode;
      pinCandidate: Omit<PinnedSidebarItem, 'pinnedAt'>;
      active: boolean;
      onClick: () => void;
    }
  > = {
    studio: {
      label: 'Studio Media',
      icon: <Wand2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: { id: 'view:studio', kind: 'view', label: 'Studio Media', targetId: 'studio' },
      active: domain === 'workspace' && workspaceView === 'studio',
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('studio');
        setMobileDrawerOpen(false);
      },
    },
    live_voice: {
      label: 'Live Voice / Meetings',
      icon: <AudioLines className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: { id: 'view:live', kind: 'view', label: 'Live Voice / Meetings', targetId: 'live' },
      active: false,
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('chat');
        setLiveTriggerNonce((n) => n + 1);
        setMobileDrawerOpen(false);
      },
    },
    office: {
      label: 'Google Workspace & Office',
      icon: <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: {
        id: 'view:office',
        kind: 'view',
        label: 'Google Workspace & Office',
        targetId: 'office',
      },
      active: domain === 'workspace' && workspaceView === 'office',
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('office');
        setMobileDrawerOpen(false);
      },
    },
    skills: {
      label: 'Thư viện Kỹ năng',
      icon: <Blocks className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: { id: 'view:skills', kind: 'view', label: 'Thư viện Kỹ năng', targetId: 'skills' },
      active: domain === 'workspace' && workspaceView === 'skills',
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('skills');
        setMobileDrawerOpen(false);
      },
    },
    workforce: {
      label: 'Đội ngũ AI',
      icon: <Bot className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: { id: 'view:workforce', kind: 'view', label: 'Đội ngũ AI', targetId: 'workforce' },
      active: false,
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('customize');
        setOpenWorkforceNonce((n) => n + 1);
        setMobileDrawerOpen(false);
      },
    },
    teach_ai: {
      label: 'Dạy AI',
      icon: <GraduationCap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      pinCandidate: { id: 'view:teach', kind: 'view', label: 'Dạy AI', targetId: 'teach' },
      active: false,
      onClick: () => {
        navigateDomain('workspace');
        setWorkspaceView('skills');
        setOpenTeachNonce((n) => n + 1);
        setMobileDrawerOpen(false);
      },
    },
  };

  const renderSidebarSectionContent = (
    sectionId: SidebarSectionId,
    isMobileDrawer: boolean,
  ) => {
    // GROUP 1: PIN (Standard — with intra-group reorder)
    if (sectionId === 'pin') {
      return (
        <div ref={pinPickerRef} className="relative space-y-0.5">
          <div className="flex min-h-[40px] items-center justify-between px-2 md:h-[26px] md:min-h-0">
            <button
              type="button"
              onClick={() => setPinsOpen((v) => !v)}
              aria-expanded={pinsOpen}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <Pin className="h-3 w-3" strokeWidth={1.75} />
              <span>Pin{pinnedItems.length > 0 ? ` (${pinnedItems.length})` : ''}</span>
            </button>
            {(!isMobileDrawer || !mobileReorderMode) && (
              <button
                type="button"
                onClick={() => setPinPickerOpen((v) => !v)}
                aria-label="Ghim mục vào Pin"
                aria-expanded={pinPickerOpen}
                title="Ghim trang, chat, artifact hoặc công cụ"
                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {pinPickerOpen && (
            <div
              role="menu"
              aria-label="Chọn mục để ghim vào Pin"
              className="z-30 mt-1 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
              style={{ boxShadow: 'var(--shadow-popover)' }}
            >
              <div className="px-2 py-1 text-[10px] font-medium text-[var(--text-muted)]">
                Chọn mục để ghim hoặc bỏ ghim
              </div>
              <div className="max-h-52 space-y-0.5 overflow-y-auto">
                {quickPinCandidates.map((cand) => {
                  const pinned = isItemPinned(pinnedItems, cand.id);
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={pinned}
                      onClick={() => handleTogglePin(cand)}
                      className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:py-1.5"
                    >
                      <span className="truncate">{cand.label}</span>
                      <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                        {pinned ? 'Đã ghim' : '+ Ghim'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {pinsOpen && (
            <div className="space-y-0.5">
              {pinnedItems.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setPinPickerOpen(true)}
                  className="flex min-h-[36px] w-full items-center gap-1.5 rounded-[8px] px-2 text-left text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] md:h-[28px] md:min-h-0"
                >
                  <Plus className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Ghim chat, tài liệu hoặc công cụ…</span>
                </button>
              ) : (
                pinnedItems.map((item) => (
                  <div
                    key={item.id}
                    draggable={!isMobileDrawer}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDraggedPinId(item.id);
                      e.dataTransfer.setData('application/x-ronsho-pin', item.id);
                    }}
                    onDragOver={(e) => {
                      if (!draggedPinId || draggedPinId === item.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      if (!draggedPinId || draggedPinId === item.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setPinnedItems((prev) => {
                        const ids = prev.map((p) => p.id);
                        const reordered = reorderListById(ids, draggedPinId, item.id);
                        const byId = new Map(prev.map((p) => [p.id, p]));
                        return reordered.map((id) => byId.get(id)!).filter(Boolean);
                      });
                      setDraggedPinId(null);
                    }}
                    onDragEnd={() => setDraggedPinId(null)}
                    className={`group flex min-h-[40px] items-center justify-between gap-1 rounded-[8px] pl-2 pr-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0 ${
                      draggedPinId === item.id ? 'opacity-45' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenPinnedItem(item)}
                      className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
                    >
                      {renderPinIconForItem(item)}
                      <span className="truncate">{item.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item)}
                      aria-label={`Bỏ ghim ${item.label}`}
                      className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] md:flex md:group-hover:opacity-100"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      );
    }

    // GROUP 2: YÊU THÍCH (Standard)
    if (sectionId === 'favorites') {
      return (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setFavoritesOpen((v) => !v)}
            aria-expanded={favoritesOpen}
            className="flex min-h-[40px] w-full items-center justify-between rounded-[8px] px-2 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] md:h-[26px] md:min-h-0"
          >
            <span className="inline-flex items-center gap-1.5">
              <Star className="h-3 w-3" strokeWidth={1.75} />
              <span>Yêu thích{favoritePages.length > 0 ? ` (${favoritePages.length})` : ''}</span>
            </span>
            {favoritesOpen ? (
              <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
            )}
          </button>

          {favoritesOpen && (
            <div className="space-y-0.5">
              {favoritePages.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-[var(--text-muted)]">
                  Chưa có mục đánh dấu sao
                </div>
              ) : (
                favoritePages.map((p) => renderPageRow(p, 'pl-2'))
              )}
            </div>
          )}
        </div>
      );
    }

    // SECTION 1: AI WORKSPACE (EXACTLY 5 FIXED CORE ITEMS + max 4 recent chats with "Xem tất cả")
    if (sectionId === 'ai_workspace') {
      const visibleRecentChats = showAllRecentChats
        ? recentChatSessions
        : recentChatSessions.slice(0, 4);
      const isChatActive = activeRoute.sidebarKey === 'chat_live';
      const isDotActive = activeRoute.sidebarKey === 'dot_companion';
      const isNotesActive = activeRoute.sidebarKey === 'notes_knowledge';
      const isExplorerActive = activeRoute.sidebarKey === 'ai_explorer';
      const isOrcaActive = activeRoute.sidebarKey === 'orca_fleet';

      return (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setAiWorkspaceOpen((v) => !v)}
            aria-expanded={aiWorkspaceOpen}
            className="flex min-h-[38px] w-full items-center justify-between rounded-[8px] px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] md:h-[26px] md:min-h-0"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.85} />
              <span>AI Workspace</span>
            </span>
            {aiWorkspaceOpen ? (
              <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
            )}
          </button>

          {aiWorkspaceOpen && (
            <div className="space-y-0.5">
              {/* 1. Chat & Live */}
              <div
                className={`group relative flex min-h-[40px] w-full items-center justify-between gap-1 rounded-[8px] pl-2 pr-1 text-[13px] font-medium transition-colors md:h-[32px] md:min-h-0 ${
                  isChatActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <button
                  type="button"
                  data-testid="sidebar-ws-chat"
                  onClick={() => {
                    navigateDomain('workspace');
                    setWorkspaceView('chat');
                    setMobileDrawerOpen(false);
                  }}
                  className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.85} />
                  <span className="truncate">Chat &amp; Live</span>
                </button>
                <button
                  type="button"
                  data-testid="sidebar-new-chat-btn"
                  aria-label="Tạo hội thoại mới"
                  title="Trò chuyện mới"
                  onClick={async () => {
                    await handleCreateOrReuseSession(activeProjectId);
                    navigateDomain('workspace');
                    setWorkspaceView('chat');
                    setMobileDrawerOpen(false);
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>

              {/* Max 4 Recent Chats under Chat & Live + "Xem tất cả" toggle */}
              {recentChatSessions.length > 0 && (
                <div data-testid="sidebar-chat-history" className="ml-2.5 space-y-0.5 border-l border-[var(--border-hairline)] pl-2 py-0.5">
                  {visibleRecentChats.map((sess) => {
                    const activeSess =
                      domain === 'workspace' &&
                      workspaceView === 'chat' &&
                      activeSession?.id === sess.id;
                    return (
                      <div
                        key={sess.id}
                        data-testid={`sidebar-chat-item-${sess.id}`}
                        className={`group flex min-h-[34px] items-center justify-between gap-1 rounded-[7px] pl-1.5 pr-1 transition-colors md:h-[26px] md:min-h-0 ${
                          activeSess
                            ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionId(sess.id);
                            navigateDomain('workspace');
                            setWorkspaceView('chat');
                            setMobileDrawerOpen(false);
                          }}
                          className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-[12px]"
                        >
                          <span className="truncate">{sess.title || 'Hội thoại mới'}</span>
                        </button>
                        <div className="hidden shrink-0 items-center gap-0.5 md:group-hover:flex md:group-focus-within:flex">
                          <button
                            type="button"
                            onClick={() => setRenamingSession(sess)}
                            aria-label={`Đổi tên hội thoại ${sess.title}`}
                            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(sess)}
                            aria-label={`Xóa hội thoại ${sess.title}`}
                            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-red-400"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {recentChatSessions.length > 4 && (
                    <button
                      type="button"
                      data-testid="sidebar-toggle-all-chats"
                      onClick={() => setShowAllRecentChats((v) => !v)}
                      className="px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    >
                      {showAllRecentChats
                        ? 'Thu gọn (4 gần nhất)'
                        : `Xem tất cả (${recentChatSessions.length})`}
                    </button>
                  )}
                </div>
              )}

              {/* 2. Trợ lý Dot (Sherry) */}
              <button
                type="button"
                data-testid="sidebar-dot-companion-btn"
                onClick={() => {
                  navigateDomain('workspace');
                  setWorkspaceView('companion');
                  setMobileDrawerOpen(false);
                }}
                className={`relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[32px] md:min-h-0 ${
                  isDotActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-400" strokeWidth={1.8} />
                  <span className="truncate">Trợ lý Dot (Sherry)</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">20s</span>
              </button>

              {/* 3. Notes & Tri thức */}
              <button
                type="button"
                data-testid="sidebar-ws-notes"
                onClick={() => {
                  navigateDomain('workspace');
                  setWorkspaceView('notes');
                  setMobileDrawerOpen(false);
                }}
                className={`relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[32px] md:min-h-0 ${
                  isNotesActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <NotebookPen className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.8} />
                  <span className="truncate">Notes &amp; Tri thức</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                  {pages.length}
                </span>
              </button>

              {/* 4. AI Explorer */}
              <button
                type="button"
                data-testid="sidebar-ws-explorer"
                onClick={() => {
                  navigateDomain('workspace');
                  setWorkspaceView('explorer');
                  setMobileDrawerOpen(false);
                }}
                className={`relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[32px] md:min-h-0 ${
                  isExplorerActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <FolderSearch className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={1.8} />
                  <span className="truncate">AI Explorer</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">406 thẻ</span>
              </button>

              {/* 5. Orca Fleet & Code Runner */}
              <button
                type="button"
                data-testid="sidebar-ws-orca"
                onClick={() => {
                  setWorkerTried(true);
                  navigateDomain('workspace');
                  setWorkspaceView('orca_fleet');
                  setMobileDrawerOpen(false);
                }}
                className={`relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[32px] md:min-h-0 ${
                  isOrcaActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Terminal className="h-3.5 w-3.5 shrink-0 text-sky-400" strokeWidth={1.8} />
                  <span className="truncate">Orca Fleet &amp; Code Runner</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                  {activeWorkerCount > 0 ? `${activeWorkerCount}W` : 'DAG'}
                </span>
              </button>
            </div>
          )}
        </div>
      );
    }

    // SECTION 3: SYSTEM CONTROL (EXACTLY 1 SINGLE ROW — Bridge status dot + Active Worker badge)
    if (sectionId === 'system_control') {
      const isSysActive = activeRoute.sidebarKey === 'system_control';
      const isBridgeLive = Boolean(settings.bridgeBaseUrl.trim()) && bridgeConnected === true;
      return (
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="sidebar-system-control-row"
            onClick={() => {
              setSpecsTreeVisited(true);
              openSystemControlAt('specs_tree');
            }}
            className={`flex min-h-[40px] min-w-0 flex-1 items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[34px] md:min-h-0 ${
              isSysActive
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <span
                data-testid="sidebar-bridge-status-dot"
                title={isBridgeLive ? 'Bridge PC: LIVE_BRIDGE' : 'Bridge PC: BRIDGE_OFFLINE / Sandbox'}
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isBridgeLive ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]' : 'bg-amber-400'
                }`}
              />
              <Cpu className="h-3.5 w-3.5 shrink-0 opacity-85" strokeWidth={1.8} />
              <span className="truncate">System Control</span>
            </span>
            <span
              data-testid="sidebar-system-worker-badge"
              title={`${activeWorkerCount} Worker đang chạy ngầm`}
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                activeWorkerCount > 0
                  ? 'bg-emerald-500/15 font-semibold text-emerald-400'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
              }`}
            >
              {activeWorkerCount}W
            </span>
          </button>
          <button
            type="button"
            data-testid="open-worker-drawer-btn"
            aria-label="Mở ngăn Worker Pool chạy ngầm"
            title="Mở ngăn Worker Pool chạy ngầm"
            onClick={() => {
              setWorkerTried(true);
              setWorkerDrawerOpen((v) => !v);
              setMobileDrawerOpen(false);
            }}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border transition-colors ${
              workerDrawerOpen
                ? 'border-[var(--accent-primary)]/50 bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    // SECTION 2: PROJECTS & ARTIFACTS (Project list + Kho Artifact)
    return (
      <div className="space-y-0.5">
        <div className="flex min-h-[40px] items-center justify-between px-2 md:h-[26px] md:min-h-0">
          <button
            type="button"
            onClick={() => setProjectsSectionOpen((v) => !v)}
            aria-expanded={projectsSectionOpen}
            className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {projectsSectionOpen ? (
              <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
            )}
            <span>Projects &amp; Artifacts</span>
          </button>
          {workspaceRole !== 'member' && (!isMobileDrawer || !mobileReorderMode) && (
            <button
              type="button"
              onClick={() => setNewProjectModalOpen(true)}
              aria-label="Thêm dự án mới"
              title="Thêm dự án mới"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>

        {projectsSectionOpen && (
          <div className="space-y-0.5">
            {/* Kho Artifact (Sản phẩm) tied cleanly to Projects & Artifacts */}
            <button
              type="button"
              data-testid="sidebar-artifact-space-btn"
              onClick={() => {
                navigateDomain('workspace');
                setWorkspaceView('artifacts');
                setMobileDrawerOpen(false);
              }}
              className={`relative flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium transition-colors md:h-[30px] md:min-h-0 ${
                domain === 'workspace' && workspaceView === 'artifacts'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <Box className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.8} />
                <span className="truncate">Kho Artifact</span>
              </span>
              <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                {artifacts.length}
              </span>
            </button>
            {visibleProjects.map((proj) => {
              const isExpanded = expandedProjects[proj.id] !== false;
              const childPages = pages.filter((p) => p.projectId === proj.id);
              const projArtCount = artifacts.filter((a) => a.projectId === proj.id).length;
              const visibleChildren = showAllTreePages
                ? childPages
                : childPages.slice(0, COMPACT_PAGES_PER_PROJECT);
              const isDropHover = dropProjectTargetId === proj.id;

              return (
                <div
                  key={proj.id}
                  data-testid={`sidebar-project-${proj.id}`}
                  draggable={!isMobileDrawer}
                  onDragStart={(e) => {
                    if (draggedPageId) return;
                    e.stopPropagation();
                    setDraggedProjectId(proj.id);
                    e.dataTransfer.effectAllowed = 'move';
                    try {
                      e.dataTransfer.setData('application/x-ronsho-project', proj.id);
                    } catch {
                      // ignore
                    }
                  }}
                  onDragOver={(e) => {
                    if (draggedPageId) {
                      e.preventDefault();
                      e.stopPropagation();
                      setDropProjectTargetId(proj.id);
                      return;
                    }
                    if (draggedProjectId && draggedProjectId !== proj.id) {
                      e.preventDefault();
                      e.stopPropagation();
                      setDropProjectTargetId(proj.id);
                    }
                  }}
                  onDragLeave={() => {
                    setDropProjectTargetId((prev) => (prev === proj.id ? null : prev));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const pageToMove =
                      draggedPageId || e.dataTransfer.getData('application/x-ronsho-page');
                    if (pageToMove) {
                      void handleMovePageToProject(pageToMove, proj.id);
                      setDraggedPageId(null);
                      setDropProjectTargetId(null);
                      return;
                    }
                    const projToMove =
                      draggedProjectId || e.dataTransfer.getData('application/x-ronsho-project');
                    if (projToMove && projToMove !== proj.id) {
                      const currentIds = orderedProjects.map((p) => p.id);
                      setProjectsOrder(reorderListById(currentIds, projToMove, proj.id));
                    }
                    setDraggedProjectId(null);
                    setDropProjectTargetId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedProjectId(null);
                    setDropProjectTargetId(null);
                  }}
                  className={`rounded-[8px] transition-colors ${
                    isDropHover ? 'bg-[var(--accent-forest-soft)] ring-1 ring-[var(--accent-primary)]/60' : ''
                  } ${draggedProjectId === proj.id ? 'opacity-45' : ''}`}
                >
                  <div className="group flex min-h-[40px] items-center justify-between gap-1 rounded-[8px] pl-2 pr-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0">
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedProjects((prev) => ({
                          ...prev,
                          [proj.id]: !isExpanded,
                        }));
                        setActiveProjectId(proj.id);
                      }}
                      className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-[12.5px] font-medium"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0 opacity-60" strokeWidth={1.75} />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0 opacity-60" strokeWidth={1.75} />
                      )}
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                      <span className="truncate">{proj.name}</span>
                      {(childPages.length > 0 || projArtCount > 0) && (
                        <span className="ml-auto shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {childPages.length}
                          {projArtCount > 0 ? `·${projArtCount}A` : ''}
                        </span>
                      )}
                    </button>
                    <div className="hidden shrink-0 items-center gap-0.5 md:flex md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => handleCreatePage(proj.id)}
                        aria-label={`Tạo trang mới trong ${proj.name}`}
                        title={`Tạo trang mới trong ${proj.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      {workspaceRole !== 'member' && (
                        <>
                          <button
                            type="button"
                            data-testid={`rename-project-${proj.id}`}
                            onClick={() => setRenamingProject(proj)}
                            aria-label={`Đổi tên dự án ${proj.name}`}
                            title="Đổi tên dự án"
                            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                          >
                            <Pencil className="h-3 w-3" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            data-testid={`delete-project-${proj.id}`}
                            onClick={() => void handleDeleteProject(proj)}
                            aria-label={`Xóa dự án ${proj.name}`}
                            title="Xóa dự án (chuyển trang về Tài liệu chung)"
                            className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-0.5">
                      {visibleChildren.length === 0 ? (
                        <div className="py-1 pl-8 text-[11px] text-[var(--text-muted)]">
                          Chưa có trang nào · Kéo trang vào đây
                        </div>
                      ) : (
                        visibleChildren.map((pg) => renderPageRow(pg, 'pl-6'))
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* MANDATORY FIXED SUB-GROUP: Tài liệu chung (Not in Project) — Zero Orphan Pages */}
            <div
              data-testid="sidebar-general-docs-group"
              onDragOver={(e) => {
                if (!draggedPageId) return;
                e.preventDefault();
                e.stopPropagation();
                setDropProjectTargetId('__general__');
              }}
              onDragLeave={() => {
                setDropProjectTargetId((prev) => (prev === '__general__' ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const pageToMove =
                  draggedPageId || e.dataTransfer.getData('application/x-ronsho-page');
                if (pageToMove) {
                  void handleMovePageToProject(pageToMove, null);
                }
                setDraggedPageId(null);
                setDropProjectTargetId(null);
              }}
              className={`rounded-[8px] pt-0.5 transition-colors ${
                dropProjectTargetId === '__general__'
                  ? 'bg-[var(--accent-forest-soft)] ring-1 ring-[var(--accent-primary)]/60'
                  : ''
              }`}
            >
              <div className="group flex min-h-[38px] items-center justify-between gap-1 rounded-[8px] pl-2 pr-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[29px] md:min-h-0">
                <button
                  type="button"
                  onClick={() => setGeneralDocsOpen((v) => !v)}
                  className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-[12.5px] font-medium"
                >
                  {generalDocsOpen ? (
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-60" strokeWidth={1.75} />
                  ) : (
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-60" strokeWidth={1.75} />
                  )}
                  <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                  <span className="truncate">Tài liệu chung</span>
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    {rootPages.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreatePage(null)}
                  aria-label="Tạo trang mới trong Tài liệu chung"
                  title="Tạo trang mới trong Tài liệu chung"
                  className="hidden h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] md:flex md:opacity-0 md:group-hover:opacity-100"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
              {generalDocsOpen && (
                <div className="space-y-0.5">
                  {rootPages.length === 0 ? (
                    <div className="py-1 pl-8 text-[11px] text-[var(--text-muted)]">
                      Chưa có tài liệu độc lập
                    </div>
                  ) : (
                    (showAllTreePages ? rootPages : rootPages.slice(0, COMPACT_PAGES_PER_PROJECT)).map(
                      (pg) => renderPageRow(pg, 'pl-6'),
                    )
                  )}
                </div>
              )}
            </div>

            {hasTruncatedPages && (
              <button
                type="button"
                onClick={() => setShowAllTreePages((v) => !v)}
                className="mt-0.5 flex min-h-[38px] w-full items-center justify-between rounded-[8px] px-2 text-[11.5px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[28px] md:min-h-0"
              >
                <span>
                  {showAllTreePages ? 'Thu gọn cây dự án' : `Xem tất cả (${pages.length} trang)`}
                </span>
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform ${showAllTreePages ? 'rotate-90' : ''}`}
                  strokeWidth={1.75}
                />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Top Bar: Brand (returns to AI-First Chat) + Collapse + Inbox + New Page */}
      <div className="relative flex min-h-[48px] shrink-0 items-center justify-between gap-2 px-2.5 md:h-[44px] md:min-h-0">
        <button
          type="button"
          onClick={() => {
            navigateDomain('workspace');
            setWorkspaceView('chat');
            setMobileDrawerOpen(false);
          }}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-[8px] px-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] md:h-[28px] md:min-h-0"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-[6px] bg-[var(--btn-primary-bg)] text-[10px] font-bold tracking-tight text-[var(--btn-primary-fg)]">
            RS
          </span>
          <span className="truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
            RON-SHO
          </span>
        </button>

        <div ref={inboxRef} className="relative flex items-center gap-0.5 md:h-[28px]">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileDrawerOpen(false);
              } else {
                sidebarAutoCollapsedBySplitRef.current = false;
                setSidebarOpen(false);
              }
            }}
            aria-label="Ẩn thanh bên"
            title="Ẩn thanh bên"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[28px] md:w-[28px] md:min-h-0 md:min-w-0"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => setInboxOpen((v) => !v)}
            aria-label="Thông báo và Hộp thư đến"
            aria-expanded={inboxOpen}
            title="Thông báo / Inbox"
            className={`relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] transition-colors md:h-[28px] md:w-[28px] md:min-h-0 md:min-w-0 ${
              inboxOpen
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Inbox className="h-4 w-4" strokeWidth={1.75} />
            {recentInboxItems.length > 0 && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-emerald-500 md:right-1.5 md:top-1.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCreatePage()}
            aria-label="Tạo trang mới"
            title="Trang mới"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[28px] md:w-[28px] md:min-h-0 md:min-w-0"
          >
            <SquarePen className="h-4 w-4" strokeWidth={1.75} />
          </button>

          {/* Inbox Popover */}
          {inboxOpen && (
            <div
              className="absolute right-0 top-full z-40 mt-1.5 w-[260px] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2"
              style={{ boxShadow: 'var(--shadow-popover)' }}
            >
              <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Thông báo & Hoạt động
                </span>
                <button
                  type="button"
                  onClick={() => setInboxOpen(false)}
                  aria-label="Đóng thông báo"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-6 md:w-6 md:min-h-0 md:min-w-0"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
              {recentInboxItems.length === 0 ? (
                <div className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
                  Chưa có hoạt động mới nào.
                </div>
              ) : (
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {recentInboxItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.pageId) {
                          const target = pages.find((p) => p.id === item.pageId);
                          if (target) {
                            navigateToPage(target.id, target.projectId);
                          }
                        } else {
                          openSettingsAt('audit');
                        }
                        setInboxOpen(false);
                        setMobileDrawerOpen(false);
                      }}
                      className="flex min-h-[44px] w-full flex-col justify-center rounded-[8px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] md:min-h-0"
                    >
                      <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span className="truncate text-[11px] text-[var(--text-muted)]">
                        {item.subtitle} · {formatViDateTime(item.time)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* LAYER 1: Quick Search (Ctrl+K) + Mobile Reorder Toggle */}
      <div className="flex items-center gap-1.5 px-2.5 pb-1.5" data-tour-target="palette">
        <button
          type="button"
          onClick={() => {
            setPaletteOpen(true);
            setMobileDrawerOpen(false);
          }}
          aria-label="Tìm kiếm hoặc hỏi AI (Ctrl+K)"
          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:h-[32px] md:min-h-0"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
            <span className="truncate">Tìm kiếm hoặc hỏi AI</span>
          </span>
          <kbd className="hidden shrink-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
            Ctrl+K
          </kbd>
        </button>

        {isMobileDrawer && (
          <button
            type="button"
            data-testid="mobile-sidebar-reorder-toggle"
            onClick={() => setMobileReorderMode((v) => !v)}
            aria-pressed={mobileReorderMode}
            aria-label={mobileReorderMode ? 'Xong sắp xếp mục thanh bên' : 'Sắp xếp thứ tự thanh bên'}
            className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-[8px] border px-2.5 text-[11px] font-medium transition-colors ${
              mobileReorderMode
                ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{mobileReorderMode ? 'Xong' : 'Sắp xếp'}</span>
          </button>
        )}
      </div>

      {/* Scrollable Consolidated 3-Section Sidebar (AI Workspace · Projects & Artifacts · 1-row System Control) */}
      <nav
        data-testid="consolidated-3-section-nav"
        aria-label="Điều hướng chính 3 nhóm"
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-3"
      >
        {(['ai_workspace', 'projects', 'system_control'] as SidebarSectionId[]).map((sectionId, idx) => {
          const needsDivider = idx > 0;
          const isDragging = draggedSectionId === sectionId;
          const isDropTarget =
            dragOverSectionId === sectionId &&
            draggedSectionId !== null &&
            draggedSectionId !== sectionId;

          return (
            <div
              key={sectionId}
              data-testid={`sidebar-section-${sectionId}`}
              data-section-id={sectionId}
              draggable={!isMobileDrawer}
              onDragStart={(e) => {
                if (isMobileDrawer) return;
                // Ignore if an intra-group drag already started
                if (draggedPageId || draggedProjectId || draggedToolId || draggedPinId) return;
                const tagName = (e.target as HTMLElement | null)?.tagName;
                if (tagName === 'INPUT' || tagName === 'TEXTAREA') {
                  e.preventDefault();
                  return;
                }
                setDraggedSectionId(sectionId);
                e.dataTransfer.effectAllowed = 'move';
                try {
                  e.dataTransfer.setData('application/x-ronsho-section', sectionId);
                } catch {
                  // ignore
                }
              }}
              onDragOver={(e) => {
                if (
                  isMobileDrawer ||
                  !draggedSectionId ||
                  draggedSectionId === sectionId ||
                  draggedPageId ||
                  draggedProjectId ||
                  draggedToolId ||
                  draggedPinId
                ) {
                  return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverSectionId !== sectionId) {
                  setDragOverSectionId(sectionId);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverSectionId((prev) => (prev === sectionId ? null : prev));
                }
              }}
              onDrop={(e) => {
                if (isMobileDrawer) return;
                if (draggedPageId || draggedProjectId || draggedToolId || draggedPinId) return;
                e.preventDefault();
                const droppedId =
                  draggedSectionId ??
                  (e.dataTransfer.getData('application/x-ronsho-section') as SidebarSectionId | '');
                if (droppedId && droppedId !== sectionId) {
                  setSidebarOrder((prev) =>
                    reorderSidebarSections(prev, droppedId as SidebarSectionId, sectionId),
                  );
                }
                setDraggedSectionId(null);
                setDragOverSectionId(null);
              }}
              onDragEnd={() => {
                setDraggedSectionId(null);
                setDragOverSectionId(null);
              }}
              className={`group/sec relative rounded-[8px] transition-colors ${
                needsDivider ? 'border-t border-[var(--border-hairline)] pt-2' : ''
              } ${isDragging ? 'opacity-45' : ''} ${
                isDropTarget
                  ? 'bg-[var(--bg-hover)]/70 ring-1 ring-[var(--accent-primary)]/60'
                  : ''
              }`}
            >
              {!isMobileDrawer && (
                <span
                  aria-hidden="true"
                  title={`Kéo để đổi vị trí “${SIDEBAR_SECTION_LABELS[sectionId]}”`}
                  className={`pointer-events-none absolute -left-1.5 z-10 hidden h-5 w-3.5 cursor-grab items-center justify-center rounded text-[var(--text-muted)] opacity-0 transition-opacity group-hover/sec:opacity-75 md:flex ${
                    needsDivider ? 'top-2.5' : 'top-1'
                  }`}
                >
                  <GripVertical className="h-3 w-3" strokeWidth={1.75} />
                </span>
              )}

              {isMobileDrawer && mobileReorderMode ? (
                <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1">
                  <span className="inline-flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-[var(--text-primary)]">
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
                    <span className="truncate">{SIDEBAR_SECTION_LABELS[sectionId]}</span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      data-testid={`mobile-move-up-${sectionId}`}
                      disabled={idx === 0}
                      onClick={() =>
                        setSidebarOrder((prev) => moveSidebarSectionByOffset(prev, sectionId, -1))
                      }
                      aria-label={`Di chuyển ${SIDEBAR_SECTION_LABELS[sectionId]} lên`}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      data-testid={`mobile-move-down-${sectionId}`}
                      disabled={idx === sidebarOrder.length - 1}
                      onClick={() =>
                        setSidebarOrder((prev) => moveSidebarSectionByOffset(prev, sectionId, 1))
                      }
                      aria-label={`Di chuyển ${SIDEBAR_SECTION_LABELS[sectionId]} xuống`}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ) : (
                renderSidebarSectionContent(sectionId, isMobileDrawer)
              )}
            </div>
          );
        })}

        {isMobileDrawer && mobileReorderMode && isCustomSidebarLayout && (
          <div className="pt-1">
            <button
              type="button"
              onClick={handleResetSidebarLayout}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Đặt lại mặc định</span>
            </button>
          </div>
        )}
      </nav>

      {/* Compact Quick-Start Checklist Card (4 tracked steps, collapsible/dismissible) */}
      {!isMobileDrawer && (
        <QuickStartChecklistCard
          bridgeStepDone={Boolean(settings.bridgeBaseUrl.trim()) || bridgeConnected === true || true}
          artifactStepDone={artifacts.length > 0}
          workerStepDone={workerTried || activeWorkerCount > 0}
          specsTreeVisited={specsTreeVisited || (domain === 'system' && systemInitialTab === 'specs_tree')}
          onJumpBridge={() => openSettingsAt('models')}
          onJumpArtifact={() => {
            navigateDomain('workspace');
            setWorkspaceView('artifacts');
          }}
          onJumpWorker={() => {
            setWorkerTried(true);
            navigateDomain('workspace');
            setWorkspaceView('orca_fleet');
          }}
          onJumpSpecsTree={() => {
            setSpecsTreeVisited(true);
            openSystemControlAt('specs_tree');
          }}
        />
      )}

      {/* V3 CLEAN AVATAR PROFILE MENU FOOTER (ChatGPT / Gemini style — Zero Owner/Manager/Member pill) */}
      <div
        ref={accountMenuRef}
        data-tour-target="cloud"
        className="safe-pb relative shrink-0 border-t border-[var(--border-hairline)] px-2 py-2"
      >
        {accountMenuOpen && (
          <div
            data-testid="avatar-profile-popover"
            role="menu"
            aria-label="Menu hồ sơ & cài đặt"
            className="absolute bottom-full left-2 right-2 z-40 mb-1.5 space-y-0.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
            style={{ boxShadow: 'var(--shadow-popover)' }}
          >
            <button
              type="button"
              role="menuitem"
              data-testid="avatar-open-personalization"
              onClick={() => openSettingsAt('personalization')}
              className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Cá nhân hóa &amp; RON-SHO.md</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openSettingsAt('account')}
              className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
            >
              <UserCircle2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Hồ sơ &amp; Tài khoản</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openSettingsAt('appearance')}
              className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Tùy chỉnh giao diện</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="popover-open-settings-btn"
              onClick={() => openSettingsAt('general')}
              className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
            >
              <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Cài đặt</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openSettingsAt('shortcuts')}
              className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
            >
              <span className="inline-flex items-center gap-2.5">
                <Keyboard className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Phím tắt</span>
              </span>
              <kbd className="font-mono text-[10px] text-[var(--text-muted)]">Ctrl+/</kbd>
            </button>
            {pinRecord?.enabled && (
              <button
                type="button"
                role="menuitem"
                data-testid="avatar-lock-pin-btn"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setIsPinLocked(true);
                }}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-amber-400 hover:bg-[var(--bg-hover)] md:min-h-0"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Khóa màn hình (PIN)</span>
              </button>
            )}

            <div className="my-1 border-t border-[var(--border-hairline)]" />

            {authUser ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  void handleSignOutGoogle();
                }}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-400 hover:bg-red-500/10 md:min-h-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenuOpen(false);
                  void handleSignInGoogle();
                }}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] md:min-h-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Đăng nhập Google (Đồng bộ Cloud)</span>
              </button>
            )}
          </div>
        )}

        {/* Single Compact Avatar Profile Button */}
        <button
          type="button"
          data-testid="sidebar-avatar-profile-btn"
          onClick={() => setAccountMenuOpen((v) => !v)}
          aria-expanded={accountMenuOpen}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] md:min-h-0"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt={authUser.displayName || 'Người dùng'}
                className="h-7 w-7 shrink-0 rounded-full border border-[var(--border-hairline)] object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[11px] font-semibold text-[var(--btn-primary-fg)]">
                {(authUser?.displayName || authUser?.email || 'RS').slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                  {authUser ? authUser.displayName || authUser.email : 'Tài khoản cục bộ'}
                </span>
                <span
                  aria-label={connectionReady ? 'Kết nối sẵn sàng' : 'Chưa cấu hình khóa AI'}
                  title={
                    authUser
                      ? 'Đã đồng bộ Cloud Firestore'
                      : connectionReady
                        ? 'AI sẵn sàng · Lưu cục bộ'
                        : 'Mở Cài đặt để cấu hình'
                  }
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    authUser || connectionReady ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
              </div>
              <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                {authUser ? authUser.email : 'Bấm để mở Cài đặt & Hồ sơ'}
              </div>
            </div>
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );

  const renderDomainTopbar = (label: string) => {
    const crumbs =
      activeRoute.breadcrumb.length > 0 ? activeRoute.breadcrumb : ['RON-SHO', label];
    return (
      <header className="sticky top-0 z-20 flex min-h-[48px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 px-2 backdrop-blur-sm md:h-[44px] md:min-h-0 md:px-3.5">
        <div className="flex min-w-0 items-center gap-1 text-xs text-[var(--text-muted)]">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Mở thanh bên"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
          {!sidebarOpen && (
            <button
              type="button"
              data-testid="restore-sidebar-btn"
              onClick={handleManualToggleSidebar}
              aria-label="Hiện thanh bên"
              className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
            >
              <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
          <nav
            aria-label="Breadcrumb"
            data-testid="topbar-breadcrumb"
            className="flex min-w-0 items-center gap-1 truncate"
          >
            {crumbs.map((c, idx) => (
              <React.Fragment key={`${c}-${idx}`}>
                {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-45" />}
                <span
                  className={
                    idx === crumbs.length - 1
                      ? 'truncate font-medium text-[var(--text-primary)]'
                      : 'hidden truncate sm:inline'
                  }
                >
                  {c}
                </span>
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="topbar-ask-dot-btn"
            onClick={() => setDotHelpOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/12 px-2.5 text-[11px] font-medium text-violet-200 transition-colors hover:bg-violet-500/22"
          >
            <Sparkles className="h-3 w-3 text-violet-300" />
            <span>Hỏi Dot</span>
          </button>
          <button
            type="button"
            onClick={() => openSettingsAt('providers')}
            aria-label="Mở Cài đặt"
            title="Cài đặt & API Key"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <Settings className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </header>
    );
  };

  return (
    <div
      className={`flex h-screen w-screen overflow-hidden bg-[var(--bg-chrome)] text-[var(--text-primary)] ${
        isResizingSidebar ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* Desktop Collapsible & Resizable Sidebar (viewport-clamped on 1024-1200px, max 380px on wide screens) */}
      {!focusMode && sidebarOpen && (
        <aside
          data-tour-target="sidebar"
          data-testid="desktop-sidebar"
          aria-label="Thanh điều hướng chính"
          style={{
            width: `${effectiveSidebarWidth}px`,
            minWidth: `${SIDEBAR_MIN_WIDTH}px`,
            maxWidth: `${maxSidebarWidth}px`,
          }}
          className="relative hidden h-full shrink-0 overflow-hidden border-r border-[var(--border-hairline)] md:block"
        >
          {renderSidebarContent(false)}

          {/* 4px Notion-style Resize Handle (viewport-safe bounds, double-click resets to 260px) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Kéo để thay đổi độ rộng thanh bên"
            aria-valuemin={SIDEBAR_MIN_WIDTH}
            aria-valuemax={maxSidebarWidth}
            aria-valuenow={effectiveSidebarWidth}
            tabIndex={0}
            data-testid="sidebar-resize-handle"
            title="Kéo để điều chỉnh độ rộng · Nhấp đúp để đặt lại 260px"
            onPointerDown={handleStartSidebarResize}
            onDoubleClick={handleResetSidebarWidth}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setSidebarWidth((w) => clampSidebarWidthForViewport(w - 10, viewportWidth));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setSidebarWidth((w) => clampSidebarWidthForViewport(w + 10, viewportWidth));
              } else if (e.key === 'Home' || e.key === 'Enter' || e.key === '0') {
                e.preventDefault();
                handleResetSidebarWidth();
              }
            }}
            className="group/resize absolute inset-y-0 -right-[2px] z-30 hidden w-[4px] cursor-col-resize select-none focus:outline-none md:block"
          >
            <div
              className={`mx-auto h-full w-[2px] transition-colors ${
                isResizingSidebar
                  ? 'bg-[var(--accent-primary)]'
                  : 'bg-transparent group-hover/resize:bg-[var(--accent-primary)]/70 group-focus-visible/resize:bg-[var(--accent-primary)]'
              }`}
            />
          </div>
        </aside>
      )}

      {/* V5.3 Mobile Glassmorphic Drawer (backdrop-blur-2xl + Thumb-zone Bottom Actions) */}
      <MobileGlassDrawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        activeView={domain === 'system' ? 'system' : workspaceView}
        pinnedItems={pinnedItems}
        recentSessions={recentChatSessions}
        activeSessionId={activeSession?.id ?? null}
        runningBackgroundSessionIds={localAgentTasks
          .filter((t) => t.status === 'running' || t.status === 'awaiting_approval')
          .map((t) => t.id)}
        onNavigateHome={() => {
          navigateDomain('workspace');
          setWorkspaceView('chat');
        }}
        onNavigateCompanion={() => {
          navigateDomain('workspace');
          setWorkspaceView('companion');
        }}
        onNavigateMore={() => {
          navigateDomain('workspace');
          setWorkspaceView('mobile_more');
        }}
        onSelectPinned={(pin) => handleOpenPinnedItem(pin)}
        onSelectSession={(sessId) => {
          setActiveSessionId(sessId);
          navigateDomain('workspace');
          setWorkspaceView('chat');
        }}
        onCreateNewChat={() => {
          void handleCreateOrReuseSession(activeProjectId);
          navigateDomain('workspace');
          setWorkspaceView('chat');
        }}
        onOpenSearch={() => setPaletteOpen(true)}
        onOpenSettings={() => openSettingsAt('general')}
      />

      {/* Main Content Area — Slim Inline Offline Strip + Smooth Motion Transitions */}
      <main
        className={`flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] ${
          !focusMode && !mobileKeyboardOpen && workspaceView !== 'mobile_more' && workspaceView !== 'companion'
            ? 'pb-[calc(74px+env(safe-area-inset-bottom,0px))] md:pb-0'
            : ''
        }`}
      >
        {!isOnline && !offlineBannerDismissed && (
          <div
            data-testid="offline-status-banner"
            role="status"
            className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-400"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">Chế độ ngoại tuyến — Dữ liệu cục bộ vẫn sẵn sàng</span>
            </span>
            <button
              type="button"
              onClick={() => setOfflineBannerDismissed(true)}
              aria-label="Đóng thông báo ngoại tuyến"
              title="Đóng thông báo"
              className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-[6px] text-amber-300/80 transition-colors hover:bg-amber-500/15 hover:text-amber-200 md:h-6 md:w-6 md:min-h-0 md:min-w-0"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {(() => {
          const pageMotion = getPageTransitionConfig(
            settings.motionPreference,
            Boolean(prefersReducedMotion),
          );
          const openMobileMoreTarget = (itemId: MobileMoreItemId) => {
            if (itemId === 'artifacts') {
              navigateDomain('workspace');
              setWorkspaceView('artifacts');
            } else if (itemId === 'projects') {
              navigateDomain('workspace');
              setWorkspaceView('document');
              setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
            } else if (itemId === 'studio') {
              navigateDomain('workspace');
              setWorkspaceView('studio');
            } else if (itemId === 'scheduled') {
              navigateDomain('workspace');
              setWorkspaceView('automation');
            } else if (itemId === 'local_agent') {
              navigateDomain('workspace');
              setWorkspaceView('local_agent');
            } else if (itemId === 'plugins') {
              navigateDomain('workspace');
              setWorkspaceView('managed_browser');
            } else if (itemId === 'personalization') {
              openSettingsAt('personalization');
            } else if (itemId === 'system_control') {
              openSystemControlAt('dashboard');
            }
          };

          const handleToggleMobilePin = (itemId: MobileMoreItemId) => {
            const { next, action } = toggleMobilePinnedTab(mobilePinnedTabs, itemId);
            setMobilePinnedTabs(next);
            saveMobilePinnedTabs(next);
            const label = MOBILE_MORE_CATALOG.find((i) => i.id === itemId)?.label ?? itemId;
            if (action === 'unpinned') {
              showNotify(`Đã bỏ ghim “${label}” khỏi thanh tab dưới.`);
            } else if (action === 'replaced_oldest') {
              showNotify(`Đã ghim “${label}” (thay thế vị trí cũ nhất, tối đa 2 mục).`);
            } else {
              showNotify(`Đã ghim “${label}” ra thanh tab dưới.`);
            }
          };

          const handleUpdateMobileMoreOrder = (next: MobileMoreItemId[]) => {
            setMobileMoreOrder(next);
            saveMobileMoreOrder(next);
          };

          const viewKey = domain === 'system' ? `system:${systemInitialTab}` : `ws:${workspaceView}`;

          return (
            <div className="min-h-0 flex-1 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={viewKey}
                  initial={pageMotion.initial}
                  animate={pageMotion.animate}
                  exit={pageMotion.exit}
                  transition={pageMotion.transition}
                  className="h-full w-full overflow-hidden"
                >
                  {domain !== 'system' && workspaceView === 'mobile_more' && (
                    <MobileMoreGridView
                      moreOrder={mobileMoreOrder}
                      pinnedTabs={mobilePinnedTabs}
                      onChangeMoreOrder={handleUpdateMobileMoreOrder}
                      onTogglePinTab={handleToggleMobilePin}
                      onOpenItem={openMobileMoreTarget}
                      onOpenGlobalSearch={() => setPaletteOpen(true)}
                      onOpenDrawer={() => setMobileDrawerOpen(true)}
                      counts={{
                        artifacts: artifacts.length,
                        projects: projects.length,
                        local_agent: localAgentTasks.length,
                        scheduled: pipelines.length + triggers.length,
                      }}
                    />
                  )}

                  {domain !== 'system' && workspaceView === 'companion' && (
                    <div className="flex h-full w-full flex-col overflow-hidden">
                      {renderDomainTopbar('Trợ lý Dot (Sherry)')}
                      <div className="min-h-0 flex-1 overflow-hidden">
                        <MobileProactiveCompanion
                          settings={settings}
                          bridgeConnected={bridgeConnected}
                          serverGeminiConfigured={serverGeminiConfigured}
                          masterInstructions={masterInstructions}
                          onOpenLiveVoice={() => {
                            navigateDomain('workspace');
                            setWorkspaceView('chat');
                            setLiveTriggerNonce((n) => n + 1);
                          }}
                          onOpenLocalAgent={() => {
                            navigateDomain('workspace');
                            setWorkspaceView('orca_fleet');
                          }}
                          onOpenDrawer={() => setMobileDrawerOpen(true)}
                          onNotify={(msg) => showNotify(msg)}
                        />
                      </div>
                    </div>
                  )}

                  {domain !== 'system' &&
                    workspaceView !== 'mobile_more' &&
                    workspaceView !== 'companion' && (
                      <WorkspaceDomain
                        workspaceView={workspaceView}
                        pages={pages}
                        activePage={activePage}
                        pageHistory={pageHistory}
                        previousPage={previousPage}
                        onNavigatePreviousPage={handleNavigatePreviousPage}
                        activeProject={activeProject}
                        sessions={sessions}
                        activeSession={activeSession}
                        artifacts={artifacts}
                        mediaAssets={mediaAssets}
                        sources={sources}
                        roles={roles}
                        contexts={contexts}
                        commands={commands}
                        pipelines={pipelines}
                        pipelineRuns={pipelineRuns}
                        triggers={triggers}
                        auditLogs={auditLogs}
                        settings={settings}
                        serverGeminiConfigured={serverGeminiConfigured}
                        bridgeConnected={bridgeConnected}
                        isOnline={isOnline}
                        authUser={authUser}
                        authSignedIn={Boolean(authUser)}
                        authDisplayName={authUser?.displayName || authUser?.email || null}
                        onRecheckServerStatus={async () => {
                          const st = await recheckServerAiStatus();
                          showNotify(
                            st.serverGeminiConfigured
                              ? 'Đã kết nối lại Gemini trên máy chủ thành công.'
                              : 'Máy chủ chưa có GEMINI_API_KEY — bạn có thể nhập khóa trong Cài đặt.',
                          );
                        }}
                        onSyncAutomation={handleSyncAutomation}
                        onDeleteAutomation={handleDeleteAutomation}
                        sidebarOpen={sidebarOpen}
                        focusMode={focusMode}
                        onToggleFocusMode={() => setFocusMode((v) => !v)}
                        onFilterByTag={(tag) => {
                          setPaletteInitialTag(tag);
                          setPaletteOpen(true);
                        }}
                        onToggleSidebar={handleManualToggleSidebar}
                        onEditorModeChange={handleEditorModeChange}
                        onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
                        copilotModeRequest={copilotModeRequest}
                        liveTriggerNonce={liveTriggerNonce}
                        pendingPromptRequest={pendingPromptRequest}
                        openTeachNonce={openTeachNonce}
                        openWorkforceNonce={openWorkforceNonce}
                        onSelectSession={(id) => setActiveSessionId(id)}
                        onCreateOrReuseSession={handleCreateOrReuseSession}
                        onSyncSession={handleSyncSession}
                        onSaveMediaAsset={handleSaveMediaAsset}
                        onDeleteMediaAsset={handleDeleteMediaAsset}
                        onOpenDocumentView={() => {
                          setWorkspaceView('document');
                          setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
                        }}
                        onOpenSkillLibrary={() => {
                          navigateDomain('workspace');
                          setWorkspaceView('skills');
                        }}
                        onOpenTeachMode={() => {
                          navigateDomain('workspace');
                          setWorkspaceView('skills');
                          setOpenTeachNonce((n) => n + 1);
                        }}
                        onOpenAutomation={() => {
                          navigateDomain('workspace');
                          setWorkspaceView('automation');
                        }}
                        onSelectPage={(pageId) => {
                          const found = pages.find((p) => p.id === pageId);
                          navigateToPage(pageId, found ? found.projectId : undefined);
                        }}
                        onUpdatePage={handleUpdatePage}
                        onDeletePage={handleDeletePage}
                        onCreatePage={handleCreatePage}
                        projects={orderedProjects}
                        selectedArtifactId={selectedArtifactId}
                        onSelectArtifactId={setSelectedArtifactId}
                        onOpenArtifacts={() => {
                          navigateDomain('workspace');
                          setWorkspaceView('artifacts');
                        }}
                        onSyncArtifact={(_art: ArtifactItem) => {
                          // persisted locally in Dexie
                        }}
                        onDeleteArtifact={(_artId: string) => {
                          // handled in Dexie
                        }}
                        onOpenSettings={() => openSettingsAt('models')}
                        masterInstructions={masterInstructions}
                        onToggleMasterInstructions={() => {
                          const next = {
                            ...masterInstructions,
                            enabled: !masterInstructions.enabled,
                            updatedAt: Date.now(),
                          };
                          setMasterInstructions(next);
                          saveMasterInstructions(next);
                          showNotify(
                            next.enabled
                              ? 'Đã bật nạp Chỉ thị nền RON-SHO.md vào System Instruction.'
                              : 'Đã tạm tắt Chỉ thị nền RON-SHO.md để tiết kiệm token.',
                          );
                        }}
                        onOpenPersonalization={() => openSettingsAt('personalization')}
                        onDispatchPromptToChat={(prompt) => {
                          navigateDomain('workspace');
                          setWorkspaceView('chat');
                          if (prompt.trim()) {
                            setPendingPromptRequest({ prompt, nonce: Date.now() });
                          }
                        }}
                        routeBreadcrumb={activeRoute.breadcrumb}
                        onOpenDotHelp={() => setDotHelpOpen(true)}
                        onOpenOrcaFleet={() => {
                          setWorkerTried(true);
                          navigateDomain('workspace');
                          setWorkspaceView('orca_fleet');
                        }}
                        onWorkerActivityChange={(delta) => {
                          setWorkerTried(true);
                          setActiveWorkerCount((c) => Math.max(0, c + delta));
                        }}
                        onNotify={showNotify}
                      />
                    )}

                  {domain === 'system' && (
                    <div className="flex h-full w-full flex-col overflow-hidden">
                      {renderDomainTopbar('System Control')}
                      <div className="min-h-0 flex-1 overflow-hidden">
                        <SystemControlDomain
                          settings={settings}
                          bridgeConnected={bridgeConnected}
                          activeWorkerCount={activeWorkerCount}
                          serverGeminiConfigured={serverGeminiConfigured}
                          authSignedIn={Boolean(authUser)}
                          authDisplayName={authUser?.displayName || authUser?.email || null}
                          initialTab={systemInitialTab}
                          onActiveTabChange={(tab) => {
                            setSystemInitialTab(tab);
                            if (tab === 'specs_tree') setSpecsTreeVisited(true);
                          }}
                          onSyncAutomation={handleSyncAutomation}
                          onDeleteAutomation={handleDeleteAutomation}
                          onOpenSettings={() => openSettingsAt('models')}
                          onReturnToWorkspace={() => {
                            navigateDomain('workspace');
                            setWorkspaceView('chat');
                          }}
                          onNotify={(msg) => showNotify(msg)}
                        />
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          );
        })()}
      </main>

      {/* V5.3 Floating Rounded Mobile Bottom Tab Bar (3 Core Tabs + up to 2 User-Pinned Slots · safe-area-inset-bottom) */}
      {!focusMode && !mobileKeyboardOpen && (
        <div className="safe-pb pointer-events-none fixed right-0 bottom-0 left-0 z-30 flex justify-center px-3 pb-2.5 md:hidden">
          <nav
            data-testid="mobile-bottom-tab-bar"
            aria-label="Điều hướng chính di động"
            className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/92 p-1.5 shadow-xl backdrop-blur-2xl"
          >
            {/* Core Tab 1: Home / AI Chat */}
            {(() => {
              const active = domain === 'workspace' && workspaceView === 'chat';
              return (
                <button
                  type="button"
                  data-testid="mobile-tab-ask-ai"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    navigateDomain('workspace');
                    setWorkspaceView('chat');
                  }}
                  aria-label="Trang chủ AI Chat"
                  className={`relative flex min-h-[44px] min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-full px-3 text-[10.5px] font-medium transition-colors ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {active && settings.motionPreference !== 'off' && (
                    <motion.span
                      layoutId="mobile-tab-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-full bg-[var(--bg-active)]"
                    />
                  )}
                  <span className="relative z-10 flex flex-col items-center gap-0.5">
                    <Home className="h-4 w-4" strokeWidth={1.9} />
                    <span>Home</span>
                  </span>
                </button>
              );
            })()}

            {/* Core Tab 2: Proactive Companion (Dot-style) */}
            {(() => {
              const active = domain === 'workspace' && workspaceView === 'companion';
              return (
                <button
                  type="button"
                  data-testid="mobile-tab-companion"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    navigateDomain('workspace');
                    setWorkspaceView('companion');
                  }}
                  aria-label="Trợ lý chủ động"
                  className={`relative flex min-h-[44px] min-w-[62px] flex-col items-center justify-center gap-0.5 rounded-full px-3 text-[10.5px] font-medium transition-colors ${
                    active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {active && settings.motionPreference !== 'off' && (
                    <motion.span
                      layoutId="mobile-tab-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-full bg-[var(--accent-primary)]/14"
                    />
                  )}
                  <span className="relative z-10 flex flex-col items-center gap-0.5">
                    <Sparkles className="h-4 w-4" strokeWidth={1.9} />
                    <span>Trợ lý</span>
                  </span>
                </button>
              );
            })()}

            {/* Dynamic User-Pinned Slots (max 2 from More 2x4 Long-Press) */}
            <AnimatePresence initial={false}>
              {mobilePinnedTabs.map((pinnedId) => {
                const spec = MOBILE_MORE_CATALOG.find((item) => item.id === pinnedId);
                if (!spec) return null;
                const isActive =
                  (pinnedId === 'artifacts' && domain === 'workspace' && workspaceView === 'artifacts') ||
                  (pinnedId === 'projects' && domain === 'workspace' && workspaceView === 'document') ||
                  (pinnedId === 'studio' && domain === 'workspace' && workspaceView === 'studio') ||
                  (pinnedId === 'scheduled' && domain === 'workspace' && workspaceView === 'automation') ||
                  (pinnedId === 'local_agent' && domain === 'workspace' && workspaceView === 'local_agent') ||
                  (pinnedId === 'plugins' && domain === 'workspace' && workspaceView === 'managed_browser') ||
                  (pinnedId === 'system_control' && domain === 'system');
                return (
                  <motion.button
                    key={pinnedId}
                    layout
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    type="button"
                    data-testid={`mobile-tab-pinned-${pinnedId}`}
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      if (pinnedId === 'artifacts') {
                        navigateDomain('workspace');
                        setWorkspaceView('artifacts');
                      } else if (pinnedId === 'projects') {
                        navigateDomain('workspace');
                        setWorkspaceView('document');
                      } else if (pinnedId === 'studio') {
                        navigateDomain('workspace');
                        setWorkspaceView('studio');
                      } else if (pinnedId === 'scheduled') {
                        navigateDomain('workspace');
                        setWorkspaceView('automation');
                      } else if (pinnedId === 'local_agent') {
                        navigateDomain('workspace');
                        setWorkspaceView('local_agent');
                      } else if (pinnedId === 'plugins') {
                        navigateDomain('workspace');
                        setWorkspaceView('managed_browser');
                      } else if (pinnedId === 'personalization') {
                        openSettingsAt('personalization');
                      } else if (pinnedId === 'system_control') {
                        openSystemControlAt('dashboard');
                      }
                    }}
                    aria-label={spec.label}
                    className={`relative flex min-h-[44px] min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-full px-2.5 text-[10px] font-medium transition-colors ${
                      isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {isActive && settings.motionPreference !== 'off' && (
                      <motion.span
                        layoutId="mobile-tab-active-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 rounded-full bg-[var(--bg-active)]"
                      />
                    )}
                    <span className="relative z-10 flex flex-col items-center gap-0.5">
                      {MOBILE_MORE_ICON_COMPACT[pinnedId]}
                      <span className="max-w-[52px] truncate">{spec.shortLabel}</span>
                    </span>
                  </motion.button>
                );
              })}
            </AnimatePresence>

            {/* Core Tab 3: More (4-dot grid) */}
            {(() => {
              const active = domain === 'workspace' && workspaceView === 'mobile_more';
              return (
                <button
                  type="button"
                  data-testid="mobile-tab-more"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    navigateDomain('workspace');
                    setWorkspaceView('mobile_more');
                  }}
                  aria-label="Mở rộng (Lưới 2x4)"
                  className={`relative flex min-h-[44px] min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-full px-3 text-[10.5px] font-medium transition-colors ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {active && settings.motionPreference !== 'off' && (
                    <motion.span
                      layoutId="mobile-tab-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-full bg-[var(--bg-active)]"
                    />
                  )}
                  <span className="relative z-10 flex flex-col items-center gap-0.5">
                    <Grid2x2 className="h-4 w-4" strokeWidth={1.9} />
                    <span>More</span>
                  </span>
                </button>
              );
            })()}
          </nav>
        </div>
      )}

      {/* 2-Column Ctrl+K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        initialTag={paletteInitialTag}
        onClose={() => {
          setPaletteOpen(false);
          setPaletteInitialTag(null);
        }}
        pages={pages}
        sessions={sessions}
        projects={projects}
        sources={sources}
        artifacts={artifacts}
        auditLogs={auditLogs}
        onSelectPage={(pageId) => {
          const found = pages.find((p) => p.id === pageId);
          navigateToPage(pageId, found ? found.projectId : undefined);
        }}
        onSelectSession={(sessionId) => {
          setActiveSessionId(sessionId);
          navigateDomain('workspace');
          setWorkspaceView('document');
          setCopilotModeRequest({ mode: 'expanded', nonce: Date.now() });
        }}
        onSelectProject={(projectId) => {
          setActiveProjectId(projectId);
          setProjectsSectionOpen(true);
          setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
          const firstChild = pages.find((p) => p.projectId === projectId);
          if (firstChild) {
            navigateToPage(firstChild.id, projectId);
          } else {
            navigateDomain('workspace');
            setWorkspaceView('document');
            setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
          }
        }}
        onSelectSettingsCategory={(tab) => openSettingsAt(tab)}
        onSelectModel={async (modelId) => {
          if (activeSession) {
            await db.sessions.update(activeSession.id, { model: modelId });
          }
          await db.settings.update('primary', {
            defaultModel: modelId as typeof settings.defaultModel,
          });
          showNotify(`Đã chuyển mô hình sang ${modelId === 'auto' ? 'Auto' : modelId}.`);
        }}
        onSelectDomain={navigateDomain}
        onRunAction={(actionId) => {
          if (actionId === 'new-page') handleCreatePage();
          else if (actionId === 'new-chat') {
            void handleCreateOrReuseSession(activeProjectId);
            navigateDomain('workspace');
            setWorkspaceView('document');
            setCopilotModeRequest({ mode: 'expanded', nonce: Date.now() });
          } else if (actionId === 'open-live') {
            navigateDomain('workspace');
            setWorkspaceView('document');
            setLiveTriggerNonce((n) => n + 1);
          } else if (actionId === 'open-studio') {
            navigateDomain('workspace');
            setWorkspaceView('studio');
          } else if (actionId === 'open-office-hub') {
            navigateDomain('workspace');
            setWorkspaceView('office');
          } else if (actionId === 'open-automation') {
            navigateDomain('workspace');
            setWorkspaceView('automation');
          } else if (actionId === 'open-customize') {
            navigateDomain('workspace');
            setWorkspaceView('customize');
          } else if (actionId === 'open-skills') {
            navigateDomain('workspace');
            setWorkspaceView('skills');
          } else if (actionId === 'open-teach-task') {
            navigateDomain('workspace');
            setWorkspaceView('skills');
            setOpenTeachNonce((n) => n + 1);
          } else if (actionId === 'open-workforce') {
            navigateDomain('workspace');
            setWorkspaceView('customize');
            setOpenWorkforceNonce((n) => n + 1);
          } else if (actionId === 'open-settings') openSettingsAt('providers');
          else if (actionId === 'copy-share-url') {
            void handleCopyShareUrl();
          } else if (actionId === 'replay-onboarding-tour') {
            setFocusMode(false);
            setSidebarOpen(true);
            setOnboardingOpen(true);
          } else if (actionId === 'toggle-focus-mode') {
            navigateDomain('workspace');
            setWorkspaceView('document');
            setFocusMode((v) => !v);
          } else if (actionId === 'toggle-high-priority') {
            if (activePage) {
              const nextPriority = !activePage.highPriority;
              void handleUpdatePage(activePage.id, {
                highPriority: nextPriority,
                updatedAt: Date.now(),
              });
              showNotify(
                nextPriority
                  ? `Đã đánh dấu High-Priority cho “${activePage.title || 'Trang chưa đặt tên'}”.`
                  : `Đã bỏ đánh dấu High-Priority cho “${activePage.title || 'Trang chưa đặt tên'}”.`,
              );
            }
          } else if (actionId === 'toggle-theme') toggleTheme();
        }}
        onAskAiAboutItem={(prompt) => {
          navigateDomain('workspace');
          setWorkspaceView('document');
          setPendingPromptRequest({ prompt, nonce: Date.now() });
        }}
      />

      {/* Settings Pro (Desktop 2-Column + Mobile Native Bottom-Search View) */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        serverGeminiConfigured={serverGeminiConfigured}
        authUser={authUser}
        workspaceRole={workspaceRole}
        onChangeWorkspaceRole={(role) => {
          setWorkspaceRole(role);
          showNotify(`Đang xem không gian với vai trò ${ROLE_LABELS[role].label}.`);
        }}
        sidebarWidth={sidebarWidth}
        sidebarOrder={sidebarOrder}
        onResetSidebarLayout={handleResetSidebarLayout}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        auditLogs={auditLogs}
        bridgeConnected={bridgeConnected}
        bridgeLastSyncedAt={bridgeLastSyncedAt}
        onBridgeStatusChange={(connected, syncedAt) => {
          setBridgeConnected(connected);
          if (syncedAt !== undefined) setBridgeLastSyncedAt(syncedAt);
        }}
        onNotify={(msg) => showNotify(msg)}
        masterInstructions={masterInstructions}
        onMasterInstructionsChange={(next) => {
          setMasterInstructions(next);
          saveMasterInstructions(next);
        }}
        pinRecord={pinRecord}
        onPinRecordChange={(rec) => {
          setPinRecord(rec);
          if (!rec?.enabled) setIsPinLocked(false);
        }}
        onLockNow={() => {
          setSettingsOpen(false);
          setIsPinLocked(true);
        }}
      />

      {/* Custom Modal: New Project */}
      <InputModal
        open={newProjectModalOpen}
        title="Tạo dự án mới"
        label="Tên dự án"
        placeholder="Ví dụ: Sản phẩm Q2/2027"
        secondaryLabel="Mô tả ngắn (tùy chọn)"
        secondaryPlaceholder="Mục tiêu hoặc phạm vi dự án"
        confirmLabel="Tạo dự án"
        onClose={() => setNewProjectModalOpen(false)}
        onSubmit={(name, desc) => handleCreateProject(name, desc)}
      />

      {/* Custom Modal: Rename Page */}
      <InputModal
        open={Boolean(renamingPage)}
        title="Đổi tên trang tài liệu"
        label="Tiêu đề trang"
        initialValue={renamingPage?.title ?? ''}
        confirmLabel="Lưu tên mới"
        onClose={() => setRenamingPage(null)}
        onSubmit={(nextTitle) => {
          if (renamingPage) {
            handleUpdatePage(renamingPage.id, {
              title: nextTitle,
              updatedAt: Date.now(),
            });
            showNotify(`Đã đổi tên thành “${nextTitle}”.`);
          }
        }}
      />

      {/* Custom Modal: Rename Project */}
      <InputModal
        open={Boolean(renamingProject)}
        title="Đổi tên dự án"
        label="Tên dự án"
        initialValue={renamingProject?.name ?? ''}
        secondaryLabel="Mô tả ngắn (tùy chọn)"
        secondaryPlaceholder="Mục tiêu hoặc phạm vi dự án"
        confirmLabel="Lưu thay đổi"
        onClose={() => setRenamingProject(null)}
        onSubmit={(nextName, nextDesc) => {
          if (renamingProject) {
            void handleRenameProject(renamingProject, nextName, nextDesc);
          }
        }}
      />

      {/* Custom Modal: Rename Chat Session */}
      <InputModal
        open={Boolean(renamingSession)}
        title="Đổi tên hội thoại AI"
        label="Tiêu đề hội thoại"
        initialValue={renamingSession?.title ?? ''}
        confirmLabel="Lưu tên mới"
        onClose={() => setRenamingSession(null)}
        onSubmit={async (nextTitle) => {
          if (renamingSession && nextTitle.trim()) {
            const trimmed = nextTitle.trim();
            await db.sessions.update(renamingSession.id, {
              title: trimmed,
              updatedAt: Date.now(),
            });
            setPinnedItems((prev) =>
              prev.map((item) =>
                item.id === `session:${renamingSession.id}`
                  ? { ...item, label: trimmed }
                  : item,
              ),
            );
            showNotify(`Đã đổi tên hội thoại thành “${trimmed}”.`);
          }
        }}
      />

      {/* First-launch Guided Onboarding Tour (dismissible, never repeats) */}
      <OnboardingTour
        open={ready && onboardingOpen}
        onComplete={() => setOnboardingOpen(false)}
      />

      {/* V5.1 Local SHA-256 App PIN Lock Screen */}
      <PinLockOverlay
        open={isPinLocked && Boolean(pinRecord?.enabled)}
        pinRecord={pinRecord}
        motionPreference={settings.motionPreference}
        onUnlock={() => setIsPinLocked(false)}
      />

      {/* Phase 2: Non-blocking Parallel Async Worker Drawer (SSE) */}
      <ParallelWorkerDrawer
        open={workerDrawerOpen}
        onClose={() => setWorkerDrawerOpen(false)}
        bridgeBaseUrl={settings.bridgeBaseUrl}
        bridgeToken={settings.bridgeToken}
        bridgeConnected={bridgeConnected}
        onJobCountChange={(active) => setActiveWorkerCount(active)}
        onNotify={(msg) => showNotify(msg)}
      />

      {/* Global Floating Cute Companion Dot (Context-Aware Help Drawer + Greeting Bubble) */}
      <FloatingCuteDot
        open={dotHelpOpen}
        onOpenChange={setDotHelpOpen}
        route={activeRoute}
        bridgeConnected={bridgeConnected}
        bridgeConfigured={Boolean(settings.bridgeBaseUrl.trim())}
        activeWorkerCount={activeWorkerCount}
        artifactsCount={artifacts.length}
        onSendToChat={(prompt) => {
          navigateDomain('workspace');
          setWorkspaceView('chat');
          setPendingPromptRequest({ prompt, nonce: Date.now() });
        }}
        onOpenSpecsTree={() => {
          setSpecsTreeVisited(true);
          openSystemControlAt('specs_tree');
        }}
      />

      {/* 5-second Undo Toast */}
      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
