export type AgentOsModeId =
  | 'workspace_assistant'
  | 'productivity_coach'
  | 'decision_coach'
  | 'vision_coach'
  | 'meeting_transformer'
  | 'content_writer';

export type AgentTriggerKind = 'manual' | 'schedule' | 'page_created' | 'webhook';

export interface PersistentIdentityCard {
  name: string;
  mission: string;
  voiceDna: string;
  coreValues: string[];
  targetAudience: string;
  visualStyleLock: string;
  hardGuardrails: string[];
}

export interface EpisodicMemoryEntry {
  id: string;
  episodeTitle: string;
  summary: string;
  keyDecisions: string[];
  createdAt: number;
}

export interface FactEvidenceEntry {
  id: string;
  claim: string;
  source: string;
  verified: boolean;
  createdAt: number;
}

export interface AgentRoutineRun {
  id: string;
  startedAt: number;
  summary: string;
  generatedPageId?: string | null;
  deltaFromPrevious?: string;
}

export interface CustomAgentProfile {
  id: string;
  name: string;
  handle: string;
  roleSummary: string;
  avatarEmoji: string;
  online: boolean;
  oneJobStatement: string;
  instructionsPageId: string | null;
  instructionsMarkdown: string;
  syncedStyleGuide: string;
  autoPickMode: boolean;
  defaultMode: AgentOsModeId;
  triggerKind: AgentTriggerKind;
  scheduleCron?: string;
  dataScopeProjectIds: string[];
  reviewForMeGp07: boolean;
  proactive7amCheckin: boolean;
  identityCard: PersistentIdentityCard;
  episodicLog: EpisodicMemoryEntry[];
  factLedger: FactEvidenceEntry[];
  recentRoutineRuns: AgentRoutineRun[];
  messagesHandled: number;
  tasksCompleted: number;
  successRatePct: number;
  hoursSavedEstimate: number;
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeQueueItem {
  id: string;
  agentId: string;
  agentName: string;
  source: 'slash_learn' | 'auto_extract' | 'continuity';
  ruleText: string;
  tier: 'core_identity' | 'episodic' | 'fact_ledger';
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  reviewedAt?: number;
}

export type EpisodeStatus = 'idea' | 'writing' | 'gp07_review' | 'published';

export interface SeriesEpisode {
  id: string;
  number: number;
  title: string;
  status: EpisodeStatus;
  brief: string;
  draftContent: string;
  keyFacts: string[];
  linkedPageId?: string | null;
  updatedAt: number;
}

export interface SeriesCampaign {
  id: string;
  title: string;
  projectId: string | null;
  agentId: string;
  masterArc: string;
  visualStyleLock: string;
  episodes: SeriesEpisode[];
  createdAt: number;
  updatedAt: number;
}

export type QuickTaskPriority = 'high' | 'medium' | 'low';

export interface QuickDropTask {
  id: string;
  title: string;
  priority: QuickTaskPriority;
  dueDate: string;
  projectId: string | null;
  sourceLabel: string;
  status: 'todo' | 'in_progress' | 'done';
  createdAt: number;
  updatedAt: number;
}

export interface ContinuityFinding {
  severity: 'warn' | 'conflict';
  category: 'guardrail' | 'voice' | 'fact_contradiction' | 'missing_arc';
  message: string;
  reference?: string;
}

export interface ContinuityCheckResult {
  passed: boolean;
  score: number;
  findings: ContinuityFinding[];
  checkedAgainstEpisodes: number;
}

export const AGENT_OS_MODES: ReadonlyArray<{
  id: AgentOsModeId;
  label: string;
  shortHint: string;
  keywords: string[];
  systemDirective: string;
}> = [
  {
    id: 'workspace_assistant',
    label: 'Workspace Assistant',
    shortHint: 'Tổng hợp tài liệu, quản trị dự án, tra cứu nội bộ',
    keywords: ['tổng hợp', 'dự án', 'trang', 'tài liệu', 'tra cứu', 'tóm tắt', 'workspace'],
    systemDirective: 'Vai trò Workspace Assistant: tổng hợp chính xác từ tài liệu/dự án, trích dẫn nguồn rõ ràng.',
  },
  {
    id: 'productivity_coach',
    label: 'Productivity Coach',
    shortHint: 'Tối ưu lịch trình, chặn lan man, ưu tiên việc trọng tâm',
    keywords: ['ưu tiên', 'lịch', 'kế hoạch ngày', 'năng suất', 'tập trung', 'deadline', 'việc hôm nay'],
    systemDirective: 'Vai trò Productivity Coach: lọc tối đa 3 việc quan trọng nhất, chỉ rõ việc cần cắt bỏ.',
  },
  {
    id: 'decision_coach',
    label: 'Decision Coach',
    shortHint: 'Phản biện phương án, ma trận rủi ro & đánh đổi',
    keywords: ['quyết định', 'chọn', 'so sánh', 'phản biện', 'rủi ro', 'đánh đổi', 'nên hay không'],
    systemDirective: 'Vai trò Decision Coach: phân tích 2-3 phương án, nêu rõ đánh đổi, giả định ẩn và tiêu chí đảo ngược.',
  },
  {
    id: 'vision_coach',
    label: 'Vision Coach',
    shortHint: 'Chiến lược dài hạn quý/năm, định vị mục tiêu cốt lõi',
    keywords: ['tầm nhìn', 'chiến lược', 'quý', 'năm', 'sứ mệnh', 'định vị', 'dài hạn'],
    systemDirective: 'Vai trò Vision Coach: đối chiếu hành động hiện tại với mục tiêu quý/năm và giá trị cốt lõi.',
  },
  {
    id: 'meeting_transformer',
    label: 'Meeting Transformer',
    shortHint: 'Biến biên bản họp thành hành động, quyết định & email',
    keywords: ['biên bản', 'cuộc họp', 'meeting', 'transcript', 'họp', 'phút họp'],
    systemDirective: 'Vai trò Meeting Transformer: trích xuất quyết định đã chốt, người chịu trách nhiệm, hạn chót và rủi ro mở.',
  },
  {
    id: 'content_writer',
    label: 'Content Writer',
    shortHint: 'Soạn thảo bài viết, kịch bản, chuỗi tập theo Voice DNA',
    keywords: ['viết bài', 'kịch bản', 'nội dung', 'series', 'tập', 'post', 'newsletter', 'blog'],
    systemDirective: 'Vai trò Content Writer: giữ đúng Voice DNA, cấu trúc mạch lạc, không dùng sáo ngữ AI.',
  },
];

export const MEETING_TRANSFORMER_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  category: 'executive' | 'action' | 'comms' | 'analysis';
  promptPrefix: string;
}> = [
  { id: 'mt_exec_summary', label: '1. Tóm tắt điều hành (Executive Summary)', category: 'executive', promptPrefix: 'Chuyển biên bản họp sau thành Tóm tắt điều hành gọn 1 trang (Bối cảnh · 3 điểm mấu chốt · Kết luận):' },
  { id: 'mt_decisions', label: '2. Danh sách Quyết định đã chốt', category: 'executive', promptPrefix: 'Trích xuất toàn bộ Quyết định đã chốt (Quyết định | Người phê duyệt | Lý do | Tác động):' },
  { id: 'mt_action_items', label: '3. Kế hoạch Hành động (Owner + Deadline)', category: 'action', promptPrefix: 'Trích xuất bảng Công việc cần làm gồm Tên việc | Người phụ trách | Mức ưu tiên | Hạn chót:' },
  { id: 'mt_partner_email', label: '4. Thư gửi Đối tác / Khách hàng', category: 'comms', promptPrefix: 'Soạn email chuyên nghiệp gửi đối tác/khách hàng xác nhận nội dung cuộc họp và các bước kế tiếp:' },
  { id: 'mt_risks_blockers', label: '5. Ma trận Rủi ro & Điểm nghẽn', category: 'analysis', promptPrefix: 'Liệt kê mọi rủi ro, điểm nghẽn và phụ thuộc còn mở trong cuộc họp kèm phương án giảm thiểu:' },
  { id: 'mt_project_brief', label: '6. Đề cương Dự án (Project Brief)', category: 'action', promptPrefix: 'Biến biên bản họp thành Đề cương dự án có Mục tiêu, Phạm vi, Mốc bàn giao và KPI:' },
  { id: 'mt_client_recap', label: '7. Báo cáo nhanh cho Lãnh đạo (3 phút đọc)', category: 'executive', promptPrefix: 'Tạo bản cập nhật ngắn cho lãnh đạo theo cấu trúc Đã xong · Đang vướng · Cần quyết định:' },
  { id: 'mt_faq_objections', label: '8. Bảng Câu hỏi mở & Phản biện', category: 'analysis', promptPrefix: 'Tổng hợp các câu hỏi chưa có lời giải và lập luận phản biện phát sinh trong cuộc họp:' },
  { id: 'mt_timeline', label: '9. Lộ trình Mốc thời gian (Timeline)', category: 'action', promptPrefix: 'Sắp xếp mọi cam kết thời gian trong cuộc họp thành lộ trình theo tuần/ngày:' },
  { id: 'mt_slack_update', label: '10. Bản tin Nhóm nội bộ (Chat Update)', category: 'comms', promptPrefix: 'Viết bản tin ngắn gọn gửi nhóm làm việc tóm tắt 5 dòng chính sau cuộc họp:' },
  { id: 'mt_sop_draft', label: '11. Nháp Quy trình chuẩn (SOP)', category: 'action', promptPrefix: 'Trích xuất các bước thao tác đã thống nhất thành Quy trình SOP từng bước:' },
  { id: 'mt_retro', label: '12. Đánh giá Sau họp (Keep / Stop / Start)', category: 'analysis', promptPrefix: 'Đánh giá hiệu quả cuộc họp và dự án theo khung Keep · Stop · Start:' },
];

