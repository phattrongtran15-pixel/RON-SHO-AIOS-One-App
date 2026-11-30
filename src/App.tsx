import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Moon,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react';
import { InputModal, ToastBar, type ToastMessage } from './components/Modal';
import { fetchServerAiStatus } from './core/aiGateway';
import { CommandPalette } from './core/CommandPalette';
import {
  createId,
  db,
  DEFAULT_SETTINGS,
  initializeDatabase,
  loadLastUiState,
  saveLastUiState,
} from './core/db';
import { findReusableEmptySession } from './core/logic';
import type {
  ChatWorkspaceView,
  DomainId,
  Session,
  WorkspacePage,
} from './core/types';
import { useOnlineStatus } from './core/usePWAInstall';
import { WorkspaceDomain } from './domains/ai-chat';
import { SettingsModal } from './domains/ai-chat/SettingsModal';
import { SitesDomain } from './domains/sites';
import { SystemControlDomain } from './domains/system-control';

function parseDomainFromHash(): DomainId {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'system') return 'system';
  if (raw === 'sites') return 'sites';
  return 'workspace';
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [domain, setDomain] = useState<DomainId>(() => parseDomainFromHash());
  const [workspaceView, setWorkspaceView] = useState<ChatWorkspaceView>('document');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [projectsSectionOpen, setProjectsSectionOpen] = useState(true);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({
    proj_ops_dec: true,
    proj_career_q1: true,
    proj_ronsho_build: true,
  });

  const initialUi = useMemo(() => loadLastUiState(), []);
  const [activePageId, setActivePageId] = useState<string | null>(initialUi.activePageId ?? null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(initialUi.activeProjectId ?? null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(initialUi.activeSessionId ?? null);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'providers' | 'backup' | 'audit'>('providers');
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(true);
  const [bridgeConnected, setBridgeConnected] = useState<boolean | null>(null);

  // Custom modal states (zero window.prompt / alert)
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [renamingPage, setRenamingPage] = useState<WorkspacePage | null>(null);

  // Toast with 5-second Undo support
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isOnline = useOnlineStatus();

  // Boot Dexie & check server Gemini status
  useEffect(() => {
    Promise.all([
      initializeDatabase(),
      fetchServerAiStatus().then((st) =>
        setServerGeminiConfigured(st.serverGeminiConfigured),
      ),
    ]).finally(() => setReady(true));
  }, []);

  // Live Dexie Queries
  const settings = useLiveQuery(() => db.settings.get('primary'), [], DEFAULT_SETTINGS) ?? DEFAULT_SETTINGS;
  const pages = useLiveQuery(() => db.pages.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), [], []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const artifacts = useLiveQuery(() => db.artifacts.toArray(), [], []) ?? [];
  const sources = useLiveQuery(() => db.sources.orderBy('createdAt').reverse().toArray(), [], []) ?? [];
  const roles = useLiveQuery(() => db.roles.orderBy('createdAt').toArray(), [], []) ?? [];
  const contexts = useLiveQuery(() => db.contexts.orderBy('createdAt').toArray(), [], []) ?? [];
  const commands = useLiveQuery(() => db.commands.orderBy('createdAt').toArray(), [], []) ?? [];
  const pipelines = useLiveQuery(() => db.pipelines.orderBy('updatedAt').reverse().toArray(), [], []) ?? [];
  const pipelineRuns = useLiveQuery(() => db.pipeline_runs.orderBy('createdAt').reverse().toArray(), [], []) ?? [];
  const triggers = useLiveQuery(() => db.triggers.orderBy('createdAt').toArray(), [], []) ?? [];
  const auditLogs = useLiveQuery(() => db.audit_logs.orderBy('timestamp').reverse().toArray(), [], []) ?? [];

  // Persist active selections immediately so refresh restores exact page/session
  useEffect(() => {
    if (!ready) return;
    saveLastUiState({ activePageId, activeProjectId, activeSessionId });
  }, [ready, activePageId, activeProjectId, activeSessionId]);

  // Select starter page ("Kế hoạch Tháng 12") automatically on boot if none saved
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

  // Sync Dark / Light theme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#141414');
    } else {
      root.classList.remove('dark');
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#f3f3f3');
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

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
      versions: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.pages.put(newPage);
    setActivePageId(newPage.id);
    setActiveProjectId(projectId);
    if (projectId) {
      setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
    }
    navigateDomain('workspace');
    setWorkspaceView('document');
    setMobileDrawerOpen(false);
    return newPage;
  };

  const handleUpdatePage = async (pageId: string, patch: Partial<WorkspacePage>) => {
    await db.pages.update(pageId, patch);
  };

  const handleDeletePage = async (page: WorkspacePage) => {
    const snapshot = { ...page };
    await db.pages.delete(page.id);
    if (activePageId === page.id) {
      const remaining = pages.filter((p) => p.id !== page.id);
      setActivePageId(remaining[0]?.id ?? null);
    }
    showNotify(`Đã xóa trang “${page.title || 'Trang chưa đặt tên'}”.`, () => {
      db.pages.put(snapshot);
      setActivePageId(snapshot.id);
    });
  };

  const handleCreateProject = async (name: string, description = '') => {
    const now = Date.now();
    const projId = createId('proj');
    await db.projects.put({
      id: projId,
      name,
      description,
      createdAt: now,
      updatedAt: now,
    });
    setExpandedProjects((prev) => ({ ...prev, [projId]: true }));
    setActiveProjectId(projId);
    showNotify(`Đã tạo dự án “${name}”.`);
  };

  // Session operations (zero duplicate empty sessions)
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
    setActiveSessionId(newSession.id);
    return newSession;
  };

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [pages, activePageId],
  );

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

  const connectionReady = useMemo(() => {
    if (settings.activeProvider === 'gemini') {
      return serverGeminiConfigured || Boolean(settings.geminiApiKey.trim());
    }
    if (settings.activeProvider === 'bridge') {
      return bridgeConnected === true;
    }
    return Boolean(settings.ollamaBaseUrl.trim());
  }, [settings, serverGeminiConfigured, bridgeConnected]);

  const renderPageRow = (page: WorkspacePage, indented = false) => {
    const isActive =
      domain === 'workspace' && workspaceView === 'document' && activePageId === page.id;

    return (
      <div
        key={page.id}
        className={`group flex items-center justify-between gap-1 rounded-lg py-1.5 pr-1.5 transition-colors ${
          indented ? 'pl-6' : 'pl-2.5'
        } ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setActivePageId(page.id);
            setActiveProjectId(page.projectId);
            navigateDomain('workspace');
            setWorkspaceView('document');
            setMobileDrawerOpen(false);
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
        >
          <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" strokeWidth={1.75} />
          <span className="truncate">{page.title || 'Trang chưa đặt tên'}</span>
        </button>

        <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
          <button
            type="button"
            onClick={() => setRenamingPage(page)}
            aria-label={`Đổi tên trang ${page.title || 'Trang chưa đặt tên'}`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => handleUpdatePage(page.id, { pinned: !page.pinned })}
            aria-label={page.pinned ? `Bỏ yêu thích ${page.title}` : `Yêu thích ${page.title}`}
            className={`flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--bg-active)] ${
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
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-red-400"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Top Primary Action: + Trang mới */}
      <div className="px-2.5 pt-2 pb-2">
        <button
          type="button"
          onClick={() => handleCreatePage()}
          className="flex w-full items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-3 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          <span>Trang mới</span>
        </button>
      </div>

      {/* Scrollable Page Tree & Workbench Nav */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 py-1">
        {/* Yêu thích */}
        {favoritePages.length > 0 && (
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
              Yêu thích
            </div>
            {favoritePages.map((p) => renderPageRow(p))}
          </div>
        )}

        {/* Collapsible Dự án & Tài liệu Tree */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2">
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
            <button
              type="button"
              onClick={() => setNewProjectModalOpen(true)}
              aria-label="Thêm dự án mới"
              title="Thêm dự án mới"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {projectsSectionOpen && (
            <div className="space-y-0.5">
              {projects.map((proj) => {
                const isExpanded = expandedProjects[proj.id] !== false;
                const childPages = pages.filter((p) => p.projectId === proj.id);

                return (
                  <div key={proj.id}>
                    <div className="group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedProjects((prev) => ({
                            ...prev,
                            [proj.id]: !isExpanded,
                          }));
                          setActiveProjectId(proj.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] font-medium"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" strokeWidth={1.75} />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" strokeWidth={1.75} />
                        )}
                        <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                        <span className="truncate">{proj.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCreatePage(proj.id)}
                        aria-label={`Tạo trang mới trong ${proj.name}`}
                        title={`Tạo trang mới trong ${proj.name}`}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] group-hover:opacity-100 focus:opacity-100"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-0.5 space-y-0.5">
                        {childPages.length === 0 ? (
                          <div className="py-1 pl-8 text-[11px] text-[var(--text-muted)]">
                            Chưa có trang nào
                          </div>
                        ) : (
                          childPages.map((pg) => renderPageRow(pg, true))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {rootPages.length > 0 && (
                <div className="pt-2">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
                    Tài liệu chung
                  </div>
                  {rootPages.map((pg) => renderPageRow(pg))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Power-User Workbench Nav Items */}
        <div className="space-y-0.5 border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={() => {
              navigateDomain('workspace');
              setWorkspaceView('automation');
              setMobileDrawerOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              domain === 'workspace' && workspaceView === 'automation'
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Workflow className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Tự động hóa</span>
          </button>

          <button
            type="button"
            onClick={() => {
              navigateDomain('workspace');
              setWorkspaceView('customize');
              setMobileDrawerOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              domain === 'workspace' && workspaceView === 'customize'
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Tùy chỉnh</span>
          </button>
        </div>
      </div>

      {/* Footer: ONE single "Cài đặt" button with tiny green/amber status dot + Sun/Moon toggle */}
      <div className="safe-pb flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-2.5 py-2.5">
        <button
          type="button"
          onClick={() => openSettingsAt('providers')}
          className="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
        >
          <Settings className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>Cài đặt</span>
          <span
            aria-label={connectionReady ? 'Kết nối sẵn sàng' : 'Chưa cấu hình kết nối'}
            title={connectionReady ? 'Cloud / Bridge sẵn sàng' : 'Chưa cấu hình khóa hoặc Bridge'}
            className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${
              connectionReady ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            settings.theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'
          }
          title={settings.theme === 'dark' ? 'Giao diện Sáng' : 'Giao diện Tối'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-chrome)] text-[var(--text-primary)]">
      {/* Ultra-thin 42px Top Bar */}
      <header className="flex h-[42px] shrink-0 items-center justify-between px-3">
        {/* Left: RS Brand + Sidebar Toggle + Quick Search */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              navigateDomain('workspace');
              setWorkspaceView('document');
            }}
            aria-label="RON-SHO Trang chủ Workspace"
            className="flex h-7 items-center justify-center rounded-md px-2 text-xs font-bold tracking-tight text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            RS
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileDrawerOpen((v) => !v);
              } else {
                setSidebarOpen((v) => !v);
              }
            }}
            aria-label="Ẩn hoặc hiện thanh bên"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Mở tìm kiếm nhanh (Ctrl+K)"
            title="Tìm kiếm nhanh (Ctrl+K)"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Search className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Center: COMPLETELY EMPTY */}
        <div className="flex-1" />

        {/* Right: Quiet 3-Domain Switcher ("Workspace", "System", "Sites") */}
        <nav
          aria-label="Chuyển đổi không gian"
          className="flex items-center gap-0.5 rounded-lg p-0.5"
        >
          {(
            [
              { id: 'workspace', label: 'Workspace' },
              { id: 'system', label: 'System' },
              { id: 'sites', label: 'Sites' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateDomain(item.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                domain === item.id
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Body: Single Collapsible 240px Sidebar + Inset 14px Rounded Canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside
            aria-label="Thanh điều hướng chính"
            className="hidden h-full w-[240px] shrink-0 md:block"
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
            <div className="relative h-full w-[264px] border-r border-[var(--border-hairline)] bg-[var(--bg-chrome)]">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Đóng thanh bên"
                className="absolute right-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Inset 14px Rounded Main Workspace Card */}
        <main className="min-w-0 flex-1 pb-2 pr-2 pl-2 md:pl-0">
          <div className="h-full w-full overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {domain === 'workspace' && (
              <WorkspaceDomain
                workspaceView={workspaceView}
                pages={pages}
                activePage={activePage}
                activeProject={activeProject}
                sessions={sessions}
                activeSession={activeSession}
                artifacts={artifacts}
                sources={sources}
                roles={roles}
                contexts={contexts}
                commands={commands}
                pipelines={pipelines}
                pipelineRuns={pipelineRuns}
                triggers={triggers}
                settings={settings}
                serverGeminiConfigured={serverGeminiConfigured}
                onSelectSession={(id) => setActiveSessionId(id)}
                onCreateOrReuseSession={handleCreateOrReuseSession}
                onUpdatePage={handleUpdatePage}
                onCreatePage={handleCreatePage}
                onOpenSettings={() => openSettingsAt('providers')}
                onNotify={showNotify}
              />
            )}

            {domain === 'system' && (
              <SystemControlDomain
                settings={settings}
                bridgeConnected={bridgeConnected}
                onOpenSettings={() => openSettingsAt('providers')}
                onReturnToWorkspace={() => navigateDomain('workspace')}
              />
            )}

            {domain === 'sites' && (
              <SitesDomain
                onReturnToWorkspace={() => navigateDomain('workspace')}
              />
            )}
          </div>
        </main>
      </div>

      {/* Offline Connectivity Indicator */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-[var(--bg-elevated)] px-3 py-2 text-xs text-amber-400"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Chế độ ngoại tuyến — Dữ liệu cục bộ vẫn sẵn sàng</span>
        </div>
      )}

      {/* Ctrl+K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        pages={pages}
        sessions={sessions}
        projects={projects}
        onSelectPage={(pageId) => {
          const found = pages.find((p) => p.id === pageId);
          setActivePageId(pageId);
          if (found) setActiveProjectId(found.projectId);
          navigateDomain('workspace');
          setWorkspaceView('document');
        }}
        onSelectSession={(sessionId) => {
          setActiveSessionId(sessionId);
          navigateDomain('workspace');
          setWorkspaceView('document');
        }}
        onSelectProject={(projectId) => {
          setActiveProjectId(projectId);
          setExpandedProjects((prev) => ({ ...prev, [projectId]: true }));
          const firstChild = pages.find((p) => p.projectId === projectId);
          if (firstChild) setActivePageId(firstChild.id);
          navigateDomain('workspace');
          setWorkspaceView('document');
        }}
        onSelectSettingsCategory={(tab) => openSettingsAt(tab)}
        onSelectModel={async (modelId) => {
          if (activeSession) {
            await db.sessions.update(activeSession.id, { model: modelId });
          }
          await db.settings.update('primary', {
            defaultModel: modelId as typeof settings.defaultModel,
          });
          showNotify(`Đã chuyển mô hình sang ${modelId}.`);
        }}
        onSelectDomain={navigateDomain}
        onRunAction={(actionId) => {
          if (actionId === 'new-page') handleCreatePage();
          else if (actionId === 'new-chat') handleCreateOrReuseSession(activeProjectId);
          else if (actionId === 'open-automation') {
            navigateDomain('workspace');
            setWorkspaceView('automation');
          } else if (actionId === 'open-customize') {
            navigateDomain('workspace');
            setWorkspaceView('customize');
          } else if (actionId === 'open-settings') openSettingsAt('providers');
          else if (actionId === 'toggle-theme') toggleTheme();
        }}
      />

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        serverGeminiConfigured={serverGeminiConfigured}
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

      {/* 5-second Undo Toast */}
      <ToastBar toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
