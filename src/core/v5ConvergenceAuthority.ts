import type { ArtifactItem, ChatMessage, SourceDoc } from './types';

export type AuthorityGateState = 'UNKNOWN' | 'DONE' | 'HOLD' | 'VERIFIED' | 'ACCEPTED';

export interface ArtifactVerificationReceipt {
  receiptId: string;
  workId: string;
  artifactId: string;
  versionId: number;
  contentSha256: string;
  builderId: string;
  verifierId: string;
  issuedAt: number;
  signatureHex: string;
  status: 'VERIFIED' | 'HOLD' | 'REJECTED';
  note?: string;
}

export interface AuthorityGateEvaluation {
  state: AuthorityGateState;
  canVerify: boolean;
  canAccept: boolean;
  receiptValid: boolean;
  stale: boolean;
  reason: string;
}

export interface StrictGroundedRequestInput {
  strictSourcesOnly: boolean;
  userPrompt: string;
  history: ChatMessage[];
  sources: SourceDoc[];
  backgroundSystemPrompt: string;
  masterInstructionsBlock: string;
  enableWebSearch: boolean;
  enableTools: boolean;
}

export interface StrictGroundedRequestResult {
  strictEnforced: boolean;
  systemInstruction: string;
  messages: ChatMessage[];
  enableWebSearch: boolean;
  enableTools: boolean;
  includedSourceIds: string[];
  strippedBackgroundBlocks: string[];
}