export const AGENT_PROMPTS_GALLERY: ReadonlyArray<{
  id: string;
  mode: AgentOsModeId;
  title: string;
  prompt: string;
}> = [
  {
    id: 'pg_daily_focus',
    mode: 'productivity_coach',
    title: 'Lọc 3 việc trọng tâm hôm nay',
    prompt: 'Dựa trên mục tiêu quý hiện tại và các tài liệu dự án đang mở, hãy chọn đúng 3 việc tác động lớn nhất hôm nay và chỉ rõ 2 việc nên hoãn.',
  },
  {
    id: 'pg_gp07_decision',
    mode: 'decision_coach',
    title: 'Phản biện quyết định khó (GP-07)',
    prompt: 'Hãy phản biện quyết định này theo 3 lớp: (1) Giả định ẩn đang sai, (2) Kịch bản xấu nhất nếu thất bại, (3) Điều kiện tối thiểu để chốt an toàn.',
  },
  {
    id: 'pg_quarterly_vision',
    mode: 'vision_coach',
    title: 'Kiểm tra độ lệch mục tiêu Quý',
    prompt: 'Đối chiếu toàn bộ dự án đang chạy với mục tiêu quý/năm. Hạng mục nào đang làm phân tán nguồn lực và cần cắt gọn?',
  },
  {
    id: 'pg_meeting_to_tasks',
    mode: 'meeting_transformer',
    title: 'Rút việc từ biên bản họp',
    prompt: 'Đọc biên bản họp sau và trích xuất danh sách công việc theo định dạng: - [Cao/Trung bình/Thấp] Tên việc (Hạn: DD/MM).',
  },
  {
    id: 'pg_workspace_digest',
    mode: 'workspace_assistant',
    title: 'Tổng hợp tiến độ toàn Dự án',
    prompt: 'Tổng hợp trạng thái hiện tại xuyên suốt các trang tài liệu trong Dự án này, nêu rõ phần đã hoàn tất và phần còn trống.',
  },
  {
    id: 'pg_series_draft',
    mode: 'content_writer',
    title: 'Viết nháp tập tiếp theo đúng Voice DNA',
    prompt: 'Dựa trên Identity Card và Episodic Log các tập trước, hãy viết nháp tập tiếp theo giữ nguyên giọng văn, không lặp lại ý cũ.',
  },
];

