import type { AppArchitectureManifest } from './appManifest';

export type CritiqueLevel = 'gentle' | 'balanced' | 'gp07_strict';
export type ResponseLengthPref = 'concise' | 'standard' | 'deep';
export type PersonalityPresetId =
  | 'blunt_advisor'
  | 'tech_partner'
  | 'ops_strategist'
  | 'editor';

export interface MasterInstructionsConfig {
  enabled: boolean;
  includeOwnerProfile: boolean;
  includeSystemKnowledge: boolean;
  includePersonalityStyle: boolean;
  ownerProfile: {
    ownerName: string;
    roleAndContext: string;
    strategicGoals: string;
    corePrinciples: string;
  };
  systemKnowledgeMd: string;
  personality: {
    presetId: PersonalityPresetId;
    addressingStyle: string;
    critiqueLevel: CritiqueLevel;
    responseLength: ResponseLengthPref;
    customToneNote: string;
  };
  updatedAt: number;
}

export const MASTER_INSTRUCTIONS_STORAGE_KEY = 'ronsho_master_instructions_v1';

export const PERSONALITY_PRESETS: ReadonlyArray<{
  id: PersonalityPresetId;
  labelVi: string;
  tagline: string;
  addressingStyle: string;
  critiqueLevel: CritiqueLevel;
  responseLength: ResponseLengthPref;
  customToneNote: string;
}> = [
  {
    id: 'blunt_advisor',
    labelVi: 'Cố vấn Thẳng thắn',
    tagline: 'Đi thẳng trọng tâm, soi lỗ hổng trước, không tâng bốc sáo rỗng.',
    addressingStyle: 'anh Ron / em',
    critiqueLevel: 'gp07_strict',
    responseLength: 'concise',
    customToneNote:
      'Luôn nêu rủi ro và giả định ẩn trước khi đề xuất phương án. Ưu tiên bằng chứng thật (evidence-first) và giải pháp chạy được ngay (working-first).',
  },
  {
    id: 'tech_partner',
    labelVi: 'Cộng sự Kỹ thuật',
    tagline: 'Tư duy Senior Engineer: kiến trúc sạch, có kiểm chứng & test.',
    addressingStyle: 'anh Ron / em',
    critiqueLevel: 'balanced',
    responseLength: 'standard',
    customToneNote:
      'Trình bày như cộng sự kỹ thuật cấp cao: tách module gọn, luôn nêu rõ tác động hiệu năng, bảo mật và bước xác minh.',
  },
  {
    id: 'ops_strategist',
    labelVi: 'Chiến lược gia Vận hành',
    tagline: 'Tối ưu đòn bẩy, KPI quý, chi phí cơ hội và kế hoạch hành động.',
    addressingStyle: 'anh Ron / em',
    critiqueLevel: 'gp07_strict',
    responseLength: 'standard',
    customToneNote:
      'Mọi đề xuất đều gắn với mục tiêu quý, nguồn lực thực tế và tiêu chí đo lường rõ ràng trong 7–30 ngày.',
  },
  {
    id: 'editor',
    labelVi: 'Biên tập viên',
    tagline: 'Sắc bén về cấu trúc, giọng văn mạch lạc, giàu sức thuyết phục.',
    addressingStyle: 'anh Ron / em',
    critiqueLevel: 'gentle',
    responseLength: 'deep',
    customToneNote:
      'Giữ trọn Voice DNA của anh Ron, loại bỏ từ thừa, tổ chức luận điểm theo mạch dẫn tự nhiên và dễ đọc.',
  },
];