export interface CitationJumpMatch {
  citationIndex: number;
  sourceId: string;
  sourceName: string;
  excerpt: string;
  matchLine: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Deterministic SHA-256 digest over UTF-8 text (works identically in Browser & Node).
 */
export async function computeContentSha256(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text ?? '');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Issues a cryptographically hashed verification receipt tightly bound to
 * (workId, artifactId, versionId, contentSha256) and independent verifierId != builderId (GP-07).
 */
export async function issueArtifactReceipt(params: {
  receiptId: string;
  workId: string;
  artifactId: string;
  versionId: number;
  content: string;
  builderId: string;
  verifierId: string;
  note?: string;
  issuedAt?: number;
}): Promise<ArtifactVerificationReceipt> {
  const issuedAt = params.issuedAt ?? Date.now();
  const contentSha256 = await computeContentSha256(params.content);
  const selfVerify =
    !params.verifierId.trim() ||
    params.verifierId.trim().toLowerCase() === params.builderId.trim().toLowerCase();

  const payload = [
    params.receiptId,
    params.workId,
    params.artifactId,
    String(params.versionId),
    contentSha256,
    params.builderId,
    params.verifierId,
    String(issuedAt),
  ].join('|');

  const signatureHex = (await computeContentSha256(payload)).slice(0, 32);

  return {
    receiptId: params.receiptId,
    workId: params.workId.trim(),
    artifactId: params.artifactId,
    versionId: params.versionId,
    contentSha256,
    builderId: params.builderId.trim(),
    verifierId: params.verifierId.trim(),
    issuedAt,
    signatureHex,
    status: selfVerify ? 'HOLD' : 'VERIFIED',
    note: selfVerify
      ? 'GP-07 HOLD: Builder không được tự xác minh sản phẩm của chính mình.'
      : params.note,
  };
}

/**
 * Case 03 — Artifact Authority Gate (GP-02 + GP-07):
 * - Missing receipt or modified content/version -> UNKNOWN (Verify & Accept locked).
 * - Wrong Work ID or Builder === Verifier -> HOLD (Verify & Accept locked).
 * - Valid independent receipt matching (workId, versionId, contentSha256) -> VERIFIED (Accept unlocked).
 * - ACCEPTED requires VERIFIED + human approval.
 */
export async function evaluateArtifactAuthorityGate(params: {
  workId: string;
  artifactId: string;
  currentVersion: number;
  currentContent: string;
  receipt: ArtifactVerificationReceipt | null | undefined;
  acceptedByHuman?: boolean;
  staleSourceDetected?: boolean;
}): Promise<AuthorityGateEvaluation> {
  if (params.staleSourceDetected) {
    return {
      state: 'UNKNOWN',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: true,
      reason: 'STALE_NEEDS_RECHECK: Tài liệu nguồn đã thay đổi hash — căn cứ cũ bị vô hiệu hóa.',
    };
  }

  const receipt = params.receipt;
  if (!receipt) {
    return {
      state: 'UNKNOWN',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: 'GP-02: Chưa có receipt kiểm chứng độc lập từ Core cho phiên bản này.',
    };
  }

  if (receipt.artifactId !== params.artifactId) {
    return {
      state: 'HOLD',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: 'HOLD: Receipt không thuộc Artifact hiện tại.',
    };
  }

  if (!params.workId.trim() || receipt.workId !== params.workId.trim()) {
    return {
      state: 'HOLD',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: `HOLD: Sai Work ID (receipt=${receipt.workId || 'NONE'} ≠ active=${params.workId || 'NONE'}).`,
    };
  }

  if (
    !receipt.verifierId.trim() ||
    receipt.verifierId.trim().toLowerCase() === receipt.builderId.trim().toLowerCase()
  ) {
    return {
      state: 'HOLD',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: 'GP-07 HOLD: Verifier phải độc lập và khác Builder.',
    };
  }

  if (receipt.versionId !== params.currentVersion) {
    return {
      state: 'UNKNOWN',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: `Phiên bản hiện tại (v${params.currentVersion}) chưa khớp receipt (v${receipt.versionId}) — tự động đặt về UNKNOWN.`,
    };
  }

  const actualHash = await computeContentSha256(params.currentContent);
  if (actualHash !== receipt.contentSha256) {
    return {
      state: 'UNKNOWN',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: 'Nội dung đã thay đổi sau khi ký receipt (SHA-256 lệch) — vô hiệu hóa căn cứ cũ (UNKNOWN).',
    };
  }

  // Verify cryptographic signatureHex to prevent forged/tampered receipts
  const expectedSigPayload = [
    receipt.receiptId,
    receipt.workId,
    receipt.artifactId,
    String(receipt.versionId),
    receipt.contentSha256,
    receipt.builderId,
    receipt.verifierId,
    String(receipt.issuedAt),
  ].join('|');
  const expectedSignature = (await computeContentSha256(expectedSigPayload)).slice(0, 32);
  if (!receipt.signatureHex || receipt.signatureHex !== expectedSignature) {
    return {
      state: 'HOLD',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: 'HOLD (SIGNATURE_MISMATCH): Chữ ký receipt không khớp hoặc đã bị chỉnh sửa trái phép.',
    };
  }

  if (receipt.status !== 'VERIFIED') {
    return {
      state: 'HOLD',
      canVerify: false,
      canAccept: false,
      receiptValid: false,
      stale: false,
      reason: receipt.note || `Receipt đang ở trạng thái ${receipt.status}.`,
    };
  }

  return {
    state: params.acceptedByHuman ? 'ACCEPTED' : 'VERIFIED',
    canVerify: true,
    canAccept: true,
    receiptValid: true,
    stale: false,
    reason: `Receipt hợp lệ (${receipt.verifierId} · SHA-256 ${actualHash.slice(0, 12)}).`,
  };
}

/**
 * Case 04 — Strict Grounding Enforcer at Request Builder:
 * When strictSourcesOnly is enabled, strips ALL background context, Master Instructions,
 * prior chat history, Web Search, and out-of-scope Agent Tools so answers can ONLY cite selected sources.
 */
export function buildStrictGroundedRequest(
  input: StrictGroundedRequestInput,
): StrictGroundedRequestResult {
  const activeSources = input.sources.filter((s) => s.enabled);

  if (!input.strictSourcesOnly) {
    return {
      strictEnforced: false,
      systemInstruction: [input.masterInstructionsBlock, input.backgroundSystemPrompt]
        .filter(Boolean)
        .join('\n\n'),
      messages: input.history,
      enableWebSearch: input.enableWebSearch,
      enableTools: input.enableTools,
      includedSourceIds: activeSources.map((s) => s.id),
      strippedBackgroundBlocks: [],
    };
  }

  const strippedBackgroundBlocks: string[] = [];
  if (input.masterInstructionsBlock.trim()) strippedBackgroundBlocks.push('master_instructions');
  if (input.backgroundSystemPrompt.trim()) strippedBackgroundBlocks.push('background_context');
  if (input.history.length > 1) strippedBackgroundBlocks.push('prior_chat_history');
  if (input.enableWebSearch) strippedBackgroundBlocks.push('web_search');
  if (input.enableTools) strippedBackgroundBlocks.push('agent_tools');

  const numberedSources =
    activeSources.length > 0
      ? activeSources
          .map(
            (src, idx) =>
              `[${idx + 1}] ${src.name} (${src.fileType})\n${src.content.slice(0, 6000)}`,
          )
          .join('\n\n---\n\n')
      : 'NONE';

  const strictSystemPrompt = [
    'CHẾ ĐỘ STRICT GROUNDING (CASE 04 · GP-02 BẮT BUỘC):',
    '- CHỈ được trả lời dựa trên các tài liệu nguồn được đánh số [1], [2], ... bên dưới.',
    '- Mọi kết luận quan trọng PHẢI gắn trích dẫn số dạng [1], [2] đúng với nguồn tương ứng.',
    '- TUYỆT ĐỐI KHÔNG suy diễn kiến thức bên ngoài, KHÔNG dùng lịch sử cũ hay thông tin không có trong nguồn.',
    '- Nếu tài liệu nguồn không chứa đủ dữ kiện để trả lời, bắt buộc trả lời rõ: "UNKNOWN — Không tìm thấy căn cứ trong các nguồn đã chọn."',
    '',
    '=== NGUỒN TÀI LIỆU ĐƯỢC PHÉP SỬ DỤNG ===',
    numberedSources,
  ].join('\n');

  const latestUserMsg: ChatMessage = {
    id: `strict_${Date.now().toString(36)}`,
    role: 'user',
    content: input.userPrompt,
    createdAt: Date.now(),
  };

  return {
    strictEnforced: true,
    systemInstruction: strictSystemPrompt,
    messages: [latestUserMsg],
    enableWebSearch: false,
    enableTools: false,
    includedSourceIds: activeSources.map((s) => s.id),
    strippedBackgroundBlocks,
  };
}

function tokenizeDeterministic(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

/**
 * Parses inline citation badges like [1], [2] from an AI reply and resolves each badge
 * back to the exact source document & best-matching excerpt line via deterministic token overlap (Zero-AI).
 */
export function resolveInlineCitations(
  replyText: string,
  sources: SourceDoc[],
): CitationJumpMatch[] {
  const activeSources = (sources ?? []).filter((s) => s.enabled);
  const citationContext = new Map<number, string>();
  const regex = /\[(\d{1,2})\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(replyText || '')) !== null) {
    const num = Number(m[1]);
    if (num >= 1 && num <= activeSources.length && !citationContext.has(num)) {
      const start = Math.max(0, m.index - 120);
      const end = Math.min((replyText || '').length, m.index + 80);
      citationContext.set(num, (replyText || '').slice(start, end));
    }
  }

  return Array.from(citationContext.keys())
    .sort((a, b) => a - b)
    .map((citationIndex) => {
      const src = activeSources[citationIndex - 1];
      const rawLines = (src.content || '').split(/\r?\n/);
      const queryTokens = new Set(tokenizeDeterministic(citationContext.get(citationIndex) ?? ''));

      let bestLineNum = 1;
      let bestScore = -1;
      let bestText = '';

      for (let i = 0; i < rawLines.length; i += 1) {
        const line = rawLines[i].trim();
        if (!line) continue;
        if (!bestText) {
          bestText = line;
          bestLineNum = i + 1;
        }
        if (queryTokens.size === 0) break;
        const lineTokens = tokenizeDeterministic(line);
        let overlap = 0;
        for (const tok of lineTokens) {
          if (queryTokens.has(tok)) overlap += 1;
        }
        if (overlap > bestScore) {
          bestScore = overlap;
          bestLineNum = i + 1;
          bestText = line;
        }
      }

      return {
        citationIndex,
        sourceId: src.id,
        sourceName: src.name,
        excerpt: (bestText || src.content || '').slice(0, 220),
        matchLine: bestLineNum,
      };
    });
}

export interface DeterministicSourceHit {
  sourceId: string;
  sourceName: string;
  lineNumber: number;
  excerpt: string;
  score: number;
}

/**
 * Zero-AI deterministic full-text search across Notebook sources.
 * Works 100% offline with zero LLM API calls.
 */
export function searchSourcesDeterministic(
  sources: SourceDoc[],
  query: string,
  maxHits = 20,
): DeterministicSourceHit[] {
  const qTokens = Array.from(new Set(tokenizeDeterministic(query)));
  if (qTokens.length === 0) return [];
  const hits: DeterministicSourceHit[] = [];

  for (const src of sources ?? []) {
    if (!src.enabled) continue;
    const lines = (src.content || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      const lineNorm = tokenizeDeterministic(trimmed).join(' ');
      let score = 0;
      for (const tok of qTokens) {
        if (lineNorm.includes(tok)) score += 1;
      }
      if (score > 0) {
        hits.push({
          sourceId: src.id,
          sourceName: src.name,
          lineNumber: i + 1,
          excerpt: trimmed.slice(0, 200),
          score,
        });
      }
    }
  }

  return hits
    .sort((a, b) => b.score - a.score || a.lineNumber - b.lineNumber)
    .slice(0, Math.max(1, maxHits));
}

/**
 * Knowledge Freshness detector:
 * Computes current SHA-256 hashes of all sources and flags any artifact whose
 * sourceHashes snapshot no longer matches as STALE_NEEDS_RECHECK.
 */
export async function detectStaleArtifacts(
  artifacts: Array<
    Pick<ArtifactItem, 'id' | 'title'> & { sourceHashes?: Record<string, string> }
  >,
  sources: SourceDoc[],
): Promise<Record<string, { stale: boolean; changedSources: string[] }>> {
  const liveHashes = new Map<string, { name: string; hash: string }>();
  for (const src of sources) {
    liveHashes.set(src.id, {
      name: src.name,
      hash: await computeContentSha256(src.content),
    });
  }

  const report: Record<string, { stale: boolean; changedSources: string[] }> = {};
  for (const art of artifacts) {
    const recorded = art.sourceHashes;
    if (!recorded || Object.keys(recorded).length === 0) {
      report[art.id] = { stale: false, changedSources: [] };
      continue;
    }
    const changedSources: string[] = [];
    for (const [srcId, oldHash] of Object.entries(recorded)) {
      const live = liveHashes.get(srcId);
      if (!live || live.hash !== oldHash) {
        changedSources.push(live?.name ?? srcId);
      }
    }
    report[art.id] = {
      stale: changedSources.length > 0,
      changedSources,
    };
  }
  return report;
}
