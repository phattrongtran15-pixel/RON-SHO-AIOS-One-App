import Dexie, { type Table } from 'dexie';
import { findDuplicateEmptySessionIds } from './logic';
import { mergeImportedSettings, sanitizeBackupSettings } from './securityPolicy';
import type {
  AiRole,
  AppSettings,
  ArtifactItem,
  AuditLog,
  BrowserBookmarkItem,
  ContextBlock,
  MediaAsset,
  Pipeline,
  PipelineRun,
  Project,
  Session,
  SlashCommand,
  SourceDoc,
  TriggerItem,
  WorkspacePage,
} from './types';
import type { LearningSessionRecord } from './teachTask';
import {
  createInitialWorkforceState,
  type WorkforceWorkspaceRecord,
} from './workforce';
import {
  createDefaultTeamBots,
  createStarterTeamBotRoom,
  type TeamBotProfile,
  type TeamBotRoom,
} from './teamBotRooms';
import {
  createStarterLocalAgentTasks,
  type LocalAgentTask,
} from './localPcAgent';
import {
  createStarterCustomAgents,
  createStarterKnowledgeQueue,
  createStarterQuickTasks,
  createStarterSeriesCampaigns,
  type CustomAgentProfile,
  type KnowledgeQueueItem,
  type QuickDropTask,
  type SeriesCampaign,
} from './customAgentsSeries';
import {
  createStarterConnectorPolicies,
  createStarterJsonHooks,
  redactVaultForExport,
  type JsonHookRule,
  type ToolConnectorPolicy,
  type VaultSecretItem,
} from './securityGovernanceV5';
import {
  createStarterExperienceLedger,
  createStarterSkillTreeNodes,
  type ExperienceLedgerEntry,
  type SkillTreeNode,
} from './experienceSkillTree';
import {
  createStarterGdplPatterns,
  createStarterGenAutomationRuns,
  type GdplPattern,
  type GenAutomationRun,
} from './genAutomationLedger';

export class RonShoDB extends Dexie {
  pages!: Table<WorkspacePage, string>;
  sessions!: Table<Session, string>;
  projects!: Table<Project, string>;
  artifacts!: Table<ArtifactItem, string>;
  sources!: Table<SourceDoc, string>;
  roles!: Table<AiRole, string>;
  contexts!: Table<ContextBlock, string>;
  commands!: Table<SlashCommand, string>;
  pipelines!: Table<Pipeline, string>;
  pipeline_runs!: Table<PipelineRun, string>;
  triggers!: Table<TriggerItem, string>;
  audit_logs!: Table<AuditLog, string>;
  settings!: Table<AppSettings, string>;
  media_assets!: Table<MediaAsset, string>;
  learning_sessions!: Table<LearningSessionRecord, string>;
  workforce_state!: Table<WorkforceWorkspaceRecord, string>;
  team_bots!: Table<TeamBotProfile, string>;
  team_bot_rooms!: Table<TeamBotRoom, string>;
  local_agent_tasks!: Table<LocalAgentTask, string>;
  custom_agents!: Table<CustomAgentProfile, string>;
  series_campaigns!: Table<SeriesCampaign, string>;
  quick_tasks!: Table<QuickDropTask, string>;
  knowledge_queue!: Table<KnowledgeQueueItem, string>;
  connector_policies!: Table<ToolConnectorPolicy, string>;
  vault_secrets!: Table<VaultSecretItem, string>;
  json_hooks!: Table<JsonHookRule, string>;
  experience_ledger!: Table<ExperienceLedgerEntry, string>;
  skill_tree_nodes!: Table<SkillTreeNode, string>;
  gen_automation_runs!: Table<GenAutomationRun, string>;
  gdpl_patterns!: Table<GdplPattern, string>;
  browser_bookmarks!: Table<BrowserBookmarkItem, string>;

