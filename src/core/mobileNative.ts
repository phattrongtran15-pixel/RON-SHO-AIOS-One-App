export type MobileMoreItemId =
  | 'artifacts'
  | 'projects'
  | 'studio'
  | 'scheduled'
  | 'local_agent'
  | 'plugins'
  | 'personalization'
  | 'system_control';

export interface MobileMoreItemSpec {
  id: MobileMoreItemId;
  label: string;
  shortLabel: string;
  subtitle: string;
  keywords: string;
}

export const MOBILE_MORE_CATALOG: ReadonlyArray<MobileMoreItemSpec> = [
  {
    id: 'artifacts',
    label: 'Kho Artifact',
    shortLabel: 'Artifact',
    subtitle: 'Sản phẩm, bảng, code & phiên bản',
    keywords: 'artifact space san pham tai lieu code bang',
  },
  {
    id: 'projects',
    label: 'Dự án (Projects)',
    shortLabel: 'Dự án',
    subtitle: 'Không gian dự án & trang tài liệu',
    keywords: 'du an projects spaces tai lieu document',
  },
  {
    id: 'studio',
    label: 'Studio Media',
    shortLabel: 'Studio',
    subtitle: 'Tạo ảnh, video & thư viện media',
    keywords: 'studio media anh image video sang tao',
  },
  {
    id: 'scheduled',
    label: 'Lịch chạy',
    shortLabel: 'Lịch chạy',
    subtitle: 'AgentOS tự động, Pipelines & Triggers',
    keywords: 'lich chay scheduled automation pipeline trigger cron',
  },
  {
    id: 'local_agent',
    label: 'Local PC Agent',
    shortLabel: 'PC Agent',
    subtitle: 'Điều khiển PC, Coding Pro & A2A',
    keywords: 'local pc agent bridge coding terminal a2a swarm',
  },
  {
    id: 'plugins',
    label: 'Kết nối & MCP',
    shortLabel: 'MCP',
    subtitle: 'Cổng MCP, kỹ năng & trình duyệt nội bộ',
    keywords: 'ket noi mcp plugins connectors browser trinh duyet',
  },
  {
    id: 'personalization',
    label: 'Cá nhân hóa',
    shortLabel: 'Cá nhân',
    subtitle: 'RON-SHO.md, tính cách & phong cách AI',
    keywords: 'ca nhan hoa customize master instructions ron-sho.md personality',
  },
  {
    id: 'system_control',
    label: 'System Control',
    shortLabel: 'Hệ thống',
    subtitle: 'Báo cáo vận hành, Gen Ledger & Manifest',
    keywords: 'system control bao cao gen ledger manifest uat',
  },
];

export const DEFAULT_MOBILE_MORE_ORDER: MobileMoreItemId[] = MOBILE_MORE_CATALOG.map((i) => i.id);

export const MOBILE_PINNED_TABS_STORAGE_KEY = 'ronsho_mobile_pinned_tabs_v1';
export const MOBILE_MORE_ORDER_STORAGE_KEY = 'ronsho_mobile_more_order_v1';
export const MOBILE_COMPANION_STORAGE_KEY = 'ronsho_companion_profile_v1';
export const MAX_MOBILE_PINNED_TABS = 2;

const VALID_MORE_IDS = new Set<string>(DEFAULT_MOBILE_MORE_ORDER);

export function isMobileMoreItemId(val: unknown): val is MobileMoreItemId {
  return typeof val === 'string' && VALID_MORE_IDS.has(val);
}

export function normalizeMobilePinnedTabs(input: unknown): MobileMoreItemId[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<MobileMoreItemId>();
  const out: MobileMoreItemId[] = [];
  for (const item of input) {
    if (isMobileMoreItemId(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= MAX_MOBILE_PINNED_TABS) break;
    }
  }
  return out;
}

export function toggleMobilePinnedTab(
  current: MobileMoreItemId[],
  itemId: MobileMoreItemId,
): { next: MobileMoreItemId[]; action: 'pinned' | 'unpinned' | 'replaced_oldest' } {
  const clean = normalizeMobilePinnedTabs(current);
  if (clean.includes(itemId)) {
    return {
      next: clean.filter((id) => id !== itemId),
      action: 'unpinned',
    };
  }
  if (clean.length < MAX_MOBILE_PINNED_TABS) {
    return {
      next: [...clean, itemId],
      action: 'pinned',
    };
  }
  // Keep max 2 pinned slots: evict oldest slot and append newly pinned item
  return {
    next: [...clean.slice(1), itemId],
    action: 'replaced_oldest',
  };
}

