import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AudioLines,
  Blocks,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileSpreadsheet,
  FileText,
  Flag,
  Folder,
  Globe,
  GraduationCap,
  Inbox,
  LayoutGrid,
  LogIn,
  LogOut,
  Moon,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Star,
  Sun,
  Trash2,
  Users,
  Wand2,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react';
import { InputModal, ToastBar, type ToastMessage } from './components/Modal';
import {
  hasCompletedOnboarding,
  OnboardingTour,
} from './components/OnboardingTour';
import { fetchServerAiStatus } from './core/aiGateway';
import {
  deleteAutomationFromCloud,
  deleteMediaAssetFromCloud,
  deletePageFromCloud,
  deleteProjectFromCloud,
  fetchCloudWorkspace,
  saveMediaAssetToCloud,
  subscribeCloudPages,
  syncAutomationToCloud,
  syncPageToCloud,
  syncProjectToCloud,
  syncSessionToCloud,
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
  ChatWorkspaceView,
  DomainId,
  MediaAsset,
  Pipeline,
  Project,
  Session,
  TriggerItem,
  WorkspacePage,
  WorkspaceRole,
} from './core/types';
import {
  getPreviousValidPageId,
  popPreviousValidPage,
  pushPageHistory,
} from './core/workspaceV3';
import { useOnlineStatus } from './core/usePWAInstall';
import { WorkspaceDomain } from './domains/ai-chat';
import { SettingsModal } from './domains/ai-chat/SettingsModal';
import { SitesDomain } from './domains/sites';
import { SystemControlDomain } from './domains/system-control';
import {
  auth,
  googleWorkspaceSignIn,
  workspaceSignOut,
} from './lib/firebase';

