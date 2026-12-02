export interface ManifestFrontendModule {
  id: string;
  name: string;
  group: 'AI Workspace' | 'System Control' | 'Projects / Spaces' | 'Settings Pro';
  viewKey: string;
  summary: string;
}

export interface ManifestApiRoute {
  method: string;
  path: string;
  category: 'system' | 'ai' | 'automation' | 'bridge' | 'workspace';
  status: 'active' | 'ws';
}

export interface ManifestStorageLayer {
  engine: 'IndexedDB (Dexie.js)' | 'Cloud Firestore' | 'LocalStorage';
  stores: string[];
}

export interface AppRuntimeSnapshot {
  serverGeminiConfigured: boolean;
  bridgeConfigured: boolean;
  ollamaConfigured: boolean;
  authSignedIn: boolean;
  authEmail?: string | null;
  deploymentMode: 'fullstack-server' | 'static-browser';
  nodeVersion?: string;
  uptimeSec?: number;
}

export interface AppArchitectureManifest {
  appName: string;
  version: string;
  generatedAt: string;
  architecturePattern: string;
  sidebarGroups: string[];
  frontendModules: ManifestFrontendModule[];
  backendRoutes: ManifestApiRoute[];
  storageLayers: ManifestStorageLayer[];
  capabilities: string[];
  runtime: AppRuntimeSnapshot;
}

export const CANONICAL_FRONTEND_MODULES: readonly ManifestFrontendModule[] = [
  {
    id: 'ai_chat_home',
    name: 'AI-First Chat Workspace (GP-07 Đa lớp)',
    group: 'AI Workspace',
    viewKey: 'workspace:chat',
    summary: 'Màn hình khởi động trò chuyện AI sạch thoáng, tích hợp Voice/Live, Tư duy đa lớp GP-07 và Plan–Execute–Rewind.',
  },
  {
    id: 'team_bot_rooms',
    name: 'Phòng Chat Đội ngũ Bot (Team Bot Room)',
    group: 'AI Workspace',
    viewKey: 'workspace:bot_rooms',
    summary: 'Phòng chat nhóm đa Bot chuyên môn (@handle), Bộ nhớ riêng từng Bot (Per-Bot Memory), Hội đồng Phản biện & Tự động bàn giao.',
  },
  {
    id: 'local_pc_agent',
    name: 'Local PC Agent (Bridge PC Command Center)',
    group: 'AI Workspace',
    viewKey: 'workspace:local_agent',
    summary: 'Điều khiển nhiều tác vụ máy tính cục bộ song song qua RON-SHO Bridge PC với 2 núm Sandbox & Approval, PreToolUse Guard, Terminal, Diff và Rewind.',
  },
  {
    id: 'artifact_space',
    name: 'Kho Artifact (Sản phẩm)',
    group: 'AI Workspace',
    viewKey: 'workspace:artifacts',
    summary: 'Kho lưu trữ & chạy trực tiếp Document, Bảng, Slide, HTML Dashboard, Mini-App kèm Bằng chứng, Diff và Re-consent.',
  },
  {
    id: 'document_editor',
    name: 'Trang Tài liệu & AI Co-Pilot',
    group: 'Projects / Spaces',
    viewKey: 'workspace:document',
    summary: 'Soạn thảo Markdown tối giản (2 chế độ Đọc/Sửa nhanh & Chia đôi), lịch sử phiên bản và AI Co-Pilot đồng hành.',
  },
  {
    id: 'studio_media',
    name: 'Studio Media',
    group: 'AI Workspace',
    viewKey: 'workspace:studio',
    summary: 'Tạo ảnh, video và phiên âm âm thanh bằng Gemini Media Studio.',
  },
  {
    id: 'google_office',
    name: 'Google Workspace & Office',
    group: 'AI Workspace',
    viewKey: 'workspace:office',
    summary: 'Kết nối và xử lý tài liệu Google Drive, Docs, Sheets, Gmail trực tiếp.',
  },
  {
    id: 'skills_workforce',
    name: 'Thư viện Kỹ năng, Đội ngũ AI & Dạy AI',
    group: 'AI Workspace',
    viewKey: 'workspace:skills',
    summary: '32+ kỹ năng chuyên môn, điều phối Workforce và quy trình dạy tác vụ mới.',
  },
  {
    id: 'system_dashboard',
    name: 'Báo cáo Vận hành (Executive Dashboard)',
    group: 'System Control',
    viewKey: 'system:dashboard',
    summary: 'Thống kê thời gian thực tài liệu, phiên chat, artifact, pipeline, audit log và tình trạng runtime.',
  },
  {
    id: 'system_checkpoints',
    name: '30 Checkpoints Ship',
    group: 'System Control',
    viewKey: 'system:checkpoints',
    summary: 'Bảng kiểm 30 mốc vận hành an toàn trước khi phát hành.',
  },
  {
    id: 'system_uat',
    name: 'Danh mục 38 Tính năng & Test UAT',
    group: 'System Control',
    viewKey: 'system:uat',
    summary: 'Danh mục tính năng đầy đủ, kịch bản UAT và xuất báo cáo Excel.',
  },
  {
    id: 'system_automation',
    name: 'Tự động hóa (Pipelines · Triggers · Lịch chạy)',
    group: 'System Control',
    viewKey: 'system:automation',
    summary: 'Chuỗi AI đa bước, webhook trigger và lịch chạy tự động định kỳ.',
  },
  {
    id: 'system_customize',
    name: 'Tùy chỉnh AI (Roles & Context)',
    group: 'System Control',
    viewKey: 'system:customize',
    summary: 'Quản lý Vai trò AI, Ngữ cảnh thường trực và Lệnh tắt /slash.',
  },
  {
    id: 'system_manifest',
    name: 'Bản đồ Kiến trúc App (Self-Aware Manifest)',
    group: 'System Control',
    viewKey: 'system:manifest',
    summary: 'Tự soi cấu trúc Frontend, Express API, Dexie/Firestore và trạng thái runtime cho người dùng lẫn AI.',
  },
  {
    id: 'settings_pro',
    name: 'Cài đặt Pro (2 cột + Theme Engine)',
    group: 'Settings Pro',
    viewKey: 'modal:settings',
    summary: 'Cài đặt 2 cột có tìm kiếm: Bố cục Knowledge Work/System Ops, 5 Theme, 6 Accent, Quyền Local/Remote và Sao lưu.',
  },
];