export function normalizeMobileMoreOrder(input: unknown): MobileMoreItemId[] {
  const seen = new Set<MobileMoreItemId>();
  const out: MobileMoreItemId[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (isMobileMoreItemId(item) && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  }
  for (const fallback of DEFAULT_MOBILE_MORE_ORDER) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      out.push(fallback);
    }
  }
  return out;
}

export function reorderMobileMoreItems(
  current: MobileMoreItemId[],
  fromId: MobileMoreItemId,
  toId: MobileMoreItemId,
): MobileMoreItemId[] {
  const list = normalizeMobileMoreOrder(current);
  if (fromId === toId) return list;
  const fromIdx = list.indexOf(fromId);
  const toIdx = list.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveMobileMoreItemByStep(
  current: MobileMoreItemId[],
  itemId: MobileMoreItemId,
  delta: number,
): MobileMoreItemId[] {
  const list = normalizeMobileMoreOrder(current);
  const idx = list.indexOf(itemId);
  if (idx < 0) return list;
  const target = Math.max(0, Math.min(list.length - 1, idx + delta));
  if (target === idx) return list;
  const next = [...list];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

export function filterMobileMoreItems(
  order: MobileMoreItemId[],
  query: string,
): MobileMoreItemSpec[] {
  const normalizedOrder = normalizeMobileMoreOrder(order);
  const byId = new Map(MOBILE_MORE_CATALOG.map((item) => [item.id, item]));
  const ordered = normalizedOrder
    .map((id) => byId.get(id))
    .filter((item): item is MobileMoreItemSpec => Boolean(item));
  const q = query.trim().toLowerCase();
  if (!q) return ordered;
  return ordered.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.keywords.includes(q),
  );
}

export function loadMobilePinnedTabs(): MobileMoreItemId[] {
  try {
    const raw = localStorage.getItem(MOBILE_PINNED_TABS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeMobilePinnedTabs(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveMobilePinnedTabs(items: MobileMoreItemId[]): void {
  try {
    localStorage.setItem(
      MOBILE_PINNED_TABS_STORAGE_KEY,
      JSON.stringify(normalizeMobilePinnedTabs(items)),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadMobileMoreOrder(): MobileMoreItemId[] {
  try {
    const raw = localStorage.getItem(MOBILE_MORE_ORDER_STORAGE_KEY);
    if (!raw) return [...DEFAULT_MOBILE_MORE_ORDER];
    return normalizeMobileMoreOrder(JSON.parse(raw));
  } catch {
    return [...DEFAULT_MOBILE_MORE_ORDER];
  }
}

export function saveMobileMoreOrder(order: MobileMoreItemId[]): void {
  try {
    localStorage.setItem(
      MOBILE_MORE_ORDER_STORAGE_KEY,
      JSON.stringify(normalizeMobileMoreOrder(order)),
    );
  } catch {
    // ignore
  }
}

export interface CompanionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface CompanionProfile {
  name: string;
  onboarded: boolean;
  messages: CompanionMessage[];
  updatedAt: number;
}

export function createDefaultCompanionProfile(): CompanionProfile {
  return {
    name: 'RON Companion',
    onboarded: false,
    messages: [
      {
        id: 'cmp_welcome_1',
        role: 'assistant',
        content:
          'Chào anh Ron! Em là trợ lý đồng hành chủ động luôn nhớ bối cảnh, mục tiêu và các lệnh cần duyệt từ PC. Anh muốn đặt tên riêng cho em là gì?',
        createdAt: Date.now(),
      },
    ],
    updatedAt: Date.now(),
  };
}

export function extractCompanionNameCandidate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const patternMatch = trimmed.match(
    /(?:gọi(?:\s+em|\s+bạn)?\s+là|đặt\s+tên(?:\s+là)?|tên\s+là|name\s+is)\s+["“']?([A-Za-zÀ-ỹ0-9\s._-]{2,28})["”']?/i,
  );
  if (patternMatch && patternMatch[1]) {
    return patternMatch[1].trim();
  }
  if (trimmed.length >= 2 && trimmed.length <= 24 && trimmed.split(/\s+/).length <= 3) {
    return trimmed;
  }
  return null;
}

export function loadCompanionProfile(): CompanionProfile {
  try {
    const raw = localStorage.getItem(MOBILE_COMPANION_STORAGE_KEY);
    if (!raw) return createDefaultCompanionProfile();
    const parsed = JSON.parse(raw) as Partial<CompanionProfile>;
    if (!parsed || typeof parsed !== 'object') return createDefaultCompanionProfile();
    const fallback = createDefaultCompanionProfile();
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : fallback.name,
      onboarded: Boolean(parsed.onboarded),
      messages: Array.isArray(parsed.messages) && parsed.messages.length > 0 ? parsed.messages : fallback.messages,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return createDefaultCompanionProfile();
  }
}

export function saveCompanionProfile(profile: CompanionProfile): void {
  try {
    localStorage.setItem(MOBILE_COMPANION_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export type MobileSettingsSectionId =
  | 'personalization'
  | 'general'
  | 'quota'
  | 'notifications'
  | 'voice'
  | 'safety_gp07'
  | 'security_auth'
  | 'local_pc'
  | 'storage'
  | 'vault_privacy'
  | 'history_data';

export interface MobileSettingsSectionSpec {
  id: MobileSettingsSectionId;
  group: 'core' | 'ai_safety' | 'data_device';
  label: string;
  subtitle: string;
  keywords: string;
}

export const MOBILE_SETTINGS_SECTIONS: ReadonlyArray<MobileSettingsSectionSpec> = [
  {
    id: 'general',
    group: 'core',
    label: 'Chung',
    subtitle: 'Bố cục, phím gửi, giao diện & Motion',
    keywords: 'chung general layout theme mau sac motion font size density enter',
  },
  {
    id: 'quota',
    group: 'core',
    label: 'Hạn mức & Quota',
    subtitle: 'Cửa sổ 5h/7 ngày, chống ngủ máy & mục tiêu quý',
    keywords: 'han muc quota 5h 7 ngay prevent sleep wake lock muc tieu quy',
  },
  {
    id: 'notifications',
    group: 'core',
    label: 'Thông báo',
    subtitle: 'Cảnh báo duyệt lệnh PC & lịch chạy chủ động',
    keywords: 'thong bao notifications check-in proactive alert',
  },
  {
    id: 'voice',
    group: 'core',
    label: 'Giọng nói',
    subtitle: 'Live Voice Zephyr/Kore & micro đàm thoại',
    keywords: 'giong noi voice live zephyr puck kore micro audio',
  },
  {
    id: 'safety_gp07',
    group: 'ai_safety',
    label: 'An toàn GP-07',
    subtitle: 'Phân quyền Local/Remote & kiểm soát phản biện',
    keywords: 'an toan gp-07 quyen han permission safe ask bounded auto',
  },
  {
    id: 'security_auth',
    group: 'ai_safety',
    label: 'Bảo mật & Đăng nhập (PIN/Mật khẩu)',
    subtitle: 'Google, Email/Mật khẩu & Khóa mã PIN SHA-256',
    keywords: 'bao mat dang nhap pin lock mat khau email password google auth',
  },
  {
    id: 'local_pc',
    group: 'ai_safety',
    label: 'Local PC Agent',
    subtitle: 'RON-SHO Bridge PC, Ollama & mã QR ghép đôi',
    keywords: 'local pc agent bridge ollama qr code remote companion',
  },
  {
    id: 'storage',
    group: 'data_device',
    label: 'Lưu trữ',
    subtitle: 'IndexedDB cục bộ, đồng bộ Cloud & cài đặt PWA',
    keywords: 'luu tru storage indexeddb cloud pwa dung luong',
  },
  {
    id: 'vault_privacy',
    group: 'data_device',
    label: 'Vault & Quyền riêng tư',
    subtitle: 'BYOK Gemini API Key & bảo mật bí mật cục bộ',
    keywords: 'vault quyen rieng tu privacy api key byok secret guard',
  },
  {
    id: 'history_data',
    group: 'data_device',
    label: 'Lịch sử & Dữ liệu',
    subtitle: 'Sao lưu JSON, khôi phục & Nhật ký kiểm toán',
    keywords: 'lich su du lieu history backup export import json audit log',
  },
];

export function filterMobileSettingsSections(query: string): MobileSettingsSectionSpec[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...MOBILE_SETTINGS_SECTIONS];
  return MOBILE_SETTINGS_SECTIONS.filter(
    (s) =>
      s.label.toLowerCase().includes(q) ||
      s.subtitle.toLowerCase().includes(q) ||
      s.keywords.includes(q),
  );
}
