import type { ArtifactItem, ExecutionCheckpoint, PlanStepItem } from './types';

export interface SectionPatchResult {
  updatedContent: string;
  matched: boolean;
  replacedHeading: string | null;
}

/**
 * Artifact Authority (B03 + B09):
 * Permissions are strictly scoped to a specific Artifact version.
 * When an Artifact requiring permissions advances from v1 -> v2,
 * prior consent on v1 does NOT carry over; the user MUST re-consent for v2.
 */
export function requiresPermissionReconsent(artifact: Pick<
  ArtifactItem,
  'requiredPermissions' | 'consentedVersion' | 'currentVersion'
>): boolean {
  const perms = artifact.requiredPermissions ?? [];
  if (perms.length === 0) return false;
  return artifact.consentedVersion !== artifact.currentVersion;
}

export function grantArtifactVersionConsent(artifact: ArtifactItem): ArtifactItem {
  return {
    ...artifact,
    consentedVersion: artifact.currentVersion,
    updatedAt: Date.now(),
  };
}

/**
 * Product Evolution (B08 + B09):
 * Creates a new branch/version (vN -> vN+1) from the current or specified parent version.
 * Crucially preserves prior `consentedVersion` (does NOT auto-upgrade consent to the new version),
 * enforcing Version-Scoped Re-consent if the artifact requires any permissions.
 */
export function evolveArtifactVersion(
  artifact: ArtifactItem,
  newContent: string,
  note = 'Cập nhật phiên bản mới',
  options?: {
    requiredPermissions?: string[];
    parentVersion?: number;
  },
): ArtifactItem {
  const now = Date.now();
  const maxVersion = artifact.versions.reduce((max, v) => Math.max(max, v.version), 0);
  const nextVersion = maxVersion + 1;
  const parentVersion = options?.parentVersion ?? artifact.currentVersion;

  return {
    ...artifact,
    versions: [
      ...artifact.versions,
      {
        version: nextVersion,
        content: newContent,
        note: note.trim() || `Phiên bản v${nextVersion}`,
        createdAt: now,
      },
    ],
    currentVersion: nextVersion,
    parentVersion,
    requiredPermissions: options?.requiredPermissions ?? artifact.requiredPermissions ?? [],
    // Keep consentedVersion as-is (old version) so nextVersion requires explicit re-consent
    consentedVersion: artifact.consentedVersion ?? null,
    authorityReceipt: null,
    acceptedByHuman: false,
    verificationState: 'UNKNOWN',
    updatedAt: now,
  };
}

/**
 * Section-level Patching (B08):
 * Replaces a targeted markdown section (by heading text) or exact substring snippet
 * without destroying surrounding sections.
 */
export function applyArtifactSectionPatch(
  content: string,
  targetSection: string,
  replacement: string,
): SectionPatchResult {
  const trimmedTarget = targetSection.trim();
  if (!trimmedTarget) {
    return { updatedContent: content, matched: false, replacedHeading: null };
  }

  // 1. Try Markdown heading section replacement (## Heading ... until next same-or-higher heading)
  const lines = content.split('\n');
  const targetLower = trimmedTarget.replace(/^#+\s*/, '').toLowerCase();
  let startIdx = -1;
  let startLevel = 0;
  let matchedHeading: string | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (match) {
      const headingText = match[2].trim();
      if (headingText.toLowerCase().includes(targetLower)) {
        startIdx = i;
        startLevel = match[1].length;
        matchedHeading = headingText;
        break;
      }
    }
  }

  if (startIdx !== -1) {
    let endIdx = lines.length;
    for (let i = startIdx + 1; i < lines.length; i += 1) {
      const match = lines[i].match(/^(#{1,6})\s+/);
      if (match && match[1].length <= startLevel) {
        endIdx = i;
        break;
      }
    }

    const replacementLines = replacement.trim().startsWith('#')
      ? replacement.trim().split('\n')
      : [lines[startIdx], '', ...replacement.trim().split('\n')];

    const nextLines = [
      ...lines.slice(0, startIdx),
      ...replacementLines,
      ...(endIdx < lines.length ? ['', ...lines.slice(endIdx)] : []),
    ];

    return {
      updatedContent: nextLines.join('\n'),
      matched: true,
      replacedHeading: matchedHeading,
    };
  }

  // 2. Fallback: exact substring replacement (works for HTML/code snippets)
  if (content.includes(trimmedTarget)) {
    return {
      updatedContent: content.replace(trimmedTarget, replacement),
      matched: true,
      replacedHeading: trimmedTarget.slice(0, 48),
    };
  }

  return { updatedContent: content, matched: false, replacedHeading: null };
}

/**
 * Plan-Execute-Rewind (B06 + B10):
 * Captures immutable pre-mutation snapshots and restores cleanly on 1-tap Rewind.
 */
export function createExecutionCheckpoint(params: {
  id: string;
  targetKind: 'page' | 'artifact';
  targetId: string;
  label: string;
  titleSnapshot: string;
  contentSnapshot: string;
  versionNumber?: number;
  now?: number;
}): ExecutionCheckpoint {
  return {
    id: params.id,
    targetKind: params.targetKind,
    targetId: params.targetId,
    label: params.label.trim() || 'Mốc trước khi thực thi',
    titleSnapshot: params.titleSnapshot,
    contentSnapshot: params.contentSnapshot,
    versionNumber: params.versionNumber,
    createdAt: params.now ?? Date.now(),
  };
}

export function pushCheckpoint(
  checkpoints: readonly ExecutionCheckpoint[],
  next: ExecutionCheckpoint,
  maxItems = 15,
): ExecutionCheckpoint[] {
  return [next, ...checkpoints].slice(0, Math.max(1, maxItems));
}

export function findCheckpointForRewind(
  checkpoints: readonly ExecutionCheckpoint[],
  checkpointId?: string,
): ExecutionCheckpoint | null {
  if (checkpoints.length === 0) return null;
  if (!checkpointId) return checkpoints[0];
  return checkpoints.find((c) => c.id === checkpointId) ?? null;
}

export function buildExecutionPlanSteps(prompt: string, hasActiveDocument: boolean): PlanStepItem[] {
  const clean = prompt.trim();
  const topic = clean.length > 70 ? `${clean.slice(0, 67)}...` : clean || 'Yêu cầu hiện tại';
  const steps: PlanStepItem[] = [
    {
      id: 'plan_1',
      title: 'Phân tích mục tiêu & ngữ cảnh',
      detail: `Xác định phạm vi và bằng chứng cần thiết cho: "${topic}"`,
      status: 'planned',
    },
    {
      id: 'plan_2',
      title: 'Lưu Checkpoint an toàn trước khi thay đổi',
      detail: hasActiveDocument
        ? 'Chụp mốc trang tài liệu hiện tại để có thể Rewind 1 chạm nếu cần.'
        : 'Khởi tạo phiên thực thi & mốc lưu Artifact độc lập.',
      status: 'planned',
    },
    {
      id: 'plan_3',
      title: 'Thực thi & xuất sản phẩm kèm Bằng chứng',
      detail: 'Tạo câu trả lời / cập nhật tài liệu / lưu Artifact vào Kho Artifact và kiểm chứng đầu ra.',
      status: 'planned',
    },
  ];
  return steps;
}