export const CANONICAL_BACKEND_ROUTES: readonly ManifestApiRoute[] = [
  { method: 'GET', path: '/api/system/manifest', category: 'system', status: 'active' },
  { method: 'GET', path: '/api/ai/status', category: 'ai', status: 'active' },
  { method: 'POST', path: '/api/ai/chat', category: 'ai', status: 'active' },
  { method: 'POST', path: '/api/ai/image', category: 'ai', status: 'active' },
  { method: 'POST', path: '/api/ai/video', category: 'ai', status: 'active' },
  { method: 'POST', path: '/api/ai/transcribe', category: 'ai', status: 'active' },
  { method: 'WS', path: '/api/live', category: 'ai', status: 'ws' },
  { method: 'GET', path: '/api/automation/jobs', category: 'automation', status: 'active' },
  { method: 'POST', path: '/api/automation/jobs', category: 'automation', status: 'active' },
  { method: 'DELETE', path: '/api/automation/jobs/:id', category: 'automation', status: 'active' },
  { method: 'POST', path: '/api/automation/jobs/:id/run', category: 'automation', status: 'active' },
  { method: 'POST', path: '/api/hooks/:id', category: 'automation', status: 'active' },
  { method: 'POST', path: '/api/bridge/proxy', category: 'bridge', status: 'active' },
  { method: 'POST', path: '/api/ollama/proxy', category: 'bridge', status: 'active' },
];

export const CANONICAL_STORAGE_LAYERS: readonly ManifestStorageLayer[] = [
  {
    engine: 'IndexedDB (Dexie.js)',
    stores: [
      'pages',
      'sessions',
      'projects',
      'artifacts',
      'sources',
      'roles',
      'contexts',
      'commands',
      'pipelines',
      'pipeline_runs',
      'triggers',
      'audit_logs',
      'settings',
      'media_assets',
      'learning_sessions',
      'workforce_state',
      'team_bots',
      'team_bot_rooms',
      'local_agent_tasks',
    ],
  },
  {
    engine: 'Cloud Firestore',
    stores: ['users/{uid}/workspace/{collection}'],
  },
  {
    engine: 'LocalStorage',
    stores: [
      'ronsho_sidebar_width',
      'ronsho_sidebar_order',
      'ronsho_tools_order',
      'ronsho_projects_order',
      'ronsho_pins_order',
      'ron_sho_active_ui_state_v1',
    ],
  },
];