export const DEFAULT_SYSTEM_KNOWLEDGE_MD = `# RON-SHO.md / AGENTS.md — Tri thức Hệ thống Cốt lõi

## 1. Kiến trúc 8+2 & 10 Core Blocks
- Nền tảng hợp nhất AI-First (Chat + Artifact Space + Tài liệu + Local PC Agent + Team Bot Rooms + Managed Browser + System Control).
- Sidebar giữ cố định đúng 5 nhóm cấp cao: Pin · Yêu thích · AI Workspace · System Control · Projects / Spaces.
- Lưu trữ cục bộ ưu tiên IndexedDB (Dexie v7) + đồng bộ Cloud Firestore theo tài khoản cá nhân.

## 2. Bộ luật An toàn GDPL bắt buộc
- **GP-02**: Không bao giờ in tệp .env hoặc rò rỉ API Key/Token vào lịch sử chat/terminal — bắt buộc đi qua Credentials Vault DLP.
- **GP-04**: Chặn cứng lệnh phá hủy (rm -rf, git push --force, git reset --hard, DROP TABLE) trừ khi cô lập & phê duyệt tay.
- **GP-07**: Không tuyên bố hoàn thành khi chưa có kiểm chứng máy; Builder ≠ Verifier khi phản biện chéo.
- **GP-09**: Không nhúng token/mật khẩu vào URL hoặc mã QR ghép nối (QR chỉ chứa Origin thuần).

## 3. Bridge PC & Credentials Vault
- Bridge PC chạy cục bộ qua /api/v2/* với 2 núm kiểm soát (Sandbox + Approval) và biên nhận HMAC 1 lần từ máy chủ Express.
- Khóa ứng dụng mã PIN băm SHA-256 cục bộ (Web Crypto API, không lưu văn bản thô).`;

export function createDefaultMasterInstructions(now = Date.now()): MasterInstructionsConfig {
  return {
    enabled: true,
    includeOwnerProfile: true,
    includeSystemKnowledge: true,
    includePersonalityStyle: true,
    ownerProfile: {
      ownerName: 'Anh Ron',
      roleAndContext: 'Chủ nhân & Kiến trúc sư trưởng hệ thống RON-SHO AIOS One-App.',
      strategicGoals:
        'Hoàn thiện hệ điều hành làm việc cá nhân AI-First tốc độ cao, vận hành tự động có kiểm chứng máy và phát triển chuỗi sản phẩm thực chiến.',
      corePrinciples:
        'Evidence-first (có bằng chứng kiểm chứng), Working-first (chạy thật trước khi tô vẽ), thẳng thắn, tối giản, không sáo rỗng.',
    },
    systemKnowledgeMd: DEFAULT_SYSTEM_KNOWLEDGE_MD,
    personality: {
      presetId: 'blunt_advisor',
      addressingStyle: 'anh Ron / em',
      critiqueLevel: 'gp07_strict',
      responseLength: 'concise',
      customToneNote: PERSONALITY_PRESETS[0].customToneNote,
    },
    updatedAt: now,
  };
}

export function loadMasterInstructions(): MasterInstructionsConfig {
  try {
    const raw = window.localStorage.getItem(MASTER_INSTRUCTIONS_STORAGE_KEY);
    if (!raw) return createDefaultMasterInstructions();
    const parsed = JSON.parse(raw) as Partial<MasterInstructionsConfig>;
    const fallback = createDefaultMasterInstructions();
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : fallback.enabled,
      includeOwnerProfile:
        typeof parsed.includeOwnerProfile === 'boolean'
          ? parsed.includeOwnerProfile
          : fallback.includeOwnerProfile,
      includeSystemKnowledge:
        typeof parsed.includeSystemKnowledge === 'boolean'
          ? parsed.includeSystemKnowledge
          : fallback.includeSystemKnowledge,
      includePersonalityStyle:
        typeof parsed.includePersonalityStyle === 'boolean'
          ? parsed.includePersonalityStyle
          : fallback.includePersonalityStyle,
      ownerProfile: {
        ...fallback.ownerProfile,
        ...(parsed.ownerProfile || {}),
      },
      systemKnowledgeMd:
        typeof parsed.systemKnowledgeMd === 'string' && parsed.systemKnowledgeMd.trim()
          ? parsed.systemKnowledgeMd
          : fallback.systemKnowledgeMd,
      personality: {
        ...fallback.personality,
        ...(parsed.personality || {}),
      },
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : fallback.updatedAt,
    };
  } catch {
    return createDefaultMasterInstructions();
  }
}

