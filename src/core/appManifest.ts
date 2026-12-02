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
    name: 'Phòng Chat Nhóm (BotRooms · Direct / Debate / Handoff)',
    group: 'AI Workspace',
    viewKey: 'workspace:bot_rooms',
    summary: 'Phòng chat nhóm đa Bot chuyên môn (@handle), Bộ nhớ riêng từng Bot (Per-Bot Memory), 3 chế độ Direct (@Mention), Debate (Phản biện) & Handoff (Bàn giao).',
  },
  {
    id: 'local_pc_agent',
    name: 'Local PC Agent · Pro Coding Workbench & A2A/Swarm',
    group: 'AI Workspace',
    viewKey: 'workspace:local_agent',
    summary: 'Điều khiển PC qua /api/v2/* (Sandbox/Approval), Pro Coding Workbench (Explorer, Multi-File Diff, Test Runner + Auto-Fix, Git Control, Repo Context Map), QR Mobile Remote & Multi-Agent A2A/OpenClaw Swarm.',
  },
  {
    id: 'agents_series_studio',
    name: 'AgentOS, Nhân dạng 3 tầng & Series Studio',
    group: 'AI Workspace',
    viewKey: 'workspace:agents_studio',
    summary: 'Conversational Bot Hiring, Multi-Mode Auto-Picker, Identity/Soul Card, Bộ nhớ 3 tầng, Hàng đợi duyệt tri thức, Series Continuity Check & Quick-Drop Task Inbox.',
  },
  {
    id: 'artifact_space',
    name: 'Kho Artifact (Sản phẩm)',
    group: 'AI Workspace',
    viewKey: 'workspace:artifacts',
    summary: 'Kho lưu trữ & chạy trực tiếp Document, Bảng, Slide tương tác, HTML Dashboard, Mini-App kèm Bằng chứng, Diff và Re-consent.',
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
    id: 'managed_browser',
    name: 'Trình duyệt nội bộ (Managed Browser · Sandbox & Chrome CDP)',
    group: 'AI Workspace',
    viewKey: 'workspace:managed_browser',
    summary: 'Web Preview Sandbox an toàn và kết nối phiên Chrome CDP bền vững qua Bridge PC kèm Human Takeover 1 chạm.',
  },
  {
    id: 'skills_workforce',
    name: 'Thư viện Kỹ năng, Cây Kỹ năng (Spec Skill Tree) & Fail/Win Ledger',
    group: 'AI Workspace',
    viewKey: 'workspace:skills',
    summary: '32+ kỹ năng chuyên môn, Cây kỹ năng 4 trụ cột L1–L5, Nhật ký kinh nghiệm Fail/Win và Học từ Chủ nhân.',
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
    id: 'system_governance_v5',
    name: 'Quản trị An toàn V5 (4-State Policy · Vault · MCP · Usage)',
    group: 'System Control',
    viewKey: 'system:governance',
    summary: 'Ma trận quyền 4 mức theo công cụ, Spend/Scope Hard Caps, Credentials Vault DLP, MCP Connectors Registry và Usage Meter.',
  },
  {
    id: 'system_gen_ledger',
    name: 'Sổ tay Gen & Tự học (Machine Ledger · GDPL)',
    group: 'System Control',
    viewKey: 'system:gen_ledger',
    summary: 'Ghi nhận tự động hóa kiểm chứng bằng máy (D1–D5), Sổ cái Mẫu Lỗi Tổng Quát GDPL (GP-02/04/07/09) và xuất JSON AIOS.db.',
  },
  {
    id: 'system_manifest',
    name: 'Bản đồ Kiến trúc App (Self-Aware Manifest V5.2 Ultimate)',
    group: 'System Control',
    viewKey: 'system:manifest',
    summary: 'Tự soi cấu trúc Frontend, Express API, Dexie v7/Firestore và toàn bộ năng lực V5.2 Ultimate cho người dùng lẫn AI.',
  },
  {
    id: 'settings_pro',
    name: 'Cài đặt Pro (Cá nhân hóa RON-SHO.md · Auth/PIN · Theme Engine)',
    group: 'Settings Pro',
    viewKey: 'modal:settings',
    summary: 'Cài đặt 2 cột có tìm kiếm: Trung tâm Chỉ thị nền (Master Instructions / RON-SHO.md & Personality Studio), Auth Email/Password + SHA-256 PIN Lock, QR Pairing, 5 Theme, 6 Accent & Motion.',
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
      'custom_agents',
      'series_campaigns',
      'quick_tasks',
      'knowledge_queue',
      'connector_policies',
      'vault_secrets',
      'json_hooks',
      'experience_ledger',
      'skill_tree_nodes',
      'gen_automation_runs',
      'gdpl_patterns',
      'browser_bookmarks',
    ],
  },
  {
    engine: 'Cloud Firestore',
    stores: [
      'users/{uid}/projects',
      'users/{uid}/pages',
      'users/{uid}/sessions',
      'users/{uid}/media_assets',
      'users/{uid}/automations',
      'users/{uid}/team_bots',
      'users/{uid}/team_bot_rooms',
      'users/{uid}/local_agent_tasks',
    ],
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
      'ronsho_local_pin_lock_v1',
      'ronsho_master_instructions_v1',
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
    version: '5.2.0-v5-ultimate',
    generatedAt: new Date().toISOString(),
    architecturePattern: 'V5.2 Ultimate · AI-First · Master Instructions (RON-SHO.md) · Pro Coding Workbench · Multi-Agent A2A/OpenClaw Swarm · Auth Gate + SHA-256 PIN · Mobile QR Remote · Managed Browser · Spec Skill Tree · Gen Automation Ledger & GDPL',
    sidebarGroups: ['Pin', 'Yêu thích', 'AI Workspace', 'System Control', 'Projects / Spaces'],
    frontendModules: [...CANONICAL_FRONTEND_MODULES],
    backendRoutes: routes,
    storageLayers: CANONICAL_STORAGE_LAYERS.map((layer) => ({
      engine: layer.engine,
      stores: [...layer.stores],
    })),
    capabilities: [
      'AI-First Chat Home + Smart Slash Commands (/btw side-thread, /goal loop, /learn, /schedule) + Auxiliary Pane + Floating Co-Pilot',
      'Master Instructions Center (Owner Profile + RON-SHO.md/AGENTS.md + Personality & Style Studio) with Context Basket Token Toggle',
      'Pro Coding Workbench: Codebase Explorer, Multi-File Diff Viewer, Test Runner + Auto-Fix Loop, Git Control Panel & Repo Context Map',
      'Multi-Agent A2A Protocol (A2AAgentCard, A2ATaskEnvelope), OpenClaw Tailscale Routing & 4-Mode Swarm Control Board (Cross-Verify GP-07 Builder ≠ Verifier)',
      'Auth Gate (Google + Firebase Email/Password) + Local App PIN Lock (Web Crypto SHA-256, zero plaintext)',
      'Mobile Remote Control & Safe Origin-Only SVG QR Pairing + Mobile Remote Companion (Batched Approvals & Human Takeover)',
      'Smooth motion/react Page & Modal Transitions + layoutId Nav Indicators (3 levels + prefers-reduced-motion)',
      'Built-in Managed Browser: Web Preview Sandbox + Bridge PC Chrome CDP Persistent Session + 1-Tap Human Takeover',
      'Fail + Win Experience Ledger (SHA-256), Owner-Experience Learning & Spec Skill Tree (4 Pillars · L1..L5 · D1..D5)',
      'Machine-Verified Gen Automation Ledger & GDPL Machine Detector (GP-02, GP-04, GP-07, GP-09) + AIOS.db JSON Export',
      'Transcript Secret Guard + Credentials Vault DLP + 4-State Per-Tool Connector Policy + Spend/Scope Hard Caps',
      'Custom Agent Builder (AgentOS) + Persistent Identity / Soul Card + 3-Tier Memory + Series Studio + Quick-Drop Task Inbox',
      'Team Bot Room (Direct, Debate, Handoff, Foreman) + Local PC Agent (/api/v2/*, /swarm, JSON Hooks, Git Worktree, Rewind)',
      'Self-Aware App Manifest V5.2 Ultimate (Dexie v7 · 5-Group Sidebar)',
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