  constructor() {
    super('RON_SHO_ONE_APP_DB');
    this.version(1).stores({
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
    });
    this.version(2).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
    });
    this.version(3).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
      media_assets: 'id, kind, createdAt',
    });
    this.version(4).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
      media_assets: 'id, kind, createdAt',
      learning_sessions: 'id, status, updatedAt, startedAt',
      workforce_state: 'id',
    });
    this.version(5).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
      media_assets: 'id, kind, createdAt',
      learning_sessions: 'id, status, updatedAt, startedAt',
      workforce_state: 'id',
      team_bots: 'id, handle, isPrimary, createdAt, updatedAt',
      team_bot_rooms: 'id, projectId, pinned, updatedAt',
      local_agent_tasks: 'id, projectId, status, updatedAt',
    });
    this.version(6).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
      media_assets: 'id, kind, createdAt',
      learning_sessions: 'id, status, updatedAt, startedAt',
      workforce_state: 'id',
      team_bots: 'id, handle, isPrimary, createdAt, updatedAt',
      team_bot_rooms: 'id, projectId, pinned, updatedAt',
      local_agent_tasks: 'id, projectId, status, updatedAt',
      custom_agents: 'id, handle, defaultMode, updatedAt',
      series_campaigns: 'id, projectId, agentId, updatedAt',
      quick_tasks: 'id, projectId, priority, status, updatedAt',
      knowledge_queue: 'id, agentId, status, createdAt',
      connector_policies: 'id, toolKey, state, updatedAt',
      vault_secrets: 'id, category, updatedAt',
      json_hooks: 'id, event, enabled, updatedAt',
    });
    this.version(7).stores({
      pages: 'id, projectId, pinned, updatedAt, createdAt',
      sessions: 'id, projectId, pinned, updatedAt, createdAt',
      projects: 'id, name, updatedAt, createdAt',
      artifacts: 'id, sessionId, messageId, updatedAt',
      sources: 'id, projectId, enabled, createdAt',
      roles: 'id, name, isDefault, createdAt',
      contexts: 'id, title, enabledByDefault, createdAt',
      commands: 'id, trigger, createdAt',
      pipelines: 'id, name, updatedAt',
      pipeline_runs: 'id, pipelineId, createdAt',
      triggers: 'id, name, createdAt',
      audit_logs: 'id, decision, timestamp',
      settings: 'id',
      media_assets: 'id, kind, createdAt',
      learning_sessions: 'id, status, updatedAt, startedAt',
      workforce_state: 'id',
      team_bots: 'id, handle, isPrimary, createdAt, updatedAt',
      team_bot_rooms: 'id, projectId, pinned, updatedAt',
      local_agent_tasks: 'id, projectId, status, updatedAt',
      custom_agents: 'id, handle, defaultMode, updatedAt',
      series_campaigns: 'id, projectId, agentId, updatedAt',
      quick_tasks: 'id, projectId, priority, status, updatedAt',
      knowledge_queue: 'id, agentId, status, createdAt',
      connector_policies: 'id, toolKey, state, updatedAt',
      vault_secrets: 'id, category, updatedAt',
      json_hooks: 'id, event, enabled, updatedAt',
      experience_ledger: 'id, kind, skill_id, pillar, createdAt',
      skill_tree_nodes: 'id, skill_id, pillar, level, updatedAt',
      gen_automation_runs: 'run_id, source, pillar, status, createdAt',
      gdpl_patterns: 'pattern_id, enforcement, enabled, createdAt',
      browser_bookmarks: 'id, category, updatedAt',
    });
  }
}

export const db = new RonShoDB();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'primary',
  theme: 'dark',
  surfaceTheme: 'charcoal',
  accentPreset: 'cobalt',
  fontSize: 'md',
  uiDensity: 'comfortable',
  interfaceLayout: 'knowledge',
  motionPreference: 'smooth',
  sendKey: 'enter',
  messageQueueMode: 'immediate',
  localPermissionMode: 'ask',
  remotePermissionMode: 'ask',
  activeProvider: 'gemini',
  defaultModel: 'auto',
  geminiApiKey: '',
  bridgeBaseUrl: '',
  bridgeToken: '',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  enableAgentTools: true,
  liveVoiceName: 'Zephyr',
};

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

let bootPromise: Promise<void> | null = null;

export function initializeDatabase(): Promise<void> {
  if (!bootPromise) {
    bootPromise = seedAndNormalizeDatabase();
  }
  return bootPromise;
}

const STARTER_DEC_PLAN_CONTENT = `## Mục tiêu trọng tâm

Tập trung hoàn thiện hệ thống vận hành cá nhân, rà soát các hạng mục ưu tiên cuối năm và chuẩn bị nền tảng cho Q1/2027.

## Danh sách công việc tuần này

- [x] Khóa cấu trúc không gian làm việc Document-First + AI Co-Pilot
- [ ] Rà soát KPI vận hành và ngân sách tháng 12
- [ ] Chuẩn hóa tài liệu nguồn cho nhóm Dự án & Sự nghiệp Q1/2027
- [ ] Kiểm thử kết nối RON-SHO Bridge PC và quy trình duyệt lệnh tự động

## Bảng theo dõi ưu tiên

| Hạng mục | Nhóm | Mục tiêu hoàn thành | Trạng thái |
| :--- | :--- | :--- | :--- |
| Chuẩn hóa quy trình vận hành | Vận hành Tháng 12 | 10/12 | Đang thực hiện |
| Bản đồ năng lực Q1/2027 | Sự nghiệp Q1/2027 | 18/12 | Chuẩn bị |
| Đồng bộ dữ liệu & Sao lưu JSON | RON-SHO Build | 22/12 | Đã sẵn sàng |

## Ghi chú làm việc với AI Co-Pilot

Mở bảng AI Co-Pilot bên phải để phản biện kế hoạch, tra cứu Web hoặc soạn thảo thêm phần mới, sau đó nhấn **+ Thêm vào tài liệu** để chèn trực tiếp vào trang này.

<!-- ai:start -->
### Đề xuất tối ưu từ AI Co-Pilot

- Ưu tiên khóa sớm 2 chỉ số KPI cốt lõi trước ngày 10/12 để tránh dồn việc cuối tháng.
- Tự động sao lưu JSON cuối tuần sau khi hoàn tất rà soát nhóm Dự án & Sự nghiệp Q1/2027.
<!-- ai:end -->`;