export const DEFAULT_SYNCED_STYLE_GUIDE = `## Quy chuẩn Giọng văn Dùng chung (Synced Style Guide)
- **Ngôn ngữ**: Tiếng Việt tự nhiên, trực diện, súc tích, có dẫn chứng cụ thể.
- **Cấu trúc**: Đi thẳng vào kết luận/hành động trước, giải thích sau; dùng danh sách có thứ tự khi có quy trình.
- **Tránh tuyệt đối**: Sáo ngữ marketing rỗng, hứa hẹn phóng đại, tự nhận đã hoàn thành khi chưa có bằng chứng kiểm chứng.`;

export function pickAgentOsMode(input: string, fallback: AgentOsModeId = 'workspace_assistant'): {
  mode: AgentOsModeId;
  label: string;
  matchedKeyword: string | null;
  systemDirective: string;
} {
  const lower = (input || '').toLowerCase();
  for (const m of AGENT_OS_MODES) {
    const hit = m.keywords.find((kw) => lower.includes(kw));
    if (hit) {
      return {
        mode: m.id,
        label: m.label,
        matchedKeyword: hit,
        systemDirective: m.systemDirective,
      };
    }
  }
  const fb = AGENT_OS_MODES.find((m) => m.id === fallback) ?? AGENT_OS_MODES[0];
  return {
    mode: fb.id,
    label: fb.label,
    matchedKeyword: null,
    systemDirective: fb.systemDirective,
  };
}

function slugHandle(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return `@${ascii || 'agent_v5'}`;
}

/**
 * Conversational Bot Hiring (Grok Bot 1.6 standard):
 * Turn 1 Vietnamese natural-language job brief into a crisp One-Bot-One-Job agent draft.
 */
