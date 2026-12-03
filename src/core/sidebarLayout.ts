export type SidebarSectionId =
  | 'pin'
  | 'favorites'
  | 'ai_workspace'
  | 'system_control'
  | 'projects';

export type SidebarToolId =
  | 'studio'
  | 'live_voice'
  | 'office'
  | 'skills'
  | 'workforce'
  | 'teach_ai';

export const SIDEBAR_WIDTH_STORAGE_KEY = 'ronsho_sidebar_width';
export const SIDEBAR_ORDER_STORAGE_KEY = 'ronsho_sidebar_order_v3';
export const SIDEBAR_TOOLS_ORDER_STORAGE_KEY = 'ronsho_tools_order_v3';
export const SIDEBAR_PROJECTS_ORDER_STORAGE_KEY = 'ronsho_projects_order_v3';
export const SIDEBAR_PINS_ORDER_STORAGE_KEY = 'ronsho_pins_order_v3';

export const SIDEBAR_MIN_WIDTH = 210;
export const SIDEBAR_DEFAULT_WIDTH = 260;
export const SIDEBAR_MAX_WIDTH = 380;

export const DEFAULT_SIDEBAR_SECTION_ORDER: readonly SidebarSectionId[] = [
  'pin',
  'favorites',
  'ai_workspace',
  'system_control',
  'projects',
] as const;

export const DEFAULT_SIDEBAR_TOOL_ORDER: readonly SidebarToolId[] = [
  'studio',
  'live_voice',
  'office',
  'skills',
  'workforce',
  'teach_ai',
] as const;

export const SIDEBAR_SECTION_LABELS: Record<SidebarSectionId, string> = {
  pin: 'Pin',
  favorites: 'Yêu thích',
  ai_workspace: 'AI Workspace',
  system_control: 'System Control',
  projects: 'Projects / Spaces',
};

const VALID_SECTION_SET = new Set<string>(DEFAULT_SIDEBAR_SECTION_ORDER);

// Maps legacy V2 section IDs gracefully onto the 5-group V3 standard
const LEGACY_SECTION_MAP: Record<string, SidebarSectionId> = {
  pins: 'pin',
  favorites: 'favorites',
  ai_workspace: 'ai_workspace',
  tools: 'ai_workspace',
  ai_skills: 'ai_workspace',
  system_control: 'system_control',
  projects: 'projects',
};

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

/**
 * Prevents the desktop sidebar from crushing or overflowing main content
 * on intermediate 768px-1200px viewports (caps width to <= 28% of viewport,
 * while preserving the 210px minimum and 380px wide-screen ceiling).
 */
export function getMaxSidebarWidthForViewport(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return SIDEBAR_MAX_WIDTH;
  if (viewportWidth < 1024) {
    return Math.min(248, Math.max(SIDEBAR_MIN_WIDTH, Math.floor(viewportWidth * 0.28)));
  }
  if (viewportWidth <= 1200) {
    return Math.min(300, Math.max(SIDEBAR_MIN_WIDTH, Math.floor(viewportWidth * 0.26)));
  }
  return SIDEBAR_MAX_WIDTH;
}

export function clampSidebarWidthForViewport(width: number, viewportWidth: number): number {
  const maxAllowed = getMaxSidebarWidthForViewport(viewportWidth);
  if (!Number.isFinite(width)) return Math.min(SIDEBAR_DEFAULT_WIDTH, maxAllowed);
  return Math.min(maxAllowed, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

export function parseStoredSidebarWidth(raw: string | null | undefined): number {
  if (!raw) return SIDEBAR_DEFAULT_WIDTH;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return SIDEBAR_DEFAULT_WIDTH;
  return clampSidebarWidth(parsed);
}

export function normalizeSidebarOrder(raw: unknown): SidebarSectionId[] {
  const result: SidebarSectionId[] = [];
  const seen = new Set<SidebarSectionId>();

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const mapped = VALID_SECTION_SET.has(item)
        ? (item as SidebarSectionId)
        : LEGACY_SECTION_MAP[item];
      if (mapped && !seen.has(mapped)) {
        seen.add(mapped);
        result.push(mapped);
      }
    }
  }

  for (const fallbackId of DEFAULT_SIDEBAR_SECTION_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      result.push(fallbackId);
    }
  }

  return result;
}

export function parseStoredSidebarOrder(raw: string | null | undefined): SidebarSectionId[] {
  if (!raw) return [...DEFAULT_SIDEBAR_SECTION_ORDER];
  try {
    return normalizeSidebarOrder(JSON.parse(raw));
  } catch {
    return [...DEFAULT_SIDEBAR_SECTION_ORDER];
  }
}

export function reorderSidebarSections(
  order: readonly SidebarSectionId[],
  sourceId: SidebarSectionId,
  targetId: SidebarSectionId,
): SidebarSectionId[] {
  const normalized = normalizeSidebarOrder(order);
  return reorderListById(normalized, sourceId, targetId);
}

export function moveSidebarSectionByOffset(
  order: readonly SidebarSectionId[],
  sectionId: SidebarSectionId,
  delta: -1 | 1,
): SidebarSectionId[] {
  const normalized = normalizeSidebarOrder(order);
  return moveItemInList(normalized, sectionId, delta);
}

/**
 * Generic intra-group ordering helpers (used for Tools, Projects, Pages, Pins)
 */
export function normalizeOrderedIds<T extends string>(
  savedIds: unknown,
  availableIds: readonly T[],
): T[] {
  const validSet = new Set<string>(availableIds);
  const result: T[] = [];
  const seen = new Set<string>();

  if (Array.isArray(savedIds)) {
    for (const item of savedIds) {
      if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item as T);
      }
    }
  }

  for (const id of availableIds) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }

  return result;
}

export function parseStoredIdList<T extends string>(
  raw: string | null | undefined,
  availableIds: readonly T[],
): T[] {
  if (!raw) return [...availableIds];
  try {
    return normalizeOrderedIds(JSON.parse(raw), availableIds);
  } catch {
    return [...availableIds];
  }
}

export function reorderListById<T extends string>(
  list: readonly T[],
  sourceId: T,
  targetId: T,
): T[] {
  if (sourceId === targetId) return [...list];
  const fromIndex = list.indexOf(sourceId);
  const toIndex = list.indexOf(targetId);
  if (fromIndex === -1 || toIndex === -1) return [...list];

  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveItemInList<T extends string>(
  list: readonly T[],
  itemId: T,
  delta: -1 | 1,
): T[] {
  const index = list.indexOf(itemId);
  if (index === -1) return [...list];
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= list.length) return [...list];

  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function isDefaultSidebarLayout(
  width: number,
  order: readonly SidebarSectionId[],
): boolean {
  if (clampSidebarWidth(width) !== SIDEBAR_DEFAULT_WIDTH) return false;
  if (order.length !== DEFAULT_SIDEBAR_SECTION_ORDER.length) return false;
  return DEFAULT_SIDEBAR_SECTION_ORDER.every((id, idx) => order[idx] === id);
}
