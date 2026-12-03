import type { ChatWorkspaceView, DomainId, SystemControlTab } from './types';

export type ConsolidatedSidebarKey =
  | 'chat_live'
  | 'dot_companion'
  | 'notes_knowledge'
  | 'ai_explorer'
  | 'orca_fleet'
  | 'projects_artifacts'
  | 'system_control';

export interface RouteResolution {
  sidebarKey: ConsolidatedSidebarKey;
  sectionLabel: 'AI Workspace' | 'Projects & Artifacts' | 'System Control';
  moduleLabel: string;
  subLabel?: string;
  breadcrumb: string[];
  dotGreeting: string;
  dotGuideSummary: string;
  dotFirstSteps: string[];
}

const SYSTEM_TAB_LABELS: Record<SystemControlTab, string> = {
  specs_tree: 'Cây Phả Hệ Sống (Specs Tree)',
  capability_atlas: 'Bản đồ Năng lực & Tiến hóa',
  sensory_hub: 'Sensor Hub 24/7',
  gen_ledger: 'Sổ tay Gen & Tự học',
  governance: 'An toàn & MCP',
  checkpoints: 'Checkpoints & UAT',
  uat: 'Checkpoints & UAT',
  customize: 'Tùy chỉnh AI',
  dashboard: 'Tổng quan Vận hành',
  automation: 'Tự động hóa',
  manifest: 'Bản đồ Kiến trúc App',
};

/**
 * Single Route Registry (Zero Fragmentation / Zero Ghost Routes):
 * Guarantees EVERY active (domain, workspaceView, systemTab) maps deterministically
 * to exactly ONE highlighted parent on the 3-section Sidebar and a full Topbar breadcrumb.
 */