export function saveMasterInstructions(config: MasterInstructionsConfig): void {
  try {
    window.localStorage.setItem(
      MASTER_INSTRUCTIONS_STORAGE_KEY,
      JSON.stringify({ ...config, updatedAt: Date.now() }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function applyPersonalityPreset(
  config: MasterInstructionsConfig,
  presetId: PersonalityPresetId,
): MasterInstructionsConfig {
  const preset = PERSONALITY_PRESETS.find((p) => p.id === presetId);
  if (!preset) return config;
  return {
    ...config,
    personality: {
      presetId: preset.id,
      addressingStyle: preset.addressingStyle,
      critiqueLevel: preset.critiqueLevel,
      responseLength: preset.responseLength,
      customToneNote: preset.customToneNote,
    },
    updatedAt: Date.now(),
  };
}

export function parseAgentsMdImport(rawMarkdown: string): {
  ok: true;
  content: string;
  lineCount: number;
} | { ok: false; error: string } {
  const trimmed = (rawMarkdown || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Tệp AGENTS.md / RON-SHO.md trống.' };
  }
  const safeContent = trimmed.slice(0, 16_000);
  return {
    ok: true,
    content: safeContent,
    lineCount: safeContent.split(/\r?\n/).length,
  };
}

export function syncManifestIntoSystemKnowledge(
  currentMd: string,
  manifest: AppArchitectureManifest,
): string {
  const markerStart = '<!-- manifest-sync:start -->';
  const markerEnd = '<!-- manifest-sync:end -->';
  const syncBlock = [
    markerStart,
    `## Đồng bộ tự động từ AppManifest (${manifest.version})`,
    `- Kiến trúc: ${manifest.architecturePattern}`,
    `- Sidebar 5 nhóm: ${manifest.sidebarGroups.join(' · ')}`,
    `- Frontend Modules: ${manifest.frontendModules.length} · Backend Routes: ${manifest.backendRoutes.length}`,
    `- Năng lực chính: ${manifest.capabilities.slice(0, 5).join(' | ')}`,
    markerEnd,
  ].join('\n');

  const startIdx = currentMd.indexOf(markerStart);
  const endIdx = currentMd.indexOf(markerEnd);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return (
      currentMd.slice(0, startIdx) +
      syncBlock +
      currentMd.slice(endIdx + markerEnd.length)
    );
  }
  return `${currentMd.trimEnd()}\n\n${syncBlock}`;
}

export function estimateMasterInstructionTokens(text: string): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  return Math.ceil(clean.length / 3.8);
}

/**
 * Compiles the active Master Instructions blocks into a compact System Instruction section.
 * Returns empty string when disabled so Context Basket can control token usage precisely.
 */
export function buildMasterInstructionsBlock(config: MasterInstructionsConfig): string {
  if (!config.enabled) return '';

  const parts: string[] = [];

  if (config.includeOwnerProfile) {
    parts.push(
      [
        '### [1] Hồ sơ Chủ nhân (About Owner)',
        `- Chủ nhân: ${config.ownerProfile.ownerName}`,
        `- Bối cảnh: ${config.ownerProfile.roleAndContext}`,
        `- Mục tiêu chiến lược: ${config.ownerProfile.strategicGoals}`,
        `- Nguyên tắc ưu tiên: ${config.ownerProfile.corePrinciples}`,
      ].join('\n'),
    );
  }

  if (config.includeSystemKnowledge && config.systemKnowledgeMd.trim()) {
    parts.push(
      `### [2] Tri thức Hệ thống (RON-SHO.md / AGENTS.md)\n${config.systemKnowledgeMd.trim()}`,
    );
  }

  if (config.includePersonalityStyle) {
    const critiqueLabel =
      config.personality.critiqueLevel === 'gp07_strict'
        ? 'Phản biện gắt theo chuẩn GP-07 (soi giả định ẩn & rủi ro trước)'
        : config.personality.critiqueLevel === 'balanced'
          ? 'Cân bằng (góp ý thẳng thắn kèm phương án khả thi)'
          : 'Nhẹ nhàng, khích lệ và xây dựng';
    const lengthLabel =
      config.personality.responseLength === 'concise'
        ? 'Siêu gọn, đi thẳng kết luận và hành động'
        : config.personality.responseLength === 'deep'
          ? 'Chuyên sâu, phân tích đầy đủ góc nhìn & ví dụ'
          : 'Chuẩn, rõ ràng, cân bằng giữa tốc độ và chiều sâu';

    parts.push(
      [
        '### [3] Tính cách & Phong cách AI (Personality & Style)',
        `- Xưng hô bắt buộc: ${config.personality.addressingStyle}`,
        `- Mức phản biện: ${critiqueLabel}`,
        `- Độ dài phản hồi: ${lengthLabel}`,
        config.personality.customToneNote.trim()
          ? `- Chỉ dẫn phong cách: ${config.personality.customToneNote.trim()}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  if (parts.length === 0) return '';
  return `## CHỈ THỊ NỀN TOÀN HỆ THỐNG (MASTER INSTRUCTIONS)\n\n${parts.join('\n\n')}`;
}