function parseDomainFromHash(): DomainId {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'system') return 'system';
  if (raw === 'sites') return 'sites';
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
  const [ready, setReady] = useState(false);
  const [domain, setDomain] = useState<DomainId>(() => parseDomainFromHash());
  const [workspaceView, setWorkspaceView] = useState<ChatWorkspaceView>('document');
  const [systemInitialTab, setSystemInitialTab] = useState<'checkpoints' | 'uat' | 'runtime'>('checkpoints');
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole>(() => loadWorkspaceRole());

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);

  // Expanded Workspace & System Control by default so projects, agents & checkpoints are immediately reachable
  const [openGroups, setOpenGroups] = useState<{
    workspace: boolean;
    system: boolean;
    site: boolean;
  }>({
    workspace: true,
    system: true,
    site: false,
  });

  const [projectsSectionOpen, setProjectsSectionOpen] = useState(true);
  const [favoritesOpen, setFavoritesOpen] = useState(true);
  const [pinsOpen, setPinsOpen] = useState(true);
  const [pinPickerOpen, setPinPickerOpen] = useState(false);
  const [pinnedItems, setPinnedItems] = useState<PinnedSidebarItem[]>(() => loadPinnedItems());

  const [showAllTreePages, setShowAllTreePages] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({
    proj_ops_dec: true,
    proj_career_q1: true,
    proj_ronsho_build: true,
  });

  // Cross-tier workspace signals (AI Chat fullscreen, Live Voice / Meetings, Ctrl+K Ask AI)
  const [copilotModeRequest, setCopilotModeRequest] = useState<{
    mode: 'split' | 'expanded';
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
  const [settingsTab, setSettingsTab] = useState<'providers' | 'backup' | 'audit'>('providers');
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState<boolean | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);

  // Custom modal states (zero window.prompt / alert)
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [renamingPage, setRenamingPage] = useState<WorkspacePage | null>(null);
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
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

  const isOnline = useOnlineStatus();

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

  // Close Inbox & Pin Picker popovers on outside click or Escape
  useEffect(() => {
    if (!inboxOpen && !pinPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (inboxOpen && inboxRef.current && !inboxRef.current.contains(e.target as Node)) {
        setInboxOpen(false);
      }
      if (pinPickerOpen && pinPickerRef.current && !pinPickerRef.current.contains(e.target as Node)) {
        setPinPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInboxOpen(false);
        setPinPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [inboxOpen, pinPickerOpen]);

  // Subscribe to Firebase Google Auth and merge Firestore workspace silently on sign-in
  useEffect(() => {
    let unsubCloudPages: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (unsubCloudPages) {
        unsubCloudPages();
        unsubCloudPages = null;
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

          const remoteProjIds = new Set(snapshot.projects.map((p) => p.id));
          const remotePageIds = new Set(snapshot.pages.map((p) => p.id));
          const remoteSessIds = new Set(snapshot.sessions.map((s) => s.id));
          const remoteAssetIds = new Set(snapshot.mediaAssets.map((a) => a.id));
          const remotePipeIds = new Set(remotePipelines.map((p) => p.id));
          const remoteTrigIds = new Set(remoteTriggers.map((t) => t.id));

          const [localProjs, localPages, localSessions, localAssets, localPipes, localTrigs] =
            await Promise.all([
              db.projects.toArray(),
              db.pages.toArray(),
              db.sessions.toArray(),
              db.media_assets.toArray(),
              db.pipelines.toArray(),
              db.triggers.toArray(),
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

          // Attach live Firestore page listener only after auth & initial profile ensure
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
        } catch (err) {
          console.error('Firestore initial sync error:', err);
        }
      })();
    });
    return () => {
      unsubscribe();
      if (unsubCloudPages) unsubCloudPages();
    };
  }, []);

  // Live Dexie Queries
  const settings =
    useLiveQuery(() => db.settings.get('primary'), [], DEFAULT_SETTINGS) ?? DEFAULT_SETTINGS;
  const pages = useLiveQuery(() => db.pages.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), [], []) ?? [];
  const sessions =
    useLiveQuery(() => db.sessions.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const artifacts = useLiveQuery(() => db.artifacts.toArray(), [], []) ?? [];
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

  // Sync Dark / Light theme on <html> (Notion AI Minimalist Editorial Palette)
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#191919');
    } else {
      root.classList.remove('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#f7f7f5');
    }
  }, [settings.theme]);

  // Sync 3-Domain switcher with URL hash (#workspace, #system, #sites)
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

  // Global Ctrl+K / Cmd+K shortcut + Escape to exit Focus Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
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

  const openSettingsAt = (tab: 'providers' | 'backup' | 'audit' = 'providers') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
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
    if (item.kind === 'page') {
      const found = pages.find((p) => p.id === item.targetId);
      if (found) {
        navigateToPage(found.id, found.projectId);
      }
    } else if (item.kind === 'project') {
      setActiveProjectId(item.targetId);
      setOpenGroups((prev) => ({ ...prev, workspace: true }));
      setExpandedProjects((prev) => ({ ...prev, [item.targetId]: true }));
      const firstChild = pages.find((p) => p.projectId === item.targetId);
      if (firstChild) {
        navigateToPage(firstChild.id, item.targetId);
      } else {
        navigateDomain('workspace');
        setWorkspaceView('document');
        setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
      }
    } else if (item.kind === 'domain') {
      navigateDomain(item.targetId as DomainId);
      if (item.targetId === 'workspace') {
        setWorkspaceView('document');
        setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
      }
    } else if (item.kind === 'view') {
      if (item.targetId === 'ai-chat') {
        navigateDomain('workspace');
        setWorkspaceView('document');
        setCopilotModeRequest({ mode: 'expanded', nonce: Date.now() });
      } else if (item.targetId === 'live') {
        navigateDomain('workspace');
        setWorkspaceView('document');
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
    setOpenGroups((prev) => ({ ...prev, workspace: true }));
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

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId],
  );

  const favoritePages = useMemo(() => pages.filter((p) => p.pinned), [pages]);
  const rootPages = useMemo(() => pages.filter((p) => !p.projectId), [pages]);

  const hasTruncatedPages = useMemo(() => {
    const anyProjOverflow = projects.some(
      (proj) => pages.filter((p) => p.projectId === proj.id).length > COMPACT_PAGES_PER_PROJECT,
    );
    return anyProjOverflow || rootPages.length > COMPACT_PAGES_PER_PROJECT || projects.length > 3;
  }, [projects, pages, rootPages]);

  const visibleProjects = useMemo(
    () => (showAllTreePages ? projects : projects.slice(0, 3)),
    [projects, showAllTreePages],
  );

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

  // Quick-pin catalog: allows pinning ANY workspace tool, agent workflow, system domain, site/studio, or page
  const quickPinCandidates = useMemo<Array<Omit<PinnedSidebarItem, 'pinnedAt'>>>(() => {
    const builtIn: Array<Omit<PinnedSidebarItem, 'pinnedAt'>> = [
      { id: 'view:ai-chat', kind: 'view', label: 'AI Chat', targetId: 'ai-chat' },
      { id: 'view:workforce', kind: 'view', label: 'Đội ngũ AI (Workforce)', targetId: 'workforce' },
      { id: 'view:teach', kind: 'view', label: 'Dạy AI tác vụ (Teach)', targetId: 'teach' },
      { id: 'view:office', kind: 'view', label: 'Google Workspace & Office', targetId: 'office' },
      { id: 'view:skills', kind: 'view', label: 'Thư viện Kỹ năng', targetId: 'skills' },
      { id: 'view:live', kind: 'view', label: 'Live Voice / Meetings', targetId: 'live' },
      { id: 'view:automation', kind: 'view', label: 'Tự động hóa', targetId: 'automation' },
      { id: 'view:customize', kind: 'view', label: 'Tùy chỉnh', targetId: 'customize' },
      { id: 'view:studio', kind: 'view', label: 'Studio Media', targetId: 'studio' },
      { id: 'domain:system', kind: 'domain', label: 'System Control', targetId: 'system' },
      { id: 'domain:sites', kind: 'domain', label: 'Site', targetId: 'sites' },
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
      if (item.targetId === 'system') return <Cpu className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
      if (item.targetId === 'sites') return <Globe className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
      return <LayoutGrid className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />;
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

  // Nested page row (strict 30px desktop / 44px mobile)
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
        className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] pr-1 transition-colors md:h-[30px] md:min-h-0 ${indentClass} ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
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
              className="ml-auto h-3 w-3 shrink-0 fill-amber-500/20 text-amber-400"
              strokeWidth={1.75}
            />
          )}
        </button>

        <div className="flex shrink-0 items-center gap-0.5 md:hidden md:group-hover:flex md:group-focus-within:flex">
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
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] transition-opacity hover:bg-[var(--bg-active)] ${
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

  // Clean Nested 3-Block Sidebar (Locked 270px on Desktop)
  // Startup view shows ONLY: Search · Workspace · System Control · Site · Yêu thích · Pin · Cài đặt
  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Top Bar: Brand + 3 Compact Icons (28px height on Desktop) */}
      <div className="relative flex h-[44px] shrink-0 items-center justify-between gap-2 px-2.5">
        <button
          type="button"
          onClick={() => {
            navigateDomain('workspace');
            setWorkspaceView('document');
            setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
            setMobileDrawerOpen(false);
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] px-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] md:h-[28px] md:min-h-0"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-[6px] bg-[var(--btn-primary-bg)] text-[10px] font-bold tracking-tight text-[var(--btn-primary-fg)]">
            RS
          </span>
          <span className="truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
            RON-SHO
          </span>
        </button>

        <div ref={inboxRef} className="relative flex h-[28px] items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileDrawerOpen(false);
              } else {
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
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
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
                  className="rounded-[6px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
                      className="flex w-full flex-col rounded-[8px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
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

      {/* Unified Search Gateway (32px height on Desktop) */}
      <div className="px-2.5 pb-2" data-tour-target="palette">
        <button
          type="button"
          onClick={() => {
            setPaletteOpen(true);
            setMobileDrawerOpen(false);
          }}
          aria-label="Tìm kiếm hoặc hỏi AI (Ctrl+K)"
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:h-[32px] md:min-h-0"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
            <span className="truncate">Tìm kiếm hoặc hỏi AI</span>
          </span>
          <kbd className="hidden shrink-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Scrollable Nested System Blocks + Yêu thích + Pin */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-3">
        {/* 3 BIG NESTED SYSTEM BLOCKS (All collapsed by default on startup) */}
        <nav aria-label="Không gian lõi" className="space-y-0.5">
          {/* BLOCK 1: WORKSPACE */}
          <div>
            <div
              className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] px-1.5 transition-colors md:h-[30px] md:min-h-0 ${
                domain === 'workspace' && workspaceView !== 'studio'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((prev) => ({ ...prev, workspace: !prev.workspace }))
                }
                aria-expanded={openGroups.workspace}
                aria-label="Mở rộng hoặc thu gọn Workspace"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {openGroups.workspace ? (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenGroups((prev) => ({ ...prev, workspace: !prev.workspace }));
                  navigateDomain('workspace');
                  setWorkspaceView('document');
                  setCopilotModeRequest({ mode: 'split', nonce: Date.now() });
                }}
                className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-semibold"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreatePage()}
                aria-label="Tạo trang mới trong Workspace"
                title="Trang mới"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] group-hover:opacity-100 focus:opacity-100"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {openGroups.workspace && (
              <div className="mt-0.5 space-y-0.5">
                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:ai-chat',
                    kind: 'view',
                    label: 'AI Chat',
                    targetId: 'ai-chat',
                  },
                  icon: <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'AI Chat',
                  active: isAiChatExpanded,
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('document');
                    setCopilotModeRequest({ mode: 'expanded', nonce: Date.now() });
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:live',
                    kind: 'view',
                    label: 'Live Voice / Meetings',
                    targetId: 'live',
                  },
                  icon: <AudioLines className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Live Voice / Meetings',
                  active: false,
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('document');
                    setLiveTriggerNonce((n) => n + 1);
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:office',
                    kind: 'view',
                    label: 'Google Workspace & Office',
                    targetId: 'office',
                  },
                  icon: <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Google Workspace & Office',
                  active: domain === 'workspace' && workspaceView === 'office',
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('office');
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:studio',
                    kind: 'view',
                    label: 'Studio Media',
                    targetId: 'studio',
                  },
                  icon: <Wand2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Studio Media',
                  active: domain === 'workspace' && workspaceView === 'studio',
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('studio');
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:automation',
                    kind: 'view',
                    label: 'Tự động hóa',
                    targetId: 'automation',
                  },
                  icon: <Workflow className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Tự động hóa',
                  active: domain === 'workspace' && workspaceView === 'automation',
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('automation');
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:skills',
                    kind: 'view',
                    label: 'Thư viện Kỹ năng',
                    targetId: 'skills',
                  },
                  icon: <Blocks className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Thư viện Kỹ năng',
                  active: domain === 'workspace' && workspaceView === 'skills',
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('skills');
                    setMobileDrawerOpen(false);
                  },
                })}

                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'view:customize',
                    kind: 'view',
                    label: 'Tùy chỉnh',
                    targetId: 'customize',
                  },
                  icon: <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
                  label: 'Tùy chỉnh',
                  active: domain === 'workspace' && workspaceView === 'customize',
                  onClick: () => {
                    navigateDomain('workspace');
                    setWorkspaceView('customize');
                    setMobileDrawerOpen(false);
                  },
                })}

                {/* Teamspaces & Team Role Switcher inside Workspace */}
                <div className="pt-2">
                  <div className="mb-2 space-y-1 pl-7 pr-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        <span>Vai trò nhóm</span>
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        {ROLE_LABELS[workspaceRole].short}
                      </span>
                    </div>
                    <div
                      data-testid="sidebar-role-switcher"
                      role="group"
                      aria-label="Chọn vai trò nhóm làm việc"
                      className="grid grid-cols-3 gap-0.5 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5"
                    >
                      {(['owner', 'manager', 'member'] as WorkspaceRole[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setWorkspaceRole(r);
                            showNotify(`Đang xem không gian với vai trò ${ROLE_LABELS[r].label}.`);
                          }}
                          title={ROLE_LABELS[r].desc}
                          className={`rounded-[5px] py-1 text-center text-[10.5px] font-medium transition-colors ${
                            workspaceRole === r
                              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {ROLE_LABELS[r].short}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex h-[26px] items-center justify-between pl-7 pr-1">
                    <button
                      type="button"
                      onClick={() => setProjectsSectionOpen((v) => !v)}
                      className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {projectsSectionOpen ? (
                        <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
                      ) : (
                        <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
                      )}
                      <span>Dự án & Tài liệu</span>
                    </button>
                    {workspaceRole !== 'member' && (
                      <button
                        type="button"
                        onClick={() => setNewProjectModalOpen(true)}
                        aria-label="Thêm dự án mới"
                        title="Thêm dự án mới"
                        className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>

                  {projectsSectionOpen && (
                    <div className="space-y-0.5">
                      {visibleProjects.map((proj) => {
                        const isExpanded = expandedProjects[proj.id] !== false;
                        const childPages = pages.filter((p) => p.projectId === proj.id);
                        const visibleChildren = showAllTreePages
                          ? childPages
                          : childPages.slice(0, COMPACT_PAGES_PER_PROJECT);

                        return (
                          <div key={proj.id}>
                            <div className="group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] pl-7 pr-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0">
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
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5 md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100">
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
                                      title="Xóa dự án (giữ lại các trang)"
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
                                  <div className="py-1 pl-12 text-[11px] text-[var(--text-muted)]">
                                    Chưa có trang nào
                                  </div>
                                ) : (
                                  visibleChildren.map((pg) => renderPageRow(pg, 'pl-10'))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {rootPages.length > 0 && (
                        <div className="pt-1">
                          {(showAllTreePages
                            ? rootPages
                            : rootPages.slice(0, COMPACT_PAGES_PER_PROJECT)
                          ).map((pg) => renderPageRow(pg, 'pl-7'))}
                        </div>
                      )}

                      {(hasTruncatedPages || pages.length >= 3) && (
                        <button
                          type="button"
                          onClick={() => setShowAllTreePages((v) => !v)}
                          className="mt-0.5 flex min-h-[40px] w-full items-center justify-between rounded-[8px] pl-7 pr-2 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[28px] md:min-h-0"
                        >
                          <span>
                            {showAllTreePages ? 'Thu gọn cây trang' : `Xem tất cả (${pages.length})`}
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 transition-transform ${
                              showAllTreePages ? 'rotate-90' : ''
                            }`}
                            strokeWidth={1.75}
                          />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* AGENTS SECTION (Notion AI-style quick access to AI Workforce & Teach a Task) */}
          <div className="pt-2">
            <div className="px-2 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
              Agents
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  navigateDomain('workspace');
                  setWorkspaceView('customize');
                  setOpenWorkforceNonce((n) => n + 1);
                  setMobileDrawerOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0"
              >
                <Bot className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
                <span className="truncate">Đội ngũ AI (Workforce)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigateDomain('workspace');
                  setWorkspaceView('skills');
                  setOpenTeachNonce((n) => n + 1);
                  setMobileDrawerOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-2 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0"
              >
                <GraduationCap className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
                <span className="truncate">Dạy AI tác vụ (Teach)</span>
              </button>
            </div>
          </div>

          {/* BLOCK 2: SYSTEM CONTROL */}
          <div className="pt-1">
            <div
              className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] px-1.5 transition-colors md:h-[30px] md:min-h-0 ${
                domain === 'system'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((prev) => ({ ...prev, system: !prev.system }))
                }
                aria-expanded={openGroups.system}
                aria-label="Mở rộng hoặc thu gọn System Control"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {openGroups.system ? (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenGroups((prev) => ({ ...prev, system: true }));
                  navigateDomain('system');
                  setMobileDrawerOpen(false);
                }}
                className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-semibold"
              >
                <Cpu className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">System Control</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleTogglePin({
                    id: 'domain:system',
                    kind: 'domain',
                    label: 'System Control',
                    targetId: 'system',
                  })
                }
                aria-label="Ghim System Control"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] group-hover:opacity-100 focus:opacity-100"
              >
                <Pin className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>

            {openGroups.system && (
              <div className="mt-0.5 space-y-0.5">
                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'domain:system',
                    kind: 'domain',
                    label: '30 Checkpoints Ship',
                    targetId: 'system',
                  },
                  icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={1.75} />,
                  label: '30 Checkpoints Ship',
                  active: domain === 'system' && systemInitialTab === 'checkpoints',
                  onClick: () => {
                    setSystemInitialTab('checkpoints');
                    navigateDomain('system');
                    setMobileDrawerOpen(false);
                  },
                })}
                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'domain:system:uat',
                    kind: 'domain',
                    label: 'Danh mục & Test UAT',
                    targetId: 'system',
                  },
                  icon: <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />,
                  label: 'Danh mục & Test UAT',
                  active: domain === 'system' && systemInitialTab === 'uat',
                  onClick: () => {
                    setSystemInitialTab('uat');
                    navigateDomain('system');
                    setMobileDrawerOpen(false);
                  },
                })}
                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'domain:system:runtime',
                    kind: 'domain',
                    label: 'Runtime & Kết nối',
                    targetId: 'system',
                  },
                  icon: <ShieldCheck className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />,
                  label: 'Runtime & Kết nối',
                  active: domain === 'system' && systemInitialTab === 'runtime',
                  onClick: () => {
                    setSystemInitialTab('runtime');
                    navigateDomain('system');
                    setMobileDrawerOpen(false);
                  },
                })}
              </div>
            )}
          </div>

          {/* BLOCK 3: SITE */}
          <div>
            <div
              className={`group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] px-1.5 transition-colors md:h-[30px] md:min-h-0 ${
                domain === 'sites'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((prev) => ({ ...prev, site: !prev.site }))
                }
                aria-expanded={openGroups.site}
                aria-label="Mở rộng hoặc thu gọn Site"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {openGroups.site ? (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  navigateDomain('sites');
                  setMobileDrawerOpen(false);
                }}
                className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-semibold"
              >
                <Globe className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Site</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleTogglePin({
                    id: 'domain:sites',
                    kind: 'domain',
                    label: 'Site',
                    targetId: 'sites',
                  })
                }
                aria-label="Ghim Site"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] group-hover:opacity-100 focus:opacity-100"
              >
                <Pin className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>

            {openGroups.site && (
              <div className="mt-0.5 space-y-0.5">
                {renderNestedNavItem({
                  pinCandidate: {
                    id: 'domain:sites',
                    kind: 'domain',
                    label: 'Trang xuất bản Site',
                    targetId: 'sites',
                  },
                  icon: <Globe className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />,
                  label: 'Trang xuất bản',
                  active: domain === 'sites',
                  onClick: () => {
                    navigateDomain('sites');
                    setMobileDrawerOpen(false);
                  },
                })}
              </div>
            )}
          </div>
        </nav>

        {/* YÊU THÍCH (Starred pages) */}
        <div className="space-y-0.5 border-t border-[var(--border-hairline)] pt-2.5">
          <button
            type="button"
            onClick={() => setFavoritesOpen((v) => !v)}
            aria-expanded={favoritesOpen}
            className="flex h-[26px] w-full items-center justify-between rounded-[8px] px-2 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Star className="h-3 w-3" strokeWidth={1.75} />
              <span>Yêu thích</span>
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
                  Chưa có trang yêu thích
                </div>
              ) : (
                favoritePages.map((p) => renderPageRow(p, 'pl-2'))
              )}
            </div>
          )}
        </div>

        {/* PIN — Universal Pin Section (Pin ANYTHING: pages, tools, domains) */}
        <div ref={pinPickerRef} className="relative space-y-0.5 border-t border-[var(--border-hairline)] pt-2.5">
          <div className="flex h-[26px] items-center justify-between px-2">
            <button
              type="button"
              onClick={() => setPinsOpen((v) => !v)}
              aria-expanded={pinsOpen}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <Pin className="h-3 w-3" strokeWidth={1.75} />
              <span>Pin{pinnedItems.length > 0 ? ` (${pinnedItems.length})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setPinPickerOpen((v) => !v)}
              aria-label="Ghim mục bất kỳ vào Pin"
              aria-expanded={pinPickerOpen}
              title="Ghim bất kỳ mục nào"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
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
                      className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:min-h-0 md:py-1.5"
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
                  className="flex min-h-[36px] w-full items-center gap-1.5 rounded-[8px] px-2 text-left text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] md:h-[28px] md:min-h-0"
                >
                  <Plus className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Ghim bất kỳ trang hoặc công cụ nào…</span>
                </button>
              ) : (
                pinnedItems.map((item) => {
                  const pinnedPage =
                    item.kind === 'page' ? pages.find((p) => p.id === item.targetId) : undefined;
                  return (
                    <div
                      key={item.id}
                      className="group flex min-h-[44px] items-center justify-between gap-1 rounded-[8px] pl-2 pr-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:min-h-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenPinnedItem(item)}
                        className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
                      >
                        {renderPinIconForItem(item)}
                        <span className="truncate">{item.label}</span>
                        {pinnedPage?.highPriority && (
                          <Flag
                            data-testid="sidebar-high-priority-flag"
                            aria-label="Ưu tiên cao"
                            className="ml-auto h-3 w-3 shrink-0 fill-amber-500/20 text-amber-400"
                            strokeWidth={1.75}
                          />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(item)}
                        aria-label={`Bỏ ghim ${item.label}`}
                        title="Bỏ ghim"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                      >
                        <X className="h-3 w-3" strokeWidth={1.75} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer: Account & Cloud Sync Strip + Cài đặt / Chia sẻ / Đổi Theme */}
      <div
        data-tour-target="cloud"
        className="safe-pb shrink-0 space-y-1.5 border-t border-[var(--border-hairline)] px-2 py-2"
      >
        {/* Account / Cloud Status Row */}
        <div
          data-testid="sidebar-account-strip"
          className="flex items-center justify-between gap-2 rounded-[8px] px-2 py-1"
        >
          {authUser ? (
            <>
              <div className="flex min-w-0 items-center gap-2">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Người dùng'}
                    className="h-6 w-6 shrink-0 rounded-full border border-[var(--border-hairline)] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-active)] text-[10px] font-semibold text-[var(--text-primary)]">
                    {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {authUser.displayName || authUser.email}
                    </span>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" title="Đã đồng bộ Firestore" />
                  </div>
                  <div className="truncate text-[10px] text-[var(--text-muted)]">
                    {ROLE_LABELS[workspaceRole].short} · Firestore
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOutGoogle()}
                aria-label="Đăng xuất Google"
                title="Đăng xuất"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignInGoogle()}
              className="flex h-8 w-full items-center justify-between gap-2 rounded-[7px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <LogIn className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <span className="truncate">Đăng nhập Google</span>
              </span>
              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                {ROLE_LABELS[workspaceRole].short}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => openSettingsAt('providers')}
            className="flex min-h-[44px] flex-1 items-center gap-2 rounded-[8px] px-2 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap md:h-[30px] md:min-h-0"
          >
            <Settings className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Cài đặt</span>
            <span
              aria-label={connectionReady ? 'Kết nối sẵn sàng' : 'Chưa cấu hình kết nối'}
              title={connectionReady ? 'Kết nối sẵn sàng' : 'Mở Cài đặt để nhập Gemini API Key'}
              className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${
                connectionReady ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            aria-label="Sao chép liên kết chia sẻ ứng dụng"
            title="Chia sẻ liên kết ứng dụng"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:w-[30px] md:min-h-0 md:min-w-0"
          >
            <Share2 className="h-4 w-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              settings.theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'
            }
            title={settings.theme === 'dark' ? 'Giao diện Sáng' : 'Giao diện Tối'}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:h-[30px] md:w-[30px] md:min-h-0 md:min-w-0"
          >
            {settings.theme === 'dark' ? (
              <Sun className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>
    </div>
  );

  const renderDomainTopbar = (label: string) => (
    <header className="flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 md:px-3.5">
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
            onClick={() => setSidebarOpen(true)}
            aria-label="Hiện thanh bên"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
        <span className="hidden sm:inline">RON-SHO</span>
        <span className="hidden opacity-40 sm:inline">/</span>
        <span className="truncate font-medium text-[var(--text-primary)]">{label}</span>
      </div>

      <button
        type="button"
        onClick={() => openSettingsAt('providers')}
        aria-label="Mở Cài đặt"
        title="Cài đặt & API Key"
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
      >
        <Settings className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </header>
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Desktop Locked 270px Collapsible Sidebar (hidden in Focus Mode) */}
      {!focusMode && sidebarOpen && (
        <aside
          data-tour-target="sidebar"
          aria-label="Thanh điều hướng chính"
          className="hidden h-full w-[270px] shrink-0 border-r border-[var(--border-hairline)] md:block"
        >
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/55 md:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <div className="relative h-full w-[270px] max-w-[85vw] border-r border-[var(--border-hairline)] bg-[var(--bg-chrome)]">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area — Single 44px Topbar lives cleanly inside active workspace/domain */}
      <main className="min-w-0 flex-1 overflow-hidden bg-[var(--bg-canvas)]">
        {domain === 'workspace' && (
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
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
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
            onSelectPage={(pageId) => {
              const found = pages.find((p) => p.id === pageId);
              navigateToPage(pageId, found ? found.projectId : undefined);
            }}
            onUpdatePage={handleUpdatePage}
            onDeletePage={handleDeletePage}
            onCreatePage={handleCreatePage}
            onOpenSettings={() => openSettingsAt('providers')}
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
                serverGeminiConfigured={serverGeminiConfigured}
                authSignedIn={Boolean(authUser)}
                authDisplayName={authUser?.displayName || authUser?.email || null}
                initialTab={systemInitialTab}
                onOpenSettings={() => openSettingsAt('providers')}
                onReturnToWorkspace={() => navigateDomain('workspace')}
                onNotify={(msg) => showNotify(msg)}
              />
            </div>
          </div>
        )}

        {domain === 'sites' && (
          <div className="flex h-full w-full flex-col overflow-hidden">
            {renderDomainTopbar('Site')}
            <div className="min-h-0 flex-1 overflow-hidden">
              <SitesDomain onReturnToWorkspace={() => navigateDomain('workspace')} />
            </div>
          </div>
        )}
      </main>

      {/* Offline Connectivity Indicator */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-[8px] border border-amber-500/35 bg-[var(--bg-elevated)] px-3 py-2 text-xs text-amber-400"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Chế độ ngoại tuyến — Dữ liệu cục bộ vẫn sẵn sàng</span>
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
          setOpenGroups((prev) => ({ ...prev, workspace: true }));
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

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        serverGeminiConfigured={serverGeminiConfigured}
        authUser={authUser}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        auditLogs={auditLogs}
        onBridgeStatusChange={setBridgeConnected}
        onNotify={(msg) => showNotify(msg)}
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

      {/* First-launch Guided Onboarding Tour (dismissible, never repeats) */}
      <OnboardingTour
        open={ready && onboardingOpen}
        onComplete={() => setOnboardingOpen(false)}
      />

      {/* 5-second Undo Toast */}
      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