export function resolveActiveRoute(params: {
  domain: DomainId;
  workspaceView: ChatWorkspaceView;
  systemTab: SystemControlTab;
  activeProjectName?: string | null;
  activePageTitle?: string | null;
  notebookMode?: boolean;
  orcaSubView?: 'orchestrator' | 'code_runner' | 'bot_rooms' | 'agents_studio';
}): RouteResolution {
  const {
    domain,
    workspaceView,
    systemTab,
    activeProjectName,
    activePageTitle,
    notebookMode,
    orcaSubView,
  } = params;

  if (domain === 'system') {
    const sub = SYSTEM_TAB_LABELS[systemTab] ?? 'Tổng quan';
    return {
      sidebarKey: 'system_control',
      sectionLabel: 'System Control',
      moduleLabel: 'Trung tâm Quản trị',
      subLabel: sub,
      breadcrumb: ['System Control', sub],
      dotGreeting:
        systemTab === 'specs_tree'
          ? 'Bấm vào bất kỳ node nào trên Cây Phả Hệ để xem dòng chảy dữ liệu nhé!'
          : 'Trang quản trị hơi nhiều tab, để em chỉ nhanh trong 15 giây nhé?',
      dotGuideSummary:
        'System Control tập trung toàn bộ giám sát lõi: Cây Phả Hệ Sống, Bản đồ Năng lực, Sensor Hub 24/7, Sổ tay Gen, An toàn MCP và Checkpoints.',
      dotFirstSteps: [
        'Mở tab Cây Phả Hệ Sống để xem đường dây dữ liệu đang chảy thực tế.',
        'Bấm vào 1 node bất kỳ rồi chọn “Chạy thử (Run Demo/Test)” để quan sát Live Pulse.',
        'Chuyển sang Bản đồ Năng lực để đồng bộ Bridge PC hoặc kiểm tra trạng thái GP-02.',
      ],
    };
  }

  if (workspaceView === 'companion') {
    return {
      sidebarKey: 'dot_companion',
      sectionLabel: 'AI Workspace',
      moduleLabel: 'Trợ lý Dot (Sherry)',
      subLabel: 'Proactive & Ambient 20s',
      breadcrumb: ['AI Workspace', 'Trợ lý Dot (Sherry)', 'Ambient 20s'],
      dotGreeting: 'Em là Dot đây! Anh Ron cần em rà soát ngữ cảnh 20 giây gần nhất không?',
      dotGuideSummary:
        'Trợ lý chủ động Dot theo dõi ngữ cảnh làm việc (Humantiny 20s) và đề xuất việc cần xử lý, mọi hành động đều chờ anh Ron duyệt.',
      dotFirstSteps: [
        'Kiểm tra trạng thái nguồn dữ liệu (LIVE_BRIDGE hoặc SANDBOX_MOCK).',
        'Lọc dòng ngữ cảnh Ambient theo VS Code / Terminal / Browser.',
        'Duyệt hoặc bỏ qua các thẻ đề xuất chủ động ở bên dưới.',
      ],
    };
  }

  if (workspaceView === 'notes') {
    return {
      sidebarKey: 'notes_knowledge',
      sectionLabel: 'AI Workspace',
      moduleLabel: 'Notes & Tri thức',
      subLabel: activePageTitle || 'Tất cả ghi chú',
      breadcrumb: activePageTitle
        ? ['AI Workspace', 'Notes & Tri thức', activePageTitle]
        : ['AI Workspace', 'Notes & Tri thức'],
      dotGreeting: 'Ghi nhanh ý tưởng vào đây, rồi 1 chạm chuyển sang Nguồn Notebook 3 cột nhé!',
      dotGuideSummary:
        'Không gian ghi chú Markdown/Block độc lập, phân loại theo thư mục/tag/ghim và kết nối thẳng vào Notebook 3 cột hoặc Chat.',
      dotFirstSteps: [
        'Bấm “+ Ghi chú mới” để tạo trang ghi chú nhanh.',
        'Gắn thẻ tag hoặc ghim ghi chú quan trọng lên đầu danh sách.',
        'Bấm “Chuyển thành Nguồn Notebook 3 cột” để AI trả lời chặt theo ghi chú này.',
      ],
    };
  }

  if (workspaceView === 'explorer') {
    return {
      sidebarKey: 'ai_explorer',
      sectionLabel: 'AI Workspace',
      moduleLabel: 'AI Explorer',
      subLabel: '406 Thẻ AI (B05) · 3 Nguồn',
      breadcrumb: ['AI Workspace', 'AI Explorer', '406 Thẻ AI (B05) · 3 Nguồn'],
      dotGreeting: 'Trước khi AI quét bất kỳ thư mục nào, em sẽ luôn bật Cổng Duyệt Phạm Vi cho anh!',
      dotGuideSummary:
        'AI Explorer hợp nhất cây tài nguyên Local PC (Bridge 8001), Google Drive và GitHub có Approval Gate bắt buộc trước khi đọc/lập chỉ mục.',
      dotFirstSteps: [
        'Chọn nguồn tài nguyên (Local PC, Google Drive hoặc GitHub).',
        'Chọn thư mục/kho rồi bấm “Quét lập chỉ mục” — duyệt phạm vi Read-only trên Approval Gate.',
        'Xem trước file và bấm “Gắn vào ngữ cảnh Chat / Code Runner”.',
      ],
    };
  }

  if (
    workspaceView === 'orca_fleet' ||
    workspaceView === 'bot_rooms' ||
    workspaceView === 'agents_studio' ||
    workspaceView === 'local_agent'
  ) {
    const sub =
      workspaceView === 'bot_rooms'
        ? 'Phòng Chat Nhóm'
        : workspaceView === 'agents_studio'
          ? 'AgentOS & Series'
          : workspaceView === 'local_agent'
            ? 'Local PC Agent'
            : orcaSubView === 'code_runner'
              ? 'Live Code Execution Manager'
              : 'Orca Multi-AI Orchestrator';
    return {
      sidebarKey: 'orca_fleet',
      sectionLabel: 'AI Workspace',
      moduleLabel: 'Orca Fleet & Code Runner',
      subLabel: sub,
      breadcrumb: ['AI Workspace', 'Orca Fleet & Code Runner', sub],
      dotGreeting: 'Phân việc song song cho Claude, GPT, Grok, Gemini hoặc soi Live Terminal Code ngay tại đây!',
      dotGuideSummary:
        'Trung tâm điều phối đa AI (DAG/Pipeline) kết hợp trình quản lý thực thi Code trực tiếp có Terminal Output, File Diff và PreToolUse Guard.',
      dotFirstSteps: [
        'Ở tab Orca Orchestrator, bấm “Chạy Pipeline Đa AI” để quan sát các AI nhận việc song song.',
        'Chuyển sang tab “Live Code Runner” để xem PID, Terminal live và Diff trước/sau.',
        'Thử bấm “Chuyển Checkpoint” hoặc duyệt lệnh nguy hiểm qua PreToolUse Guard.',
      ],
    };
  }

  if (workspaceView === 'artifacts' || workspaceView === 'document') {
    const isArt = workspaceView === 'artifacts';
    return {
      sidebarKey: 'projects_artifacts',
      sectionLabel: 'Projects & Artifacts',
      moduleLabel: isArt ? 'Kho Artifact' : activeProjectName || 'Tài liệu Dự án',
      subLabel: !isArt && activePageTitle ? activePageTitle : undefined,
      breadcrumb: isArt
        ? ['Projects & Artifacts', 'Kho Artifact']
        : ['Projects & Artifacts', activeProjectName || 'Dự án', activePageTitle || 'Tài liệu'],
      dotGreeting: isArt
        ? 'Mọi sản phẩm v1/v2 đều có cổng khóa dấu xác minh GP-07 — để em chỉ cách kiểm định nhé!'
        : 'Anh đang mở tài liệu dự án — có thể bật Sổ 3 cột hoặc tạo Artifact ngay bên cạnh.',
      dotGuideSummary: isArt
        ? 'Kho Artifact quản lý các phiên bản sản phẩm (Dashboard, Tài liệu, Code, Slide), hỗ trợ Sandbox Preview an toàn và ký duyệt GP-07.'
        : 'Không gian tài liệu thuộc Dự án giúp đồng bộ nội dung, bình luận inline và mở rộng sang AI Copilot.',
      dotFirstSteps: [
        'Chọn một Artifact để xem trước trong Sandbox an toàn.',
        'Nhấn “Yêu cầu Verifier ký” để đối chiếu SHA-256 độc lập theo GP-07.',
        'Chỉnh sửa tạo v2 để thấy hệ thống tự reset dấu xác minh về UNKNOWN.',
      ],
    };
  }

  // Chat & Live (also consolidates managed_browser, studio, office, skills, automation, customize)
  const chatSub = notebookMode
    ? 'Notebook 3 cột'
    : workspaceView === 'managed_browser'
      ? 'Super Mode · Browser Use'
      : workspaceView === 'studio'
        ? 'Studio Media'
        : workspaceView === 'skills'
          ? 'Thư viện Kỹ năng'
          : undefined;

  return {
    sidebarKey: 'chat_live',
    sectionLabel: 'AI Workspace',
    moduleLabel: 'Chat & Live',
    subLabel: chatSub,
    breadcrumb: chatSub ? ['AI Workspace', 'Chat & Live', chatSub] : ['AI Workspace', 'Chat & Live'],
    dotGreeting: 'Anh Ron cần em gì không? Chọn nhanh Browser Use, Deep Research hay Data Analysis ngay trên ô chat nhé!',
    dotGuideSummary:
      'Không gian hội thoại trung tâm tích hợp Super Modes (Browser Use, Deep Research, Data Analysis), Live Voice song song và Notebook 3 cột.',
    dotFirstSteps: [
      'Gõ yêu cầu vào ô chat hoặc chọn 1 Super Mode (Browser Use / Deep Research / Data Analysis).',
      'Bấm “Sổ 3 cột” ở góc trên để hỏi đáp khóa chặt theo tài liệu nguồn.',
      'Bấm biểu tượng sóng âm để mở đàm thoại Live Voice & Vision song song.',
    ],
  };
}