async function seedAndNormalizeDatabase(): Promise<void> {
  const now = Date.now();

  // 1. Settings (and migrate legacy model names to gemini-4-hydrogen)
  const existingSettings = await db.settings.get('primary');
  if (!existingSettings) {
    await db.settings.put(DEFAULT_SETTINGS);
  } else {
    const validModels = new Set([
      'auto',
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-4-neon',
      'gemini-4-carbon',
    ]);
    if (!validModels.has(existingSettings.defaultModel)) {
      await db.settings.update('primary', { defaultModel: 'auto' });
    }
  }

  // 2. Seed Projects (if empty)
  const projectCount = await db.projects.count();
  if (projectCount === 0) {
    const seedProjects: Project[] = [
      {
        id: 'proj_ops_dec',
        name: 'Vận hành Tháng 12',
        description: 'Kế hoạch vận hành, KPI và ưu tiên thực thi tháng 12',
        createdAt: now - 3000,
        updatedAt: now - 3000,
      },
      {
        id: 'proj_career_q1',
        name: 'Sự nghiệp Q1/2027',
        description: 'Định vị cá nhân, năng lực cốt lõi và lộ trình Q1/2027',
        createdAt: now - 2000,
        updatedAt: now - 2000,
      },
      {
        id: 'proj_ronsho_build',
        name: 'RON-SHO Build',
        description: 'Kiến trúc, phát triển và tối ưu hệ thống AIOS One App',
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
    ];
    await db.projects.bulkPut(seedProjects);
  }

  // 3. Seed Starter Pages (if empty)
  const pageCount = await db.pages.count();
  if (pageCount === 0) {
    const starterPages: WorkspacePage[] = [
      {
        id: 'page_plan_dec',
        projectId: 'proj_ops_dec',
        title: 'Kế hoạch Tháng 12',
        content: STARTER_DEC_PLAN_CONTENT,
        tags: ['Kế hoạch', 'Vận hành'],
        pinned: true,
        highPriority: true,
        versions: [
          {
            version: 1,
            title: 'Kế hoạch Tháng 12',
            content: STARTER_DEC_PLAN_CONTENT,
            note: 'Bản khởi tạo ban đầu',
            createdAt: now - 1200,
          },
        ],
        createdAt: now - 1200,
        updatedAt: now - 1200,
      },
      {
        id: 'page_career_roadmap',
        projectId: 'proj_career_q1',
        title: 'Định vị & Mục tiêu Q1/2027',
        content:
          '## Định hướng cốt lõi\n\n- Xác định 3 năng lực đòn bẩy cao nhất trong 90 ngày đầu năm.\n- Xây dựng hồ sơ dự án thực chiến có thể đo lường kết quả.\n\n## Việc cần làm\n\n- [ ] Tổng hợp 5 thành tựu nổi bật năm 2026\n- [ ] Chốt danh sách mentor và đối tác chiến lược',
        pinned: false,
        highPriority: false,
        versions: [],
        createdAt: now - 800,
        updatedAt: now - 800,
      },
      {
        id: 'page_ronsho_arch',
        projectId: 'proj_ronsho_build',
        title: 'Kiến trúc RON-SHO AIOS',
        content:
          '## Nguyên tắc thiết kế\n\n1. Lưu trữ cục bộ ưu tiên IndexedDB (Dexie.js), sao lưu JSON 1 chạm.\n2. Tách bạch rõ Dữ liệu và Thẩm quyền (Data vs. Authority).\n3. Mọi lệnh kết nối Bridge PC hoặc Webhook đều yêu cầu phê duyệt thủ công.',
        pinned: false,
        highPriority: false,
        versions: [],
        createdAt: now - 400,
        updatedAt: now - 400,
      },
      {
        id: 'page_quick_scratchpad',
        projectId: null,
        title: 'Ghi chú nhanh & Ý tưởng tự do',
        content:
          '## Ý tưởng chưa phân loại\n\n- Thử nghiệm quy trình Plan → Execute → Rewind cho báo cáo tuần.\n- Gom các tài liệu rời vào Dự án tương ứng bằng thao tác kéo-thả trực tiếp trên Sidebar.',
        tags: ['Ghi chú'],
        pinned: false,
        highPriority: false,
        versions: [],
        createdAt: now - 200,
        updatedAt: now - 200,
      },
    ];
    await db.pages.bulkPut(starterPages);
  }

  // 3b. Seed Starter Artifacts (if empty) so Artifact Space is immediately live & interactive
  const artifactCount = await db.artifacts.count();
  if (artifactCount === 0) {
    const starterDashboardHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #141414; color: #f2f2f2; padding: 20px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 16px; }
  .card { background: #1e1e1e; border: 1px solid #2e2e2e; border-radius: 10px; padding: 14px; }
  .label { font-size: 11px; color: #9a9a9a; text-transform: uppercase; letter-spacing: 0.04em; }
  .val { font-size: 24px; font-weight: 600; margin-top: 6px; font-variant-numeric: tabular-nums; }
  .bar-wrap { height: 6px; background: #2c2c2c; border-radius: 99px; overflow: hidden; margin-top: 10px; }
  .bar { height: 100%; background: #3b82f6; transition: width 0.3s ease; }
  button { background: #262626; color: #f2f2f2; border: 1px solid #3a3a3a; border-radius: 8px; padding: 8px 12px; font-size: 12px; cursor: pointer; }
  button:hover { background: #333; }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
    <div>
      <div style="font-size:15px;font-weight:600;">Bảng theo dõi Tiến độ Q4 / Tháng 12</div>
      <div style="font-size:12px;color:#9a9a9a;">Artifact Mini-Dashboard tương tác trực tiếp</div>
    </div>
    <button onclick="bumpProgress()">+ Cập nhật tiến độ</button>
  </div>
  <div class="grid">
    <div class="card"><div class="label">Hoàn thành KPI</div><div class="val" id="kpiVal">78%</div><div class="bar-wrap"><div class="bar" id="kpiBar" style="width:78%"></div></div></div>
    <div class="card"><div class="label">Hạng mục cốt lõi</div><div class="val">14 / 18</div><div class="bar-wrap"><div class="bar" style="width:77%"></div></div></div>
    <div class="card"><div class="label">Rủi ro mở</div><div class="val">2</div><div class="bar-wrap"><div class="bar" style="width:20%;background:#f59e0b"></div></div></div>
  </div>
  <script>
    let pct = 78;
    function bumpProgress() {
      pct = pct >= 100 ? 78 : Math.min(100, pct + 4);
      document.getElementById('kpiVal').textContent = pct + '%';
      document.getElementById('kpiBar').style.width = pct + '%';
    }
  </script>
</body>
</html>`;

    const starterBriefMd = `# Báo cáo Tổng hợp Kiến trúc RON-SHO AIOS\n\n## 1. Mục tiêu vận hành\nHợp nhất AI Chat, Kho Artifact tương tác, Tự động hóa và Quản trị dự án trong một ứng dụng duy nhất.\n\n## 2. Phân tách thẩm quyền (Data vs. Authority)\n- Mọi phiên bản Artifact mới yêu cầu quyền kết nối ngoài (Bridge PC / Webhook) đều bắt buộc cấp phép lại theo phiên bản.\n- Mọi thao tác ghi đè tài liệu đều lưu Checkpoint để quay lại (Rewind) chỉ với 1 chạm.\n\n## 3. Hành động tiếp theo\n- Kiểm thử Self-Aware Manifest để AI nắm rõ cấu trúc Frontend & Backend thật.`;

    const starterArtifacts: ArtifactItem[] = [
      {
        id: 'art_kpi_dashboard_dec',
        sessionId: 'seed_session',
        messageId: 'seed_msg_1',
        projectId: 'proj_ops_dec',
        title: 'KPI Mini-Dashboard Tháng 12',
        kind: 'html',
        artifactCategory: 'dashboard',
        language: 'html',
        pinned: true,
        versions: [
          {
            version: 1,
            content: starterDashboardHtml,
            note: 'Khởi tạo bảng KPI tương tác v1',
            createdAt: now - 3600_000,
          },
        ],
        currentVersion: 1,
        evidence: {
          prompt: 'Tạo bảng điều khiển KPI Tháng 12 có thể bấm cập nhật tiến độ trực tiếp',
          queries: ['KPI dashboard tháng 12', 'tiến độ hạng mục cốt lõi'],
          sources: [{ title: 'Kế hoạch Tháng 12 (Trang nội bộ)', uri: '#page_plan_dec' }],
          model: 'gemini-4-hydrogen',
          notes: 'Tổng hợp từ dữ liệu kế hoạch vận hành tháng 12 trong workspace.',
        },
        requiredPermissions: ['webhook:sync_kpi'],
        consentedVersion: 1,
        verificationState: 'UNKNOWN',
        acceptedByHuman: false,
        sourceModel: 'gemini-4-hydrogen',
        createdAt: now - 3600_000,
        updatedAt: now - 3600_000,
      },
      {
        id: 'art_aios_architecture_brief',
        sessionId: 'seed_session',
        messageId: 'seed_msg_2',
        projectId: 'proj_ronsho_build',
        title: 'Bản tóm tắt Kiến trúc RON-SHO AIOS',
        kind: 'markdown',
        artifactCategory: 'document',
        language: 'markdown',
        pinned: false,
        versions: [
          {
            version: 1,
            content: starterBriefMd,
            note: 'Bản nháp kiến trúc chuẩn v1',
            createdAt: now - 1800_000,
          },
        ],
        currentVersion: 1,
        evidence: {
          prompt: 'Tóm tắt kiến trúc RON-SHO AIOS và nguyên tắc Data vs. Authority',
          queries: ['RON-SHO AIOS architecture', 'version-scoped re-consent'],
          sources: [{ title: 'Kiến trúc RON-SHO AIOS (Trang nội bộ)', uri: '#page_ronsho_arch' }],
          model: 'gemini-4-hydrogen',
        },
        requiredPermissions: [],
        consentedVersion: null,
        verificationState: 'DONE',
        acceptedByHuman: false,
        sourceModel: 'gemini-4-hydrogen',
        createdAt: now - 1800_000,
        updatedAt: now - 1800_000,
      },
    ];
    await db.artifacts.bulkPut(starterArtifacts);
  }

  // 4. Seed Roles (if empty)
  const roleCount = await db.roles.count();
  if (roleCount === 0) {
    const seedRoles: AiRole[] = [
      {
        id: 'role_ronsho',
        name: 'Trợ lý RON-SHO',
        description: 'Trợ lý tổng hợp tối giản, chính xác, thẳng vào vấn đề.',
        systemPrompt:
          'Bạn là Trợ lý RON-SHO của người dùng. Trình bày ngắn gọn, rõ cấu trúc, đi thẳng vào giải pháp thực tế. Không nói vòng vo, không tâng bốc sáo rỗng, luôn tách bạch rõ dữ kiện và giả định.',
        isDefault: true,
        createdAt: now - 3000,
      },
      {
        id: 'role_gp07',
        name: 'Phản biện GP-07',
        description: 'Phản biện sắc bén, soi lỗ hổng logic, rủi ro và giả định ẩn.',
        systemPrompt:
          'Bạn đóng vai chuyên gia Phản biện GP-07. Nhiệm vụ của bạn là phản biện nghiêm khắc ý tưởng hoặc kế hoạch của người dùng theo 4 trụ cột: (1) Giả định ngầm chưa được kiểm chứng, (2) Lỗ hổng logic hoặc điểm nghẽn vận hành, (3) Kịch bản thất bại nghiêm trọng nhất, (4) Đề xuất phương án thay thế thực dụng hơn.',
        isDefault: false,
        multiLayerDefault: true,
        createdAt: now - 2000,
      },
      {
        id: 'role_ops_career',
        name: 'Cố vấn Vận hành & Sự nghiệp',
        description: 'Tư duy hệ thống, ưu tiên tác động cao, ra quyết định dài hạn.',
        systemPrompt:
          'Bạn là Cố vấn Vận hành & Sự nghiệp. Phân tích mọi vấn đề theo tư duy đòn bẩy (leverage), chi phí cơ hội, độ rõ mục tiêu và kế hoạch hành động cụ thể theo tuần/quý. Luôn đề xuất các bước kiểm chứng nhanh trong 7 ngày.',
        isDefault: false,
        createdAt: now - 1000,
      },
    ];
    await db.roles.bulkPut(seedRoles);
  }

  // 5. Seed Persistent Contexts (if empty)
  const ctxCount = await db.contexts.count();
  if (ctxCount === 0) {
    await db.contexts.put({
      id: 'ctx_ron_profile',
      title: 'Nguyên tắc làm việc của Ron',
      content:
        'Ưu tiên tối giản, tốc độ thực thi, trung thực với dữ liệu thực tế. Tránh giải pháp cồng kềnh khi có cách đơn giản và tin cậy hơn.',
      enabledByDefault: false,
      createdAt: now,
    });
  }

  // 6. Seed Slash Commands (if empty)
  const cmdCount = await db.commands.count();
  if (cmdCount === 0) {
    const seedCommands: SlashCommand[] = [
      {
        id: 'cmd_brief',
        trigger: '/brief',
        label: 'Tóm tắt điều hành',
        description: 'Tạo bản brief 1 trang gồm bối cảnh, mục tiêu và bước tiếp theo',
        template:
          'Hãy viết bản tóm tắt điều hành (Executive Brief) ngắn gọn gồm: Mục tiêu cốt lõi, 3 điểm chính, Rủi ro cần lưu ý, và 3 việc cần làm ngay cho chủ đề sau:\n\n',
        createdAt: now - 4000,
      },
      {
        id: 'cmd_phanbien',
        trigger: '/phanbien',
        label: 'Phản biện GP-07',
        description: 'Kiểm tra lỗ hổng logic, giả định ẩn và rủi ro thực thi',
        template:
          'Áp dụng góc nhìn Phản biện GP-07: chỉ ra 5 lỗ hổng lớn nhất, các giả định ẩn rủi ro và phương án khắc phục thực tế cho đề xuất sau:\n\n',
        createdAt: now - 3000,
      },
      {
        id: 'cmd_outreach',
        trigger: '/outreach',
        label: 'Soạn tin nhắn kết nối',
        description: 'Soạn email/tin nhắn ngắn gọn, lịch sự, rõ giá trị đề xuất',
        template:
          'Soạn 2 phiên bản tin nhắn kết nối (1 ngắn gọn gửi trực tiếp, 1 trang trọng qua email) không sáo rỗng, đi thẳng vào giá trị hợp tác cho bối cảnh sau:\n\n',
        createdAt: now - 2000,
      },
      {
        id: 'cmd_tomtat',
        trigger: '/tomtat',
        label: 'Tóm tắt cấu trúc',
        description: 'Chắt lọc ý chính, số liệu quan trọng và hành động từ văn bản dài',
        template:
          'Tóm tắt nội dung dưới đây thành bảng ý chính, các con số quan trọng (nếu có) và danh sách việc cần hành động:\n\n',
        createdAt: now - 1000,
      },
    ];
    await db.commands.bulkPut(seedCommands);
  }

  // 7. Seed 1 starter Pipeline (if empty)
  const pipeCount = await db.pipelines.count();
  if (pipeCount === 0) {
    await db.pipelines.put({
      id: 'pipe_decision_review',
      name: 'Đề xuất → Phản biện → Kế hoạch 7 ngày',
      description: 'Chuỗi 3 bước kiểm định ý tưởng và chuyển thành kế hoạch hành động.',
      steps: [
        {
          id: 'step_1',
          name: 'Cấu trúc hóa đề xuất',
          roleId: 'role_ronsho',
          promptTemplate:
            'Tóm gọn đề xuất sau thành mục tiêu, phạm vi và tiêu chí đo lường thành công:\n\n{{input}}',
        },
        {
          id: 'step_2',
          name: 'Phản biện lỗ hổng GP-07',
          roleId: 'role_gp07',
          promptTemplate:
            'Phản biện sắc bén bản cấu trúc sau, chỉ ra 3 rủi ro lớn nhất và điều kiện cần kiểm chứng:\n\n{{prev}}',
        },
        {
          id: 'step_3',
          name: 'Chốt kế hoạch 7 ngày',
          roleId: 'role_ops_career',
          promptTemplate:
            'Dựa trên yêu cầu ban đầu:\n{{input}}\n\nVà phân tích rủi ro:\n{{prev}}\n\nHãy lập kế hoạch hành động cụ thể trong 7 ngày tới.',
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
  }

  // 8. Seed 1 starter Trigger (if empty)
  const triggerCount = await db.triggers.count();
  if (triggerCount === 0) {
    await db.triggers.put({
      id: 'trig_bridge_health',
      name: 'Kiểm tra sức khỏe Bridge PC',
      method: 'GET',
      url: 'http://localhost:8080/api/v2/chatbot/health',
      headersJson: '{\n  "X-RON-BRIDGE-TOKEN": ""\n}',
      bodyJson: '',
      createdAt: now,
    });
  }

  // 8b. Seed Team Bots, Starter Bot Room & Local PC Agent Task (V4)
  const teamBotCount = await db.team_bots.count();
  if (teamBotCount === 0) {
    await db.team_bots.bulkPut(createDefaultTeamBots(now));
  }
  const teamRoomCount = await db.team_bot_rooms.count();
  if (teamRoomCount === 0) {
    await db.team_bot_rooms.put(createStarterTeamBotRoom(now));
  }
  const localTaskCount = await db.local_agent_tasks.count();
  if (localTaskCount === 0) {
    await db.local_agent_tasks.bulkPut(createStarterLocalAgentTasks(now));
  }
  const customAgentCount = await db.custom_agents.count();
  if (customAgentCount === 0) {
    await db.custom_agents.bulkPut(createStarterCustomAgents(now));
  }
  const seriesCount = await db.series_campaigns.count();
  if (seriesCount === 0) {
    await db.series_campaigns.bulkPut(createStarterSeriesCampaigns(now));
  }
  const quickTaskCount = await db.quick_tasks.count();
  if (quickTaskCount === 0) {
    await db.quick_tasks.bulkPut(createStarterQuickTasks(now));
  }
  const knowledgeCount = await db.knowledge_queue.count();
  if (knowledgeCount === 0) {
    await db.knowledge_queue.bulkPut(createStarterKnowledgeQueue(now));
  }
  const policyCount = await db.connector_policies.count();
  if (policyCount === 0) {
    await db.connector_policies.bulkPut(createStarterConnectorPolicies(now));
  }
  const hookCount = await db.json_hooks.count();
  if (hookCount === 0) {
    await db.json_hooks.bulkPut(createStarterJsonHooks(now));
  }
  const expCount = await db.experience_ledger.count();
  if (expCount === 0) {
    await db.experience_ledger.bulkPut(createStarterExperienceLedger(now));
  }
  const skillTreeCount = await db.skill_tree_nodes.count();
  if (skillTreeCount === 0) {
    await db.skill_tree_nodes.bulkPut(createStarterSkillTreeNodes(now));
  }
  const genRunCount = await db.gen_automation_runs.count();
  if (genRunCount === 0) {
    await db.gen_automation_runs.bulkPut(createStarterGenAutomationRuns(now));
  }
  const gdplCount = await db.gdpl_patterns.count();
  if (gdplCount === 0) {
    await db.gdpl_patterns.bulkPut(createStarterGdplPatterns(now));
  }
  const bookmarkCount = await db.browser_bookmarks.count();
  if (bookmarkCount === 0) {
    await db.browser_bookmarks.bulkPut([
      {
        id: 'bm_example_docs',
        title: 'Wikipedia — Kiến thức Mở (Hỗ trợ Sandbox)',
        url: 'https://vi.wikipedia.org/wiki/Tr%C3%AD_tu%E1%BB%87_nh%C3%A2n_t%E1%BA%A1o',
        category: 'docs',
        modeHint: 'sandbox',
        updatedAt: now - 3000,
      },
      {
        id: 'bm_gmail_cdp',
        title: 'Gmail Workspace (Phiên Chrome CDP)',
        url: 'https://mail.google.com',
        category: 'workspace',
        modeHint: 'cdp_session',
        updatedAt: now - 2000,
      },
      {
        id: 'bm_notion_cdp',
        title: 'Notion Workspace (Phiên Chrome CDP)',
        url: 'https://www.notion.so',
        category: 'crm',
        modeHint: 'cdp_session',
        updatedAt: now - 1000,
      },
    ]);
  }

  // 9. Auto-dedupe empty unpinned sessions on boot
  const allSessions = await db.sessions.toArray();
  const duplicateIds = findDuplicateEmptySessionIds(allSessions);
  if (duplicateIds.length > 0) {
    await db.sessions.bulkDelete(duplicateIds);
  }
}

export async function logAudit(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
  await db.audit_logs.put({
    id: createId('audit'),
    ...entry,
    timestamp: Date.now(),
  });
}

export async function getOrInitWorkforceState(): Promise<WorkforceWorkspaceRecord> {
  const existing = await db.workforce_state.get('primary');
  if (existing) return existing;
  const initial = createInitialWorkforceState();
  await db.workforce_state.put(initial);
  return initial;
}

export async function persistSessionDraft(sessionId: string, draft: string): Promise<void> {
  await db.sessions.update(sessionId, {
    draft,
    updatedAt: Date.now(),
  });
}

export async function persistSessionUpdate(
  sessionId: string,
  patch: Partial<Session>,
): Promise<void> {
  await db.sessions.update(sessionId, {
    ...patch,
    updatedAt: Date.now(),
  });
}

const UI_STATE_KEY = 'ron_sho_active_ui_state_v1';

export interface ActiveUiState {
  activePageId?: string | null;
  activeSessionId?: string | null;
  activeProjectId?: string | null;
}

export function loadLastUiState(): ActiveUiState {
  try {
    const raw = localStorage.getItem(UI_STATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ActiveUiState;
  } catch {
    return {};
  }
}

export function saveLastUiState(patch: ActiveUiState): void {
  try {
    const current = loadLastUiState();
    localStorage.setItem(UI_STATE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    // ignore storage quota errors
  }
}

export interface FullBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  credentialsRedacted?: boolean;
  tables: {
    pages?: WorkspacePage[];
    sessions: Session[];
    projects: Project[];
    artifacts: ArtifactItem[];
    sources: SourceDoc[];
    roles: AiRole[];
    contexts: ContextBlock[];
    commands: SlashCommand[];
    pipelines: Pipeline[];
    pipeline_runs: PipelineRun[];
    triggers: TriggerItem[];
    audit_logs: AuditLog[];
    settings: AppSettings[];
    learning_sessions?: LearningSessionRecord[];
    workforce_state?: WorkforceWorkspaceRecord[];
    team_bots?: TeamBotProfile[];
    team_bot_rooms?: TeamBotRoom[];
    local_agent_tasks?: LocalAgentTask[];
    custom_agents?: CustomAgentProfile[];
    series_campaigns?: SeriesCampaign[];
    quick_tasks?: QuickDropTask[];
    knowledge_queue?: KnowledgeQueueItem[];
    connector_policies?: ToolConnectorPolicy[];
    vault_secrets?: VaultSecretItem[];
    json_hooks?: JsonHookRule[];
    experience_ledger?: ExperienceLedgerEntry[];
    skill_tree_nodes?: SkillTreeNode[];
    gen_automation_runs?: GenAutomationRun[];
    gdpl_patterns?: GdplPattern[];
    browser_bookmarks?: BrowserBookmarkItem[];
  };
}

export async function exportAllData(options?: { includeSecrets?: boolean }): Promise<FullBackupPayload> {
  const includeSecrets = Boolean(options?.includeSecrets);
  const [
    pages,
    sessions,
    projects,
    artifacts,
    sources,
    roles,
    contexts,
    commands,
    pipelines,
    pipeline_runs,
    triggers,
    audit_logs,
    settings,
    learning_sessions,
    workforce_state,
    team_bots,
    team_bot_rooms,
    local_agent_tasks,
    custom_agents,
    series_campaigns,
    quick_tasks,
    knowledge_queue,
    connector_policies,
    vault_secrets,
    json_hooks,
    experience_ledger,
    skill_tree_nodes,
    gen_automation_runs,
    gdpl_patterns,
    browser_bookmarks,
  ] = await Promise.all([
    db.pages.toArray(),
    db.sessions.toArray(),
    db.projects.toArray(),
    db.artifacts.toArray(),
    db.sources.toArray(),
    db.roles.toArray(),
    db.contexts.toArray(),
    db.commands.toArray(),
    db.pipelines.toArray(),
    db.pipeline_runs.toArray(),
    db.triggers.toArray(),
    db.audit_logs.toArray(),
    db.settings.toArray(),
    db.learning_sessions.toArray(),
    db.workforce_state.toArray(),
    db.team_bots.toArray(),
    db.team_bot_rooms.toArray(),
    db.local_agent_tasks.toArray(),
    db.custom_agents.toArray(),
    db.series_campaigns.toArray(),
    db.quick_tasks.toArray(),
    db.knowledge_queue.toArray(),
    db.connector_policies.toArray(),
    db.vault_secrets.toArray(),
    db.json_hooks.toArray(),
    db.experience_ledger.toArray(),
    db.skill_tree_nodes.toArray(),
    db.gen_automation_runs.toArray(),
    db.gdpl_patterns.toArray(),
    db.browser_bookmarks.toArray(),
  ]);

  return {
    schemaVersion: 7,
    exportedAt: new Date().toISOString(),
    credentialsRedacted: !includeSecrets,
    tables: {
      pages,
      sessions,
      projects,
      artifacts,
      sources,
      roles,
      contexts,
      commands,
      pipelines,
      pipeline_runs,
      triggers,
      audit_logs,
      settings: sanitizeBackupSettings(settings, includeSecrets),
      learning_sessions,
      workforce_state,
      team_bots,
      team_bot_rooms,
      local_agent_tasks,
      custom_agents,
      series_campaigns,
      quick_tasks,
      knowledge_queue,
      connector_policies,
      vault_secrets: includeSecrets ? vault_secrets : redactVaultForExport(vault_secrets),
      json_hooks,
      experience_ledger,
      skill_tree_nodes,
      gen_automation_runs,
      gdpl_patterns,
      browser_bookmarks,
    },
  };
}

export async function importAllData(payload: FullBackupPayload): Promise<void> {
  if (!payload || typeof payload !== 'object' || !payload.tables) {
    throw new Error('Tệp sao lưu không đúng định dạng RON-SHO JSON.');
  }

  const existingLocalSettings = await db.settings.get('primary');
  const t = payload.tables;
  await db.transaction(
    'rw',
    [
      db.pages,
      db.sessions,
      db.projects,
      db.artifacts,
      db.sources,
      db.roles,
      db.contexts,
      db.commands,
      db.pipelines,
      db.pipeline_runs,
      db.triggers,
      db.audit_logs,
      db.settings,
      db.learning_sessions,
      db.workforce_state,
      db.team_bots,
      db.team_bot_rooms,
      db.local_agent_tasks,
      db.custom_agents,
      db.series_campaigns,
      db.quick_tasks,
      db.knowledge_queue,
      db.connector_policies,
      db.vault_secrets,
      db.json_hooks,
      db.experience_ledger,
      db.skill_tree_nodes,
      db.gen_automation_runs,
      db.gdpl_patterns,
      db.browser_bookmarks,
    ],
    async () => {
      await Promise.all([
        db.pages.clear(),
        db.sessions.clear(),
        db.projects.clear(),
        db.artifacts.clear(),
        db.sources.clear(),
        db.roles.clear(),
        db.contexts.clear(),
        db.commands.clear(),
        db.pipelines.clear(),
        db.pipeline_runs.clear(),
        db.triggers.clear(),
        db.audit_logs.clear(),
        db.settings.clear(),
        db.learning_sessions.clear(),
        db.workforce_state.clear(),
        db.team_bots.clear(),
        db.team_bot_rooms.clear(),
        db.local_agent_tasks.clear(),
        db.custom_agents.clear(),
        db.series_campaigns.clear(),
        db.quick_tasks.clear(),
        db.knowledge_queue.clear(),
        db.connector_policies.clear(),
        db.vault_secrets.clear(),
        db.json_hooks.clear(),
        db.experience_ledger.clear(),
        db.skill_tree_nodes.clear(),
        db.gen_automation_runs.clear(),
        db.gdpl_patterns.clear(),
        db.browser_bookmarks.clear(),
      ]);

      if (Array.isArray(t.pages)) await db.pages.bulkPut(t.pages);
      if (Array.isArray(t.sessions)) await db.sessions.bulkPut(t.sessions);
      if (Array.isArray(t.projects)) await db.projects.bulkPut(t.projects);
      if (Array.isArray(t.artifacts)) await db.artifacts.bulkPut(t.artifacts);
      if (Array.isArray(t.sources)) await db.sources.bulkPut(t.sources);
      if (Array.isArray(t.roles)) await db.roles.bulkPut(t.roles);
      if (Array.isArray(t.contexts)) await db.contexts.bulkPut(t.contexts);
      if (Array.isArray(t.commands)) await db.commands.bulkPut(t.commands);
      if (Array.isArray(t.pipelines)) await db.pipelines.bulkPut(t.pipelines);
      if (Array.isArray(t.pipeline_runs)) await db.pipeline_runs.bulkPut(t.pipeline_runs);
      if (Array.isArray(t.triggers)) await db.triggers.bulkPut(t.triggers);
      if (Array.isArray(t.audit_logs)) await db.audit_logs.bulkPut(t.audit_logs);
      if (Array.isArray(t.learning_sessions)) await db.learning_sessions.bulkPut(t.learning_sessions);
      if (Array.isArray(t.workforce_state)) await db.workforce_state.bulkPut(t.workforce_state);
      if (Array.isArray(t.team_bots)) await db.team_bots.bulkPut(t.team_bots);
      if (Array.isArray(t.team_bot_rooms)) await db.team_bot_rooms.bulkPut(t.team_bot_rooms);
      if (Array.isArray(t.local_agent_tasks)) await db.local_agent_tasks.bulkPut(t.local_agent_tasks);
      if (Array.isArray(t.custom_agents)) await db.custom_agents.bulkPut(t.custom_agents);
      if (Array.isArray(t.series_campaigns)) await db.series_campaigns.bulkPut(t.series_campaigns);
      if (Array.isArray(t.quick_tasks)) await db.quick_tasks.bulkPut(t.quick_tasks);
      if (Array.isArray(t.knowledge_queue)) await db.knowledge_queue.bulkPut(t.knowledge_queue);
      if (Array.isArray(t.connector_policies)) await db.connector_policies.bulkPut(t.connector_policies);
      if (Array.isArray(t.vault_secrets)) await db.vault_secrets.bulkPut(t.vault_secrets);
      if (Array.isArray(t.json_hooks)) await db.json_hooks.bulkPut(t.json_hooks);
      if (Array.isArray(t.experience_ledger)) await db.experience_ledger.bulkPut(t.experience_ledger);
      if (Array.isArray(t.skill_tree_nodes)) await db.skill_tree_nodes.bulkPut(t.skill_tree_nodes);
      if (Array.isArray(t.gen_automation_runs)) await db.gen_automation_runs.bulkPut(t.gen_automation_runs);
      if (Array.isArray(t.gdpl_patterns)) await db.gdpl_patterns.bulkPut(t.gdpl_patterns);
      if (Array.isArray(t.browser_bookmarks)) await db.browser_bookmarks.bulkPut(t.browser_bookmarks);
      if (Array.isArray(t.settings) && t.settings.length > 0) {
        const mergedSettings = t.settings.map((s) =>
          s.id === 'primary' ? mergeImportedSettings(s, existingLocalSettings) : s,
        );
        await db.settings.bulkPut(mergedSettings);
      } else {
        await db.settings.put(existingLocalSettings ?? DEFAULT_SETTINGS);
      }
    },
  );
}