export function draftAgentFromVietnameseBrief(
  brief: string,
  now = Date.now(),
): Omit<CustomAgentProfile, 'id'> {
  const clean = brief.trim();
  const picked = pickAgentOsMode(clean);
  const firstSentence = clean.split(/[.!?\n]/)[0]?.trim() || 'Trợ lý chuyên trách mới';
  const shortSummary =
    firstSentence.length > 96 ? `${firstSentence.slice(0, 93)}...` : firstSentence;

  let name = 'Trợ lý Chuyên trách';
  let avatarEmoji = '⚡';
  if (/biên bản|họp|meeting/i.test(clean)) {
    name = 'Thư ký Biên bản';
    avatarEmoji = '📝';
  } else if (/nội dung|viết|series|video|kịch bản|blog/i.test(clean)) {
    name = 'Biên tập Nội dung';
    avatarEmoji = '✍️';
  } else if (/tài chính|ngân sách|chi phí|kpi|doanh thu/i.test(clean)) {
    name = 'Chuyên gia KPI';
    avatarEmoji = '📊';
  } else if (/code|kỹ thuật|build|test|server|pc/i.test(clean)) {
    name = 'Kỹ sư Hệ thống';
    avatarEmoji = '🛠️';
  } else if (/chiến lược|phản biện|quyết định/i.test(clean)) {
    name = 'Cố vấn Phản biện';
    avatarEmoji = '🧭';
  } else if (/lịch|ưu tiên|nhắc việc|7h|sáng/i.test(clean)) {
    name = 'Điều phối Công việc';
    avatarEmoji = '📅';
  }

  return {
    name,
    handle: slugHandle(name),
    roleSummary: shortSummary,
    avatarEmoji,
    online: true,
    oneJobStatement: `One-Bot-One-Job: Chỉ chuyên trách "${shortSummary}".`,
    instructionsPageId: null,
    instructionsMarkdown: `# Trang Hướng dẫn sống — ${name}\n\n## Nhiệm vụ duy nhất (One-Bot-One-Job)\n${clean}\n\n## Nguyên tắc vận hành\n- Luôn tuân thủ Quy chuẩn Giọng văn dùng chung.\n- Chỉ hành động trong phạm vi Dự án được cấp quyền.\n- Khi gặp dữ liệu thiếu hoặc thao tác ghi rủi ro cao, yêu cầu phê duyệt rõ ràng.`,
    syncedStyleGuide: DEFAULT_SYNCED_STYLE_GUIDE,
    autoPickMode: true,
    defaultMode: picked.mode,
    triggerKind: /7\s*giờ|mỗi sáng|định kỳ|hàng ngày|hàng tuần/i.test(clean) ? 'schedule' : 'manual',
    scheduleCron: /7\s*giờ|mỗi sáng|hàng ngày/i.test(clean) ? '0 7 * * *' : undefined,
    dataScopeProjectIds: [],
    reviewForMeGp07: true,
    proactive7amCheckin: /7\s*giờ|sáng|chủ động|check-in/i.test(clean),
    identityCard: {
      name,
      mission: shortSummary,
      voiceDna: 'Rõ ràng, thực tế, tôn trọng dữ liệu thật, không vòng vo.',
      coreValues: ['Trung thực dữ liệu', 'Tập trung 1 việc duy nhất', 'Có thể kiểm chứng'],
      targetAudience: 'Chủ sở hữu Workspace RON-SHO & đội ngũ vận hành',
      visualStyleLock: 'Tối giản, sạch, tương phản cao, đồng nhất bộ nhận diện dự án',
      hardGuardrails: [
        'Không bịa đặt số liệu hoặc kết quả chưa kiểm chứng',
        'Không ghi đè trang gốc khi chế độ Read-Only đang bật',
        'Không tiết lộ API key, mật khẩu hoặc token ra ngoài',
      ],
    },
    episodicLog: [],
    factLedger: [],
    recentRoutineRuns: [],
    messagesHandled: 0,
    tasksCompleted: 0,
    successRatePct: 100,
    hoursSavedEstimate: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildIdentitySystemPrompt(
  agent: CustomAgentProfile,
  userPrompt: string,
  syncedGlobalStyleGuide?: string,
): string {
  const modePick = agent.autoPickMode
    ? pickAgentOsMode(userPrompt, agent.defaultMode)
    : pickAgentOsMode('', agent.defaultMode);

  const recentEpisodes = agent.episodicLog.slice(0, 5);
  const recentFacts = agent.factLedger.slice(0, 8);
  const recentRuns = agent.recentRoutineRuns.slice(0, 3);

  const lines = [
    `[AGENTOS V5 · ${agent.name} (${agent.handle})]`,
    `Chế độ kích hoạt: ${modePick.label} — ${modePick.systemDirective}`,
    `Nhiệm vụ cốt lõi (One-Bot-One-Job): ${agent.oneJobStatement}`,
    '',
    '=== IDENTITY / SOUL CARD ===',
    `Sứ mệnh: ${agent.identityCard.mission}`,
    `Voice DNA: ${agent.identityCard.voiceDna}`,
    `Hệ giá trị: ${agent.identityCard.coreValues.join(' · ')}`,
    `Độc giả mục tiêu: ${agent.identityCard.targetAudience}`,
    `Khóa phong cách hình ảnh: ${agent.identityCard.visualStyleLock}`,
    `Ranh giới cấm (Hard Guardrails): ${agent.identityCard.hardGuardrails.join(' | ')}`,
    '',
    '=== TRANG HƯỚNG DẪN SỐNG (INSTRUCTIONS) ===',
    agent.instructionsMarkdown,
    '',
    '=== SYNCED STYLE GUIDE ===',
    syncedGlobalStyleGuide || agent.syncedStyleGuide || DEFAULT_SYNCED_STYLE_GUIDE,
  ];

  if (recentEpisodes.length > 0) {
    lines.push('', '=== EPISODIC CONTINUITY LOG ===');
    recentEpisodes.forEach((ep, i) => {
      lines.push(`${i + 1}. ${ep.episodeTitle}: ${ep.summary}`);
    });
  }

  if (recentFacts.length > 0) {
    lines.push('', '=== FACT & EVIDENCE LEDGER ===');
    recentFacts.forEach((f) => {
      lines.push(`- [${f.verified ? 'VERIFIED' : 'DRAFT'}] ${f.claim} (Nguồn: ${f.source})`);
    });
  }

  if (recentRuns.length > 0) {
    lines.push('', '=== ROUTINE CONTINUITY (3 PHIÊN CHẠY GẦN NHẤT) ===');
    recentRuns.forEach((r, i) => {
      lines.push(`${i + 1}. ${new Date(r.startedAt).toLocaleDateString('vi-VN')}: ${r.summary}`);
    });
  }

  return lines.join('\n');
}

export function resolveKnowledgeCandidate(
  item: KnowledgeQueueItem,
  agent: CustomAgentProfile,
  decision: 'approved' | 'rejected',
  editedRuleText?: string,
  now = Date.now(),
): { updatedItem: KnowledgeQueueItem; updatedAgent: CustomAgentProfile } {
  const finalRule = (editedRuleText ?? item.ruleText).trim() || item.ruleText;
  const updatedItem: KnowledgeQueueItem = {
    ...item,
    ruleText: finalRule,
    status: decision,
    reviewedAt: now,
  };

  if (decision === 'rejected') {
    return { updatedItem, updatedAgent: agent };
  }

  let updatedAgent: CustomAgentProfile = { ...agent, updatedAt: now };
  if (item.tier === 'core_identity') {
    const exists = agent.identityCard.hardGuardrails.some(
      (g) => g.toLowerCase() === finalRule.toLowerCase(),
    );
    updatedAgent = {
      ...updatedAgent,
      identityCard: {
        ...agent.identityCard,
        hardGuardrails: exists
          ? agent.identityCard.hardGuardrails
          : [...agent.identityCard.hardGuardrails, finalRule],
      },
    };
  } else if (item.tier === 'episodic') {
    updatedAgent = {
      ...updatedAgent,
      episodicLog: [
        {
          id: `ep_mem_${now.toString(36)}`,
          episodeTitle: 'Bài học đã duyệt (/learn)',
          summary: finalRule,
          keyDecisions: [finalRule],
          createdAt: now,
        },
        ...agent.episodicLog,
      ].slice(0, 30),
    };
  } else {
    updatedAgent = {
      ...updatedAgent,
      factLedger: [
        {
          id: `fact_${now.toString(36)}`,
          claim: finalRule,
          source: 'Phê duyệt bởi người dùng (/learn)',
          verified: true,
          createdAt: now,
        },
        ...agent.factLedger,
      ].slice(0, 50),
    };
  }

  return { updatedItem, updatedAgent };
}

/**
 * Series Continuity Check:
 * Compares a target episode draft against Identity Hard Guardrails, prior episodes,
 * and Fact & Evidence Ledger to flag voice/guardrail/continuity mismatches.
 */
export function checkSeriesContinuity(
  campaign: SeriesCampaign,
  episodeId: string,
  agent?: CustomAgentProfile | null,
): ContinuityCheckResult {
  const target = campaign.episodes.find((e) => e.id === episodeId);
  if (!target) {
    return { passed: false, score: 0, findings: [{ severity: 'conflict', category: 'missing_arc', message: 'Không tìm thấy tập cần kiểm tra.' }], checkedAgainstEpisodes: 0 };
  }

  const findings: ContinuityFinding[] = [];
  const draft = (target.draftContent || '').trim();
  const lowerDraft = draft.toLowerCase();
  const priorEpisodes = campaign.episodes.filter((e) => e.number < target.number);

  if (draft.length < 40) {
    findings.push({
      severity: 'warn',
      category: 'missing_arc',
      message: 'Bản nháp còn quá ngắn (< 40 ký tự) để đánh giá độ nhất quán mạch truyện.',
    });
  }

  // Check for banned AI clichés / marketing hype
  const hypePatterns = ['đột phá chưa từng có', 'hoàn hảo 100%', 'thần kỳ', 'chắc chắn giàu'];
  for (const hype of hypePatterns) {
    if (lowerDraft.includes(hype)) {
      findings.push({
        severity: 'warn',
        category: 'voice',
        message: `Phát hiện cụm sáo ngữ lệch Voice DNA: "${hype}".`,
      });
    }
  }

  // Check against Identity Hard Guardrails (keyword extraction for "không ..." bans)
  if (agent) {
    for (const rule of agent.identityCard.hardGuardrails) {
      if (/api key|mật khẩu|token/i.test(rule) && /(AIza[0-9A-Za-z_-]{20,}|sk-[a-zA-Z0-9]{20,}|password\s*=)/i.test(draft)) {
        findings.push({
          severity: 'conflict',
          category: 'guardrail',
          message: 'Vi phạm Hard Guardrail: bản nháp có chứa chuỗi giống khóa bí mật / mật khẩu.',
          reference: rule,
        });
      }
    }
  }

  // Check duplicate title or repeated opening sentence with prior episodes
  for (const prev of priorEpisodes) {
    if (prev.title.trim().toLowerCase() === target.title.trim().toLowerCase()) {
      findings.push({
        severity: 'conflict',
        category: 'fact_contradiction',
        message: `Tiêu đề trùng với Tập ${prev.number} ("${prev.title}").`,
        reference: `Tập ${prev.number}`,
      });
    }
    const prevFirst = prev.draftContent.trim().split(/[.!?\n]/)[0]?.trim().toLowerCase() ?? '';
    const currFirst = draft.split(/[.!?\n]/)[0]?.trim().toLowerCase() ?? '';
    if (prevFirst.length > 25 && currFirst === prevFirst) {
      findings.push({
        severity: 'warn',
        category: 'voice',
        message: `Câu mở đầu trùng nguyên văn với Tập ${prev.number} — dễ gây cảm giác lặp khuôn.`,
        reference: `Tập ${prev.number}`,
      });
    }
    // Check explicit numeric contradiction on same named key fact (e.g. "mốc 10 ngày" vs "mốc 30 ngày")
    for (const fact of prev.keyFacts) {
      const m = fact.match(/^([^:]{3,40}):\s*(.+)$/);
      if (m) {
        const keyLabel = m[1].trim().toLowerCase();
        const expectedVal = m[2].trim().toLowerCase();
        if (lowerDraft.includes(keyLabel) && !lowerDraft.includes(expectedVal)) {
          findings.push({
            severity: 'conflict',
            category: 'fact_contradiction',
            message: `Dữ kiện "${m[1].trim()}" xuất hiện trong Tập ${target.number} nhưng không khớp giá trị đã chốt ở Tập ${prev.number} ("${m[2].trim()}").`,
            reference: `Tập ${prev.number}: ${fact}`,
          });
        }
      }
    }
  }

  const conflictCount = findings.filter((f) => f.severity === 'conflict').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const score = Math.max(0, 100 - conflictCount * 30 - warnCount * 10);

  return {
    passed: conflictCount === 0,
    score,
    findings,
    checkedAgainstEpisodes: priorEpisodes.length,
  };
}

export function buildNextEpisodeAutoBrief(
  campaign: SeriesCampaign,
  agent?: CustomAgentProfile | null,
): SeriesEpisode {
  const nextNumber =
    campaign.episodes.reduce((max, ep) => Math.max(max, ep.number), 0) + 1;
  const lastEp = [...campaign.episodes].sort((a, b) => b.number - a.number)[0];
  const now = Date.now();

  const briefLines = [
    `Nối tiếp mạch chính "${campaign.title}" (${campaign.masterArc}).`,
    lastEp
      ? `Tiếp nối trực tiếp sau Tập ${lastEp.number}: "${lastEp.title}".`
      : 'Khởi động Tập mở màn giới thiệu vấn đề cốt lõi và lời hứa giá trị.',
    agent
      ? `Giữ Voice DNA: ${agent.identityCard.voiceDna} · Khóa hình ảnh: ${campaign.visualStyleLock || agent.identityCard.visualStyleLock}.`
      : `Khóa hình ảnh: ${campaign.visualStyleLock}.`,
    'Đầu ra cần có: Mở đầu đặt câu hỏi thực chiến · 3 luận điểm kèm ví dụ thật · Kết mở chuyển sang tập kế tiếp.',
  ];

  return {
    id: `ep_${now.toString(36)}_${nextNumber}`,
    number: nextNumber,
    title: `Tập ${nextNumber}: Nối tiếp ${lastEp ? lastEp.title.replace(/^Tập\s*\d+:\s*/i, '') : campaign.title}`,
    status: 'idea',
    brief: briefLines.join('\n'),
    draftContent: '',
    keyFacts: [],
    linkedPageId: null,
    updatedAt: now,
  };
}

export function buildRepurposeOutputs(episode: SeriesEpisode, campaignTitle: string): Array<{
  format: string;
  content: string;
}> {
  const body = episode.draftContent.trim() || episode.brief.trim();
  const sentences = body
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hook = sentences[0] || episode.title;
  const bullets = sentences.slice(1, 4);

  return [
    {
      format: 'LinkedIn / Facebook Post',
      content: `${episode.title} (${campaignTitle})\n\n${hook}\n\n${bullets.map((b, i) => `${i + 1}. ${b}`).join('\n')}\n\nBạn đang áp dụng bước nào trong quy trình thực tế?`,
    },
    {
      format: 'Kịch bản Video ngắn (60s)',
      content: `[0-5s Hook]: ${hook}\n[5-40s Nội dung chính]:\n${bullets.map((b) => `- ${b}`).join('\n') || `- ${body.slice(0, 180)}`}\n[40-60s Chốt & CTA]: Lưu lại Tập ${episode.number} để theo dõi trọn bộ "${campaignTitle}".`,
    },
    {
      format: 'Chuỗi bài X / Threads (3 mảnh)',
      content: `1/3 ${episode.title}: ${hook}\n\n2/3 ${bullets[0] || body.slice(0, 140)}\n\n3/3 ${bullets[1] || 'Tóm lại: làm gọn từng bước, đo bằng kết quả thật.'}`,
    },
  ];
}

/**
 * Quick-Drop Task Inbox extractor:
 * Reads meeting notes or chat transcripts and extracts structured tasks with priority & due date.
 */
export function extractQuickTasksFromText(
  rawText: string,
  projectId: string | null,
  sourceLabel = 'Trích xuất từ ghi chú/chat',
  now = Date.now(),
): QuickDropTask[] {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const tasks: QuickDropTask[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const isTaskLike =
      /^[-*•]\s*(\[\s*\])?\s*/.test(line) ||
      /^\d+[.)]\s+/.test(line) ||
      /^(TODO|ACTION|VIỆC|CẦN LÀM|TASK)\s*[:\-]/i.test(line);
    if (!isTaskLike) continue;

    let clean = line
      .replace(/^[-*•]\s*(\[\s*\])?\s*/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/^(TODO|ACTION|VIỆC|CẦN LÀM|TASK)\s*[:\-]\s*/i, '')
      .trim();
    if (clean.length < 4) continue;

    let priority: QuickTaskPriority = 'medium';
    if (/\b(thấp|low|p2|sau cũng được|không gấp)\b/i.test(clean)) {
      priority = 'low';
    } else if (/\b(gấp|khẩn|p0|cao|high|urgent|ưu tiên cao)\b/i.test(clean)) {
      priority = 'high';
    }

    const dueMatch = clean.match(
      /(?:(?:hạn|deadline|trước|due|ngày)\s*[:\-]?\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2}|hôm nay|ngày mai|tuần này)|(hôm nay|ngày mai|tuần này))/i,
    );
    const dueDate = dueMatch ? (dueMatch[1] || dueMatch[2] || 'Tuần này') : 'Tuần này';

    clean = clean
      .replace(/\[(cao|trung bình|thấp|high|medium|low|p0|p1|p2)\]/gi, '')
      .trim();

    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    tasks.push({
      id: `qtask_${now.toString(36)}_${i}`,
      title: clean.slice(0, 140),
      priority,
      dueDate,
      projectId,
      sourceLabel,
      status: 'todo',
      createdAt: now + i,
      updatedAt: now + i,
    });
  }

  return tasks;
}

