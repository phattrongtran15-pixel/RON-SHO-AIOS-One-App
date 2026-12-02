export type TeamBotCoordinationMode = 'mention' | 'debate' | 'handoff' | 'foreman';

export interface BotMemoryEntry {
  id: string;
  content: string;
  source: 'manual' | 'learned';
  pinned?: boolean;
  createdAt: number;
}

export interface TeamBotProfile {
  id: string;
  name: string;
  handle: string; // e.g. "@van_hanh" (always lowercase, starts with @)
  specialty: string;
  description: string;
  isPrimary?: boolean;
  systemPrompt: string;
  keywords: string[];
  allowedTools: string[];
  attachedDocIds: string[];
  credentialsScope?: string;
  memories: BotMemoryEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface TeamBotHandoffMeta {
  fromHandle: string;
  toHandle: string;
  reason: string;
  contextSummary: string;
}

export interface TeamBotRoomMessage {
  id: string;
  senderType: 'user' | 'bot' | 'system';
  botId?: string;
  botHandle?: string;
  botName?: string;
  botSpecialty?: string;
  content: string;
  modeUsed?: TeamBotCoordinationMode;
  memoryUsedCount?: number;
  handoff?: TeamBotHandoffMeta;
  modelUsed?: string;
  error?: string;
  createdAt: number;
}

export interface TeamBotRoom {
  id: string;
  name: string;
  topic: string;
  projectId: string | null;
  botIds: string[];
  coordinationMode: TeamBotCoordinationMode;
  messages: TeamBotRoomMessage[];
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PlannedBotTurn {
  bot: TeamBotProfile;
  roleInTurn: 'mentioned' | 'primary' | 'debater' | 'synthesizer' | 'handoff_target' | 'foreman_dispatcher';
  handoffMeta?: TeamBotHandoffMeta;
}

export function evaluateRoomBotCapacity(botCount: number): {
  optimal: boolean;
  label: string;
  hint: string;
} {
  if (botCount <= 3) {
    return {
      optimal: true,
      label: `${botCount}/3 Bot (Tối ưu)`,
      hint: 'Đạt chuẩn One-Bot-One-Job (≤ 3 Bot mỗi phòng để giữ tập trung & giảm nhiễu).',
    };
  }
  return {
    optimal: false,
    label: `${botCount} Bot (Gợi ý tối ưu ≤ 3)`,
    hint: 'Phòng đang có trên 3 Bot — nên giữ tối đa 3 Bot chuyên trách + Foreman điều phối để phản hồi sắc nét nhất.',
  };
}

export function normalizeBotHandle(raw: string): string {
  const stripped = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `@${stripped || 'bot'}`;
}

export function createDefaultTeamBots(now = Date.now()): TeamBotProfile[] {
  return [
    {
      id: 'bot_chien_luoc',
      name: 'Bot Chiến lược',
      handle: '@chien_luoc',
      specialty: 'Chiến lược & Điều phối (Primary Bot)',
      description: 'Điều phối phòng chat, chốt mục tiêu đòn bẩy cao và tổng hợp quyết định cuối.',
      isPrimary: true,
      systemPrompt:
        'Bạn là @chien_luoc — Primary Bot điều phối đội ngũ. Tập trung vào mục tiêu dài hạn, đòn bẩy tác động lớn, định vị và tổng hợp ý kiến các Bot chuyên môn thành phương án chốt rõ ràng.',
      keywords: ['chiến lược', 'mục tiêu', 'tầm nhìn', 'ưu tiên', 'lộ trình', 'tổng hợp', 'quyết định'],
      allowedTools: ['search_pages', 'read_page', 'inspect_app_architecture'],
      attachedDocIds: [],
      credentialsScope: 'workspace:read',
      memories: [
        {
          id: 'mem_cl_1',
          content: 'Luôn ưu tiên phương án tối giản, tốc độ thực thi cao và đo được kết quả trong 7 ngày.',
          source: 'manual',
          pinned: true,
          createdAt: now - 5000,
        },
      ],
      createdAt: now - 5000,
      updatedAt: now - 5000,
    },
    {
      id: 'bot_van_hanh',
      name: 'Bot Vận hành',
      handle: '@van_hanh',
      specialty: 'Vận hành & Quy trình SOP',
      description: 'Chuyển mục tiêu thành checklist, phân công, mốc thời gian và tiêu chí nghiệm thu.',
      isPrimary: false,
      systemPrompt:
        'Bạn là @van_hanh — chuyên gia vận hành thực chiến. Biến mọi ý tưởng thành quy trình từng bước (SOP), lịch trình theo ngày/tuần, KPI đo lường và điểm kiểm soát rủi ro thực thi.',
      keywords: ['vận hành', 'quy trình', 'sop', 'kế hoạch', 'kpi', 'tiến độ', 'triển khai', 'checklist', 'nhân sự'],
      allowedTools: ['search_pages', 'read_page', 'update_page'],
      attachedDocIds: [],
      credentialsScope: 'workspace:write',
      memories: [
        {
          id: 'mem_vh_1',
          content: 'Mọi kế hoạch vận hành phải gắn người chịu trách nhiệm, deadline cụ thể và tiêu chí hoàn thành.',
          source: 'manual',
          pinned: true,
          createdAt: now - 4000,
        },
      ],
      createdAt: now - 4000,
      updatedAt: now - 4000,
    },
    {
      id: 'bot_tai_chinh',
      name: 'Bot Tài chính',
      handle: '@tai_chinh',
      specialty: 'Tài chính & Unit Economics',
      description: 'Soi dòng tiền, chi phí cơ hội, biên lợi nhuận, ngân sách và điểm hòa vốn.',
      isPrimary: false,
      systemPrompt:
        'Bạn là @tai_chinh — chuyên gia tài chính và kinh tế đơn vị. Luôn kiểm tra chi phí thực tế, ROI, dòng tiền, ngân sách trần và chi phí cơ hội của từng phương án.',
      keywords: ['tài chính', 'ngân sách', 'chi phí', 'doanh thu', 'lợi nhuận', 'giá', 'roi', 'dòng tiền', 'tiền', 'vốn'],
      allowedTools: ['search_pages', 'read_page'],
      attachedDocIds: [],
      credentialsScope: 'workspace:read',
      memories: [
        {
          id: 'mem_tc_1',
          content: 'Luôn tách rõ chi phí cố định và chi phí biến đổi, cảnh báo sớm nếu biên an toàn dưới 20%.',
          source: 'manual',
          pinned: true,
          createdAt: now - 3000,
        },
      ],
      createdAt: now - 3000,
      updatedAt: now - 3000,
    },
    {
      id: 'bot_phan_bien_gp07',
      name: 'Bot Phản biện GP-07',
      handle: '@phan_bien_gp07',
      specialty: 'Phản biện Logic & Kiểm định Rủi ro',
      description: 'Tìm giả định ẩn, lỗ hổng logic, thiên kiến lạc quan và kịch bản vỡ trận P0.',
      isPrimary: false,
      systemPrompt:
        'Bạn là @phan_bien_gp07 — chuyên gia phản biện độc lập. Không chiều lòng hay nói chung chung. Chỉ thẳng giả định ẩn, lỗ hổng logic, điểm đứt gãy P0 và yêu cầu bằng chứng xác thực.',
      keywords: ['phản biện', 'rủi ro', 'lỗ hổng', 'sai', 'kiểm chứng', 'gp07', 'gp-07', 'giả định', 'nguy cơ', 'audit'],
      allowedTools: ['search_pages', 'read_page', 'inspect_app_architecture'],
      attachedDocIds: [],
      credentialsScope: 'workspace:read',
      memories: [
        {
          id: 'mem_gp_1',
          content: 'Executed không đồng nghĩa Verified; chưa có bằng chứng thực chạy thì đánh dấu UNKNOWN.',
          source: 'manual',
          pinned: true,
          createdAt: now - 2000,
        },
      ],
      createdAt: now - 2000,
      updatedAt: now - 2000,
    },
    {
      id: 'bot_lap_trinh',
      name: 'Bot Lập trình',
      handle: '@lap_trinh',
      specialty: 'Kỹ sư Hệ thống & Kiến trúc Code',
      description: 'Thiết kế kiến trúc kỹ thuật, gỡ lỗi, tối ưu bảo mật và tự động hóa trên máy cục bộ.',
      isPrimary: false,
      systemPrompt:
        'Bạn là @lap_trinh — kỹ sư phần mềm cấp cao. Đưa ra phương án kiến trúc rõ ràng, an toàn bảo mật, ít nợ kỹ thuật, ưu tiên tái sử dụng nền tảng hiện có và kiểm thử tự động.',
      keywords: ['code', 'lập trình', 'api', 'bug', 'lỗi', 'server', 'backend', 'frontend', 'database', 'script', 'build', 'deploy', 'bridge'],
      allowedTools: ['search_pages', 'read_page', 'inspect_app_architecture'],
      attachedDocIds: [],
      credentialsScope: 'bridge:read_only',
      memories: [
        {
          id: 'mem_lt_1',
          content: 'Tuân thủ nguyên tắc Reuse → Gap Analysis → Upgrade → Verify; không để lỗ hổng IDOR hoặc secret rò rỉ.',
          source: 'manual',
          pinned: true,
          createdAt: now - 1000,
        },
      ],
      createdAt: now - 1000,
      updatedAt: now - 1000,
    },
  ];
}

export function createStarterTeamBotRoom(now = Date.now()): TeamBotRoom {
  return {
    id: 'room_q4_council',
    name: 'Hội đồng Chiến lược & Vận hành Q4',
    topic: 'Đánh giá kế hoạch tháng 12, cân đối ngân sách và kiểm định rủi ro trước khi triển khai.',
    projectId: 'proj_ops_dec',
    botIds: ['bot_chien_luoc', 'bot_van_hanh', 'bot_tai_chinh', 'bot_phan_bien_gp07'],
    coordinationMode: 'debate',
    pinned: false,
    messages: [
      {
        id: 'room_msg_seed_1',
        senderType: 'system',
        content:
          'Phòng Chat Đội ngũ Bot đã sẵn sàng với 4 thành viên (@chien_luoc, @van_hanh, @tai_chinh, @phan_bien_gp07). Gõ @ để gọi đích danh hoặc bật Hội đồng Phản biện / Tự động bàn giao.',
        createdAt: now - 1000,
      },
    ],
    createdAt: now - 1000,
    updatedAt: now - 1000,
  };
}

export function parseBotMentions(text: string, availableBots: TeamBotProfile[]): TeamBotProfile[] {
  if (!text) return [];
  const rawTokens = text.match(/@[\p{L}\p{N}_-]+/gu) ?? [];
  if (rawTokens.length === 0) return [];

  const byNormalized = new Map<string, TeamBotProfile>();
  for (const bot of availableBots) {
    byNormalized.set(normalizeBotHandle(bot.handle), bot);
  }

  const matched: TeamBotProfile[] = [];
  const seen = new Set<string>();
  for (const token of rawTokens) {
    const norm = normalizeBotHandle(token);
    const hit = byNormalized.get(norm);
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      matched.push(hit);
    }
  }
  return matched;
}

export function selectBestSpecialistForHandoff(
  text: string,
  roomBots: TeamBotProfile[],
  primaryBot: TeamBotProfile,
): { target: TeamBotProfile | null; score: number; matchedKeywords: string[] } {
  const lower = text.toLowerCase();
  const candidates = roomBots.filter((b) => b.id !== primaryBot.id);
  let best: TeamBotProfile | null = null;
  let bestScore = 0;
  let bestKeywords: string[] = [];

  for (const bot of candidates) {
    const hits = bot.keywords.filter((kw) => lower.includes(kw.toLowerCase()));
    if (hits.length > bestScore) {
      bestScore = hits.length;
      best = bot;
      bestKeywords = hits;
    }
  }
  return { target: best, score: bestScore, matchedKeywords: bestKeywords };
}

export function routeRoomTurn(params: {
  text: string;
  mode: TeamBotCoordinationMode;
  room: TeamBotRoom;
  allBots: TeamBotProfile[];
}): PlannedBotTurn[] {
  const roomBots = params.room.botIds
    .map((id) => params.allBots.find((b) => b.id === id))
    .filter((b): b is TeamBotProfile => Boolean(b));

  if (roomBots.length === 0) return [];

  const primaryBot = roomBots.find((b) => b.isPrimary) ?? roomBots[0];
  const mentioned = parseBotMentions(params.text, roomBots);

  // Explicit @mentions always work in mention mode and take priority if user directly pings someone
  if (params.mode === 'mention') {
    if (mentioned.length > 0) {
      return mentioned.map((bot) => ({ bot, roleInTurn: 'mentioned' }));
    }
    return [{ bot: primaryBot, roleInTurn: 'primary' }];
  }

  // Multi-Bot Debate: invited specialists speak & cross-critique first, then Primary Bot synthesizes
  if (params.mode === 'debate') {
    const debaters = roomBots.filter((b) => b.id !== primaryBot.id);
    if (debaters.length === 0) {
      return [{ bot: primaryBot, roleInTurn: 'primary' }];
    }
    const turns: PlannedBotTurn[] = debaters.map((bot) => ({
      bot,
      roleInTurn: 'debater',
    }));
    turns.push({
      bot: primaryBot,
      roleInTurn: 'synthesizer',
    });
    return turns;
  }

  // Foreman Dispatcher Mode (Grok Bot V5): Pure coordinator reads request & @mentions right specialist (no direct tool execution)
  if (params.mode === 'foreman') {
    const explicitTarget = mentioned.find((b) => b.id !== primaryBot.id) ?? null;
    const inferred = selectBestSpecialistForHandoff(params.text, roomBots, primaryBot);
    const chosen = explicitTarget ?? inferred.target ?? roomBots.find((b) => b.id !== primaryBot.id) ?? null;
    if (!chosen) {
      return [{ bot: primaryBot, roleInTurn: 'foreman_dispatcher' }];
    }
    const foremanMeta: TeamBotHandoffMeta = {
      fromHandle: primaryBot.handle,
      toHandle: chosen.handle,
      reason: explicitTarget
        ? `Foreman phân việc trực tiếp cho ${chosen.handle}`
        : `Foreman phân việc theo chuyên môn "${chosen.specialty}" (${inferred.matchedKeywords.join(', ') || 'phù hợp nhất'})`,
      contextSummary: `Foreman điều phối thuần (không cầm tool) · Yêu cầu: "${params.text.trim().slice(0, 160)}"`,
    };
    return [
      { bot: primaryBot, roleInTurn: 'foreman_dispatcher', handoffMeta: foremanMeta },
      { bot: chosen, roleInTurn: 'handoff_target', handoffMeta: foremanMeta },
    ];
  }

  // Auto Handoff: Primary Bot evaluates and hands off to the best-matching specialist (or mentioned specialist)
  const explicitTarget = mentioned.find((b) => b.id !== primaryBot.id) ?? null;
  const inferred = selectBestSpecialistForHandoff(params.text, roomBots, primaryBot);
  const handoffTarget = explicitTarget ?? inferred.target;

  if (!handoffTarget) {
    return [{ bot: primaryBot, roleInTurn: 'primary' }];
  }

  const reason = explicitTarget
    ? `Người dùng chỉ định trực tiếp ${explicitTarget.handle}`
    : `Khớp chuyên môn "${handoffTarget.specialty}" qua từ khóa: ${inferred.matchedKeywords.join(', ')}`;

  const contextSummary = `Yêu cầu gốc: "${params.text.trim().slice(0, 180)}" · Phòng: ${params.room.name}`;
  const handoffMeta: TeamBotHandoffMeta = {
    fromHandle: primaryBot.handle,
    toHandle: handoffTarget.handle,
    reason,
    contextSummary,
  };

  return [
    { bot: primaryBot, roleInTurn: 'primary', handoffMeta },
    { bot: handoffTarget, roleInTurn: 'handoff_target', handoffMeta },
  ];
}

export function upsertBotMemory(
  existing: BotMemoryEntry[],
  newContent: string,
  source: 'manual' | 'learned' = 'manual',
  now = Date.now(),
  maxEntries = 20,
): BotMemoryEntry[] {
  const cleaned = newContent.trim();
  if (!cleaned) return existing;
  const norm = cleaned.toLowerCase();
  const duplicate = existing.find((m) => m.content.trim().toLowerCase() === norm);
  if (duplicate) return existing;

  const entry: BotMemoryEntry = {
    id: `mem_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    content: cleaned.slice(0, 320),
    source,
    pinned: source === 'manual',
    createdAt: now,
  };
  const next = [entry, ...existing];
  if (next.length <= maxEntries) return next;
  // Keep pinned memories first when trimming
  const pinned = next.filter((m) => m.pinned);
  const unpinned = next.filter((m) => !m.pinned);
  return [...pinned, ...unpinned].slice(0, maxEntries);
}

export function buildBotTurnSystemPrompt(params: {
  bot: TeamBotProfile;
  room: TeamBotRoom;
  roleInTurn: PlannedBotTurn['roleInTurn'];
  priorTurnSummaries: Array<{ handle: string; content: string }>;
  handoffMeta?: TeamBotHandoffMeta;
  sharedDocExcerpts?: Array<{ title: string; excerpt: string }>;
}): string {
  const { bot, room, roleInTurn, priorTurnSummaries, handoffMeta, sharedDocExcerpts = [] } = params;
  const memoryBlock =
    bot.memories.length > 0
      ? bot.memories.map((m, i) => `${i + 1}. ${m.content}`).join('\n')
      : '(Chưa có ký ức riêng)';

  const roleDirective =
    roleInTurn === 'foreman_dispatcher' && handoffMeta
      ? `Vai trò trong phiên: Dispatcher Bot (Foreman thuần điều phối — KHÔNG tự chạy công cụ). Tóm tắt yêu cầu trong 2 câu, chia rõ tiêu chí nghiệm thu và @mention giao việc cho ${handoffMeta.toHandle}.`
      : roleInTurn === 'debater'
        ? 'Vai trò trong phiên: Thành viên Hội đồng Phản biện. Đưa góc nhìn sắc bén theo đúng chuyên môn hẹp của bạn và phản biện trực tiếp nếu thấy điểm yếu từ các Bot phát biểu trước (trình bày gọn 4–6 gạch đầu dòng).'
        : roleInTurn === 'synthesizer'
          ? 'Vai trò trong phiên: Primary Bot Tổng hợp. Đối chiếu toàn bộ ý kiến phản biện chéo ở trên, phân giải mâu thuẫn và chốt 1 phương án hành động cuối cùng kèm các bước ưu tiên.'
          : roleInTurn === 'handoff_target' && handoffMeta
            ? `Vai trò trong phiên: Nhận bàn giao tự động từ ${handoffMeta.fromHandle}. Lý do bàn giao: ${handoffMeta.reason}. Tập trung giải quyết triệt để phần chuyên môn của bạn.`
            : roleInTurn === 'primary' && handoffMeta
              ? `Vai trò trong phiên: Primary Bot điều phối. Tóm tắt nhanh ngữ cảnh trong 2–3 câu và bàn giao rõ ràng sang ${handoffMeta.toHandle} (${handoffMeta.reason}).`
              : 'Vai trò trong phiên: Trả lời trực tiếp yêu cầu trong phòng chat theo đúng chuyên môn của bạn.';

  const priorBlock =
    priorTurnSummaries.length > 0
      ? `\n\n=== Ý KIẾN CÁC BOT TRƯỚC ĐÓ TRONG CÙNG LƯỢT ===\n${priorTurnSummaries
          .map((t) => `[${t.handle}]: ${t.content.slice(0, 900)}`)
          .join('\n\n')}`
      : '';

  const docsBlock =
    sharedDocExcerpts.length > 0
      ? `\n\n=== TÀI LIỆU ĐÍNH KÈM ===\n${sharedDocExcerpts
          .map((d) => `- ${d.title}: ${d.excerpt.slice(0, 600)}`)
          .join('\n')}`
      : '';

  return [
    bot.systemPrompt,
    `\nThông tin Phòng Chat: "${room.name}" — Chủ đề: ${room.topic || 'Thảo luận nhóm'}`,
    `Handle của bạn: ${bot.handle} · Chuyên môn: ${bot.specialty}`,
    roleDirective,
    `\n=== BỘ NHỚ RIÊNG CỦA ${bot.handle} (PER-BOT MEMORY) ===\n${memoryBlock}`,
    priorBlock,
    docsBlock,
  ].join('\n');
}