export function buildAppArchitectureManifest(
  runtime: Partial<AppRuntimeSnapshot> = {},
  discoveredBackendRoutes?: ManifestApiRoute[],
): AppArchitectureManifest {
  const routes =
    discoveredBackendRoutes && discoveredBackendRoutes.length > 0
      ? discoveredBackendRoutes
      : [...CANONICAL_BACKEND_ROUTES];

  return {
    appName: 'RON-SHO AIOS One-App',
    version: '4.0.0-v4-unified',
    generatedAt: new Date().toISOString(),
    architecturePattern: 'AI-First · Multi-Bot Room · Local PC Agent · Local-First Dexie + Firestore Sync + Express Proxy',
    sidebarGroups: ['Pin', 'Yêu thích', 'AI Workspace', 'System Control', 'Projects / Spaces'],
    frontendModules: [...CANONICAL_FRONTEND_MODULES],
    backendRoutes: routes,
    storageLayers: CANONICAL_STORAGE_LAYERS.map((layer) => ({
      engine: layer.engine,
      stores: [...layer.stores],
    })),
    capabilities: [
      'AI-First Chat Home + Multi-Layer Cognitive Loop (GP-07 3-Step Self-Critique)',
      'Team Bot Room (Grok Bot Standard: @handle Mentions, Per-Bot Memory, Multi-Bot Debate, Auto Handoff)',
      'Local PC Agent Command Center (Antigravity 2.0 / Codex: 2-Knob Sandbox & Approval, PreToolUse Guard, Terminal, Diff, Rewind)',
      '5-Group Resizable & 2-Tier Reorderable Sidebar (Inter-group & Intra-group DnD)',
      'Artifact Space (Interactive Runner + Evidence + Section Patch + Version Diff)',
      'Artifact Authority (Version-Scoped Re-consent B03/B09)',
      'Plan-Execute-Rewind Checkpoints (B06/B10)',
      'Self-Aware App Manifest (Frontend + Express API + Storage)',
      'Settings Pro 2-Column + 5 Surface Themes + 6 Accent Presets',
    ],
    runtime: {
      serverGeminiConfigured: Boolean(runtime.serverGeminiConfigured),
      bridgeConfigured: Boolean(runtime.bridgeConfigured),
      ollamaConfigured: Boolean(runtime.ollamaConfigured),
      authSignedIn: Boolean(runtime.authSignedIn),
      authEmail: runtime.authEmail ?? null,
      deploymentMode: runtime.deploymentMode ?? 'fullstack-server',
      nodeVersion: runtime.nodeVersion,
      uptimeSec: runtime.uptimeSec,
    },
  };
}

export function formatManifestForAiContext(manifest: AppArchitectureManifest): string {
  const modulesSummary = manifest.frontendModules
    .map((m) => `- [${m.group}] ${m.name} (${m.viewKey}): ${m.summary}`)
    .join('\n');
  const routesSummary = manifest.backendRoutes
    .map((r) => `- ${r.method} ${r.path} (${r.category})`)
    .join('\n');
  const storageSummary = manifest.storageLayers
    .map((s) => `- ${s.engine}: ${s.stores.join(', ')}`)
    .join('\n');

  return [
    `# Self-Aware Architecture Manifest — ${manifest.appName} (${manifest.version})`,
    `Pattern: ${manifest.architecturePattern}`,
    `Sidebar 5 Groups: ${manifest.sidebarGroups.join(' | ')}`,
    `Runtime: mode=${manifest.runtime.deploymentMode}, geminiServer=${manifest.runtime.serverGeminiConfigured}, bridge=${manifest.runtime.bridgeConfigured}, ollama=${manifest.runtime.ollamaConfigured}, signedIn=${manifest.runtime.authSignedIn}`,
    `\n## Frontend Modules (${manifest.frontendModules.length})\n${modulesSummary}`,
    `\n## Backend Express Routes (${manifest.backendRoutes.length})\n${routesSummary}`,
    `\n## Storage Layers\n${storageSummary}`,
  ].join('\n');
}