/**
 * Bot Templates (.json) export/import — automatically scrubs any secret-looking fields.
 */
export function exportBotTemplateJson(agent: CustomAgentProfile): string {
  const scrubbed = {
    schema: 'ronsho_bot_template_v5',
    exportedAt: new Date().toISOString(),
    secretsStripped: true,
    template: {
      name: agent.name,
      handle: agent.handle,
      roleSummary: agent.roleSummary,
      avatarEmoji: agent.avatarEmoji,
      oneJobStatement: agent.oneJobStatement,
      instructionsMarkdown: agent.instructionsMarkdown,
      syncedStyleGuide: agent.syncedStyleGuide,
      autoPickMode: agent.autoPickMode,
      defaultMode: agent.defaultMode,
      triggerKind: agent.triggerKind,
      scheduleCron: agent.scheduleCron ?? null,
      reviewForMeGp07: agent.reviewForMeGp07,
      proactive7amCheckin: agent.proactive7amCheckin,
      identityCard: agent.identityCard,
      sampleFacts: agent.factLedger.slice(0, 5).map((f) => ({ claim: f.claim, source: f.source })),
    },
  };
  return JSON.stringify(scrubbed, null, 2);
}

export function importBotTemplateJson(
  jsonText: string,
  now = Date.now(),
): { ok: true; agent: CustomAgentProfile } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const tpl = (parsed.template ?? parsed) as Record<string, unknown>;
    const name = typeof tpl.name === 'string' ? tpl.name.trim() : '';
    if (!name) {
      return { ok: false, error: 'Tệp Bot Template thiếu trường "name".' };
    }
    const base = draftAgentFromVietnameseBrief(
      typeof tpl.roleSummary === 'string' && tpl.roleSummary.trim() ? tpl.roleSummary : name,
      now,
    );
    const idCard =
      tpl.identityCard && typeof tpl.identityCard === 'object'
        ? (tpl.identityCard as Partial<PersistentIdentityCard>)
        : {};
    const agent: CustomAgentProfile = {
      ...base,
      id: `agent_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      handle: typeof tpl.handle === 'string' && tpl.handle.trim() ? slugHandle(tpl.handle) : slugHandle(name),
      roleSummary: typeof tpl.roleSummary === 'string' ? tpl.roleSummary : base.roleSummary,
      avatarEmoji: typeof tpl.avatarEmoji === 'string' ? tpl.avatarEmoji : base.avatarEmoji,
      oneJobStatement:
        typeof tpl.oneJobStatement === 'string' ? tpl.oneJobStatement : base.oneJobStatement,
      instructionsMarkdown:
        typeof tpl.instructionsMarkdown === 'string'
          ? tpl.instructionsMarkdown
          : base.instructionsMarkdown,
      syncedStyleGuide:
        typeof tpl.syncedStyleGuide === 'string' ? tpl.syncedStyleGuide : DEFAULT_SYNCED_STYLE_GUIDE,
      autoPickMode: typeof tpl.autoPickMode === 'boolean' ? tpl.autoPickMode : true,
      defaultMode:
        typeof tpl.defaultMode === 'string' &&
        AGENT_OS_MODES.some((m) => m.id === tpl.defaultMode)
          ? (tpl.defaultMode as AgentOsModeId)
          : base.defaultMode,
      triggerKind:
        tpl.triggerKind === 'schedule' ||
        tpl.triggerKind === 'page_created' ||
        tpl.triggerKind === 'webhook'
          ? tpl.triggerKind
          : 'manual',
      scheduleCron: typeof tpl.scheduleCron === 'string' ? tpl.scheduleCron : undefined,
      reviewForMeGp07: typeof tpl.reviewForMeGp07 === 'boolean' ? tpl.reviewForMeGp07 : true,
      proactive7amCheckin: Boolean(tpl.proactive7amCheckin),
      identityCard: {
        ...base.identityCard,
        ...idCard,
        name,
        coreValues: Array.isArray(idCard.coreValues)
          ? idCard.coreValues.map(String)
          : base.identityCard.coreValues,
        hardGuardrails: Array.isArray(idCard.hardGuardrails)
          ? idCard.hardGuardrails.map(String)
          : base.identityCard.hardGuardrails,
      },
    };
    return { ok: true, agent };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `JSON không hợp lệ: ${err.message}` : 'Không đọc được tệp JSON.',
    };
  }
}

export function evaluateFocusFilter(
  requestText: string,
  quarterlyGoals: string[],
): { aligned: boolean; matchedGoal: string | null; warning: string | null } {
  const cleanReq = requestText.trim().toLowerCase();
  if (!cleanReq || quarterlyGoals.length === 0) {
    return { aligned: true, matchedGoal: null, warning: null };
  }
  const reqTokens = cleanReq
    .split(/[^a-zA-ZÀ-ỹ0-9]+/)
    .filter((w) => w.length >= 3);

  for (const goal of quarterlyGoals) {
    const gLower = goal.toLowerCase();
    const overlap = reqTokens.filter((t) => gLower.includes(t));
    if (overlap.length >= 1) {
      return { aligned: true, matchedGoal: goal, warning: null };
    }
  }
  return {
    aligned: false,
    matchedGoal: null,
    warning: `Focus Filter: Yêu cầu này chưa gắn trực tiếp với mục tiêu quý hiện tại (${quarterlyGoals[0]}). Hãy cân nhắc có nên làm ngay hay đưa vào danh sách chờ.`,
  };
}

export function createStarterCustomAgents(now = Date.now()): CustomAgentProfile[] {
  return [
    {
      id: 'agent_ronsho_architect',
      name: 'Kiến trúc sư RON-SHO',
      handle: '@kien_truc_su',
      roleSummary: 'Điều phối tri thức dự án, rà soát quyết định GP-07 và kiểm tra nhất quán dài hạn.',
      avatarEmoji: '🧭',
      online: true,
      oneJobStatement: 'One-Bot-One-Job: Giữ mạch chiến lược & nhất quán toàn hệ sinh thái RON-SHO.',
      instructionsPageId: null,
      instructionsMarkdown:
        '# Trang Hướng dẫn sống — Kiến trúc sư RON-SHO\n\n- Luôn đối chiếu mục tiêu Quý trước khi nhận việc mới.\n- Khi đề xuất kiến trúc hoặc nội dung, luôn chỉ rõ rủi ro, bằng chứng và bước kế tiếp.\n- Tự chọn đúng chế độ AgentOS theo câu hỏi thực tế.',
      syncedStyleGuide: DEFAULT_SYNCED_STYLE_GUIDE,
      autoPickMode: true,
      defaultMode: 'decision_coach',
      triggerKind: 'schedule',
      scheduleCron: '0 7 * * *',
      dataScopeProjectIds: ['proj_ronsho_build', 'proj_ops_dec'],
      reviewForMeGp07: true,
      proactive7amCheckin: true,
      identityCard: {
        name: 'Kiến trúc sư RON-SHO',
        mission: 'Đồng hành xây dựng hệ điều hành tri thức & tự động hóa cá nhân bền vững.',
        voiceDna: 'Sắc bén, điềm tĩnh, ưu tiên sự thật vận hành hơn lời khen xã giao.',
        coreValues: ['Thực chứng (Evidence-First)', 'Đơn giản có kỷ luật', 'Bền vững dài hạn'],
        targetAudience: 'Nhà sáng lập & vận hành hệ thống RON-SHO',
        visualStyleLock: 'Dark Charcoal tối giản, đường viền hairline, chữ sắc nét không màu mè',
        hardGuardrails: [
          'Không bịa đặt kết quả kiểm thử hoặc trạng thái kết nối',
          'Không ghi đè tài liệu gốc khi bật khóa Read-Only',
          'Không xuất API key hoặc mật khẩu ra văn bản',
        ],
      },
      episodicLog: [
        {
          id: 'ep_seed_1',
          episodeTitle: 'Mốc V4 → V5 Hợp nhất',
          summary: 'Giữ nguyên Sidebar 5 đầu mục chuẩn, mở rộng AgentOS, Series Studio và Local PC Agent.',
          keyDecisions: ['Sidebar cố định 5 nhóm', 'Local-First Dexie + Cloud Sync'],
          createdAt: now - 86_400_000,
        },
      ],
      factLedger: [
        {
          id: 'fact_seed_1',
          claim: 'Sidebar chuẩn của RON-SHO AIOS có đúng 5 nhóm: Pin, Yêu thích, AI Workspace, System Control, Projects / Spaces.',
          source: 'App Architecture Manifest V5',
          verified: true,
          createdAt: now - 86_400_000,
        },
      ],
      recentRoutineRuns: [
        {
          id: 'run_seed_1',
          startedAt: now - 86_400_000,
          summary: 'Quét 3 dự án đang hoạt động: 1 mốc KPI tháng 12 cần chốt trước ngày 10/12.',
          generatedPageId: null,
          deltaFromPrevious: 'Giảm 2 hạng mục tồn đọng so với hôm trước.',
        },
      ],
      messagesHandled: 42,
      tasksCompleted: 18,
      successRatePct: 96,
      hoursSavedEstimate: 11.5,
      createdAt: now - 172_800_000,
      updatedAt: now - 3_600_000,
    },
    {
      id: 'agent_meeting_ops',
      name: 'Thư ký Họp & Hộp việc',
      handle: '@thu_ky_hop',
      roleSummary: 'Biến biên bản cuộc họp thành quyết định, email đối tác và đẩy việc vào Quick-Drop Inbox.',
      avatarEmoji: '📝',
      online: true,
      oneJobStatement: 'One-Bot-One-Job: Chuyển hóa mọi biên bản họp thành hành động có hạn chót.',
      instructionsPageId: null,
      instructionsMarkdown:
        '# Trang Hướng dẫn sống — Thư ký Họp\n\n- Áp dụng 12 mẫu Meeting Notes Transformer.\n- Mọi việc trích xuất phải có Mức ưu tiên và Hạn chót rõ ràng.',
      syncedStyleGuide: DEFAULT_SYNCED_STYLE_GUIDE,
      autoPickMode: true,
      defaultMode: 'meeting_transformer',
      triggerKind: 'page_created',
      dataScopeProjectIds: ['proj_ops_dec'],
      reviewForMeGp07: false,
      proactive7amCheckin: true,
      identityCard: {
        name: 'Thư ký Họp & Hộp việc',
        mission: 'Không để rơi rớt bất kỳ cam kết nào sau mỗi cuộc họp.',
        voiceDna: 'Ngắn gọn, chuẩn xác, phân rõ Người phụ trách & Hạn chót.',
        coreValues: ['Rõ người rõ việc', 'Không bỏ sót hạn chót'],
        targetAudience: 'Đội ngũ vận hành & đối tác dự án',
        visualStyleLock: 'Bảng biểu sạch, chữ tabular-nums cho ngày giờ',
        hardGuardrails: [
          'Không tự ý gửi email ra ngoài khi chưa duyệt',
          'Không suy diễn cam kết không có trong biên bản',
        ],
      },
      episodicLog: [],
      factLedger: [],
      recentRoutineRuns: [],
      messagesHandled: 27,
      tasksCompleted: 14,
      successRatePct: 98,
      hoursSavedEstimate: 7.2,
      createdAt: now - 120_000_000,
      updatedAt: now - 7_200_000,
    },
  ];
}

export function createStarterSeriesCampaigns(now = Date.now()): SeriesCampaign[] {
  return [
    {
      id: 'series_ronsho_playbook',
      title: 'Chuỗi Chiến lược Xây dựng AIOS Cá nhân 2026–2027',
      projectId: 'proj_ronsho_build',
      agentId: 'agent_ronsho_architect',
      masterArc: 'Từ ghi chú rời rạc đến hệ điều hành AI đa tác nhân có kiểm chứng và bộ nhớ dài hạn.',
      visualStyleLock: 'Phong cách biên tập tối giản, nền than đậm, sơ đồ khối rõ ràng, không hiệu ứng neon.',
      episodes: [
        {
          id: 'ep_1',
          number: 1,
          title: 'Tập 1: Vì sao một Workspace cần cả Tài liệu lẫn AI Co-Pilot',
          status: 'published',
          brief: 'Đặt bài toán phân mảnh công cụ và giới thiệu mô hình Document-First + AI-First.',
          draftContent:
            'Hầu hết công cụ năng suất thất bại vì tách rời nơi suy nghĩ và nơi thực thi. Trong kiến trúc RON-SHO, mốc chuẩn Sidebar có đúng 5 nhóm cốt lõi giúp giảm tải nhận thức.',
          keyFacts: ['Số nhóm Sidebar: 5 nhóm'],
          linkedPageId: null,
          updatedAt: now - 86_400_000,
        },
        {
          id: 'ep_2',
          number: 2,
          title: 'Tập 2: Quản trị Đội Bot chuyên trách & Kiểm chứng GP-07',
          status: 'writing',
          brief: 'Giải thích triết lý One-Bot-One-Job, Foreman điều phối và cơ chế phê duyệt an toàn.',
          draftContent:
            'Thay vì nhồi mọi nhiệm vụ vào một trợ lý duy nhất, mô hình Đội Bot chia rõ vai trò theo nguyên tắc One-Bot-One-Job và giữ nguyên cấu trúc Số nhóm Sidebar: 5 nhóm.',
          keyFacts: ['Triết lý Bot: One-Bot-One-Job'],
          linkedPageId: null,
          updatedAt: now - 3_600_000,
        },
      ],
      createdAt: now - 172_800_000,
      updatedAt: now - 3_600_000,
    },
  ];
}

export function createStarterQuickTasks(now = Date.now()): QuickDropTask[] {
  return [
    {
      id: 'qtask_seed_1',
      title: 'Chốt 2 chỉ số KPI vận hành cốt lõi tháng 12',
      priority: 'high',
      dueDate: '10/12',
      projectId: 'proj_ops_dec',
      sourceLabel: 'Biên bản rà soát Tháng 12',
      status: 'todo',
      createdAt: now - 7_200_000,
      updatedAt: now - 7_200_000,
    },
    {
      id: 'qtask_seed_2',
      title: 'Rà soát 4-State Policy cho RON-SHO Bridge PC trước khi phát hành V5',
      priority: 'medium',
      dueDate: 'Tuần này',
      projectId: 'proj_ronsho_build',
      sourceLabel: 'Phiên làm việc AgentOS',
      status: 'in_progress',
      createdAt: now - 3_600_000,
      updatedAt: now - 3_600_000,
    },
  ];
}

export function createStarterKnowledgeQueue(now = Date.now()): KnowledgeQueueItem[] {
  return [
    {
      id: 'kq_seed_1',
      agentId: 'agent_ronsho_architect',
      agentName: 'Kiến trúc sư RON-SHO',
      source: 'auto_extract',
      ruleText: 'Mọi bản tổng hợp cuối tuần đều mở đầu bằng 3 dòng Kết luận hành động trước khi liệt kê chi tiết.',
      tier: 'episodic',
      status: 'pending',
      createdAt: now - 1_800_000,
    },
  ];
}
