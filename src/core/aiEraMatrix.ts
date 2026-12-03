export const AI_ERA_SOURCE_ASSET_PATH =
  '/assets/aistudio/AI_ERA_Agent_Card_Resource_Matrix_B05_6a906fc1.html';

export type AiEraTabId =
  | 'atlas'
  | 'battle'
  | 'compare'
  | 'guide'
  | 'standard'
  | 'resource'
  | 'dispatch';

export interface AiEraFieldEntry<T = unknown> {
  value: T;
  state: string;
  source?: string[];
  note?: string;
}

export interface AiEraPriceModel {
  code?: string;
  detail?: string;
}

export interface AiEraResourceSelection {
  R01_capability?: {
    domain_lanes?: string;
    domain_status?: string;
    functional_framework?: string;
    tool_framework?: string;
    cognitive_method?: string;
    role_candidate?: string;
    role_state?: string;
    actual_actor_id?: string;
    authority?: string;
    eligibility?: string;
    research_state?: string;
    source_ids?: string;
    research_date?: string;
  };
  R02_ai_mode?: {
    L1?: string;
    L2?: string;
    L3?: string;
    L4?: string;
    L1_evidence?: string;
    L2_evidence?: string;
    L3_evidence?: string;
    L4_evidence?: string;
    mode_grade?: string;
    configured_instance_test?: string;
    research_state?: string;
  };
  R03_resource_policy?: {
    inherited_free_policy_status?: string;
    inherited_free_policy_detail?: string;
    quota_policy?: string;
    quota_unit?: string;
    quota_window?: string;
    pool_scope?: string;
    quota_evidence?: string;
    actual_pool_id?: string;
    account_id?: string;
    remaining?: string;
    reset_at?: string;
    live_checked_at?: string;
    live_capacity_state?: string;
    research_state?: string;
  };
  R04_continuity?: {
    context?: string;
    evidence?: string;
    handoff_compatibility?: string;
    continuity_roundtrip?: string;
  };
  R05_artifact?: {
    artifact?: string;
    evidence?: string;
    artifact_roundtrip?: string;
    artifact_authority?: string;
  };
  R06_automation?: {
    automation?: string;
    evidence?: string;
    runtime_test?: string;
    automation_entitlement?: string;
    execution_receipt?: string;
  };
}

export interface AiEraStandardCard {
  kind?: string;
  a2a_discovery?: AiEraFieldEntry<string | null>;
  ronsho_actor_candidates?: AiEraFieldEntry<string[]>;
  dispatch_eligible?: AiEraFieldEntry<boolean>;
}

export interface AiEraRecord {
  record_key: string;
  index: number;
  name: string;
  provider: string;
  official_url?: string;
  research_status: string;
  flags?: string[];
  fields: Record<string, AiEraFieldEntry>;
  evidence?: unknown;
  standard_card?: AiEraStandardCard;
  cognitive_dna_batch?: string;
  cognitive_dna_status?: string;
  resource_selection?: AiEraResourceSelection;
}

export interface AiEraLane {
  id: string;
  label: string;
  en: string;
  description: string;
}

export interface AiEraPlaybook {
  id: string;
  title: string;
  outcome: string;
  steps: [string, string][];
}

export interface AiEraMeta {
  version: string;
  state: string;
  source_as_of: string;
  lanes: AiEraLane[];
  playbooks: AiEraPlaybook[];
  price_labels: Record<string, string>;
  status_labels: Record<string, string>;
  states: Record<string, string>;
  stats: {
    records: number;
    unique_keys: number;
    source_register_rows: number;
    linked_refs: number;
    generic_tool_rows: number;
    legacy_name_matches: number;
    research_status: Record<string, number>;
    field_states: Record<string, Record<string, number>>;
  };
  resource_selection: {
    batch: string;
    date: string;
    work_id: string;
    research_count: number;
    pending_count: number;
    actual_pools_verified: number;
    source_limit?: string;
  };
}

export interface AiEraArchetype {
  archetype_id: string;
  source_url: string;
  blob_sha: string;
  scope: string;
  gate: string;
  tags: string[];
  fields: Record<string, AiEraFieldEntry>;
}

export interface AiEraActor {
  actor_id: string;
  kind: string;
  platform: string;
  runtime: string;
  registry_status: string;
  registry_health: string;
  recorded_liveness: string;
  liveness_observed_at?: string;
  archetype_candidate?: string;
  product_candidate?: string;
  link_state?: string;
}

export interface AiEraQuotaRecord {
  item_id: string;
  item_name: string;
  device_or_service: string;
  category: string;
  quota_total: number;
  quota_used: number;
  quota_remaining: number;
  unit: string;
  reset_date: string;
  recorded_status: string;
  updated_at: string;
  freshness: string;
}

export interface AiEraResourcePayload {
  meta: {
    work_id: string;
    registration_receipt: string;
    authority: string;
    readback_status: string;
    binding_state?: string;
  };
  archetypes: AiEraArchetype[];
  actors: AiEraActor[];
  quotas: AiEraQuotaRecord[];
  standard: string;
}

export interface AiEraQcPayload {
  state: string;
  source_sha256: string;
  work_id: string;
  actual_ai_calls: number;
  real_b10_dispatch: string;
  tests: { test: string; pass: boolean }[];
  passed: number;
  total: number;
  live_plan: {
    requested: number;
    allocated: number;
    gap: number;
    state: string;
    reason: string[];
    dispatch: boolean;
  };
  fixture_plan: {
    allocation: Record<string, number>;
    allocated: number;
    gap: number;
    verifier_reserved: number;
    mode: string;
    dispatch: boolean;
  };
}

export interface AiEraResearchSource {
  record_key: string;
  name: string;
  source_id: string;
  url: string;
  checked_date?: string;
  scope?: string;
  limit?: string;
}

export interface AiEraQuotaMeter {
  record_key: string;
  name: string;
  plan: string;
  metric: string;
  published_amount: string;
  unit: string;
  window: string;
  kind: string;
  source_ids?: string;
  note?: string;
  account_remaining: string;
  dispatch_usable: string;
}

export interface AiEraResearchPayload {
  sources: AiEraResearchSource[];
  meters: AiEraQuotaMeter[];
  checkpoint: {
    work_id: string;
    receipt: string;
    guard: string;
    actor: string;
    authority: string;
    state: string;
    batch: string;
    records: number;
    researched: number;
    new: number;
    pending: number;
  };
  data_qc: {
    passed: number;
    total: number;
    checks: Record<string, boolean>;
  };
}

export interface AiEraDataset {
  meta: AiEraMeta;
  records: AiEraRecord[];
  resource: AiEraResourcePayload;
  qc: AiEraQcPayload;
  research: AiEraResearchPayload;
}

export interface AiEraAtlasFilters {
  query: string;
  lane: string;
  researchStatus: string;
  priceCode: string;
  resourceState: 'all' | 'researched' | 'pending';
  provider: string;
  localOnly: boolean;
}

export type TacticalMissionType =
  | 'research'
  | 'software'
  | 'operations'
  | 'media'
  | 'business';

export type TacticalBudgetTier = 'zero_free_local' | 'saving' | 'max_quality';

export type TacticalSensitivity = 'local_only' | 'hybrid' | 'cloud_open';

export type TacticalUrgency = 'standard' | 'urgent';

export interface TacticalPlannerConstraints {
  missionType: TacticalMissionType;
  budget: TacticalBudgetTier;
  sensitivity: TacticalSensitivity;
  urgency: TacticalUrgency;
}

export type LocalCapabilityClass = 'LOCAL_CANDIDATE' | 'HYBRID_OR_CLOUD' | 'UNKNOWN';
export type BudgetEvidenceClass =
  | 'FREE_OR_LOCAL'
  | 'TRIAL_OR_CREDITS'
  | 'PAID_OR_SALES'
  | 'UNKNOWN';

export interface TacticalCandidateAssessment {
  record: AiEraRecord;
  localClass: LocalCapabilityClass;
  budgetClass: BudgetEvidenceClass;
  isB05Researched: boolean;
  hasDocumentedQuota: boolean;
  meterCount: number;
  evidenceSummary: string[];
  caveats: string[];
}

export interface TacticalStepRecommendation {
  stepIndex: number;
  stepTitle: string;
  laneId: string;
  laneLabel: string;
  status: 'CANDIDATE_FOUND_HOLD' | 'HOLD_NO_QUALIFIED_CANDIDATE';
  primary: TacticalCandidateAssessment | null;
  backup: TacticalCandidateAssessment | null;
  qualifiedCount: number;
  holdReason?: string;
}

export interface TacticalPlanResult {
  constraints: TacticalPlannerConstraints;
  playbook: AiEraPlaybook;
  overallStatus: 'PLAN_CANDIDATE_HOLD' | 'INCOMPLETE_HOLD';
  totalEvaluated: number;
  passedHardConstraints: number;
  excludedBySensitivity: number;
  excludedByBudget: number;
  stepsCovered: number;
  stepsOnHold: number;
  steps: TacticalStepRecommendation[];
  governanceNotice: string;
}

export interface DispatchSimulationInput {
  mode: 'live' | 'fixture';
  requested: number;
  poolA?: number;
  poolB?: number;
  poolC?: number;
  verifierReserve?: number;
}

export interface DispatchSimulationResult {
  mode: 'VAULT_SNAPSHOT' | 'FIXTURE_ONLY';
  requested: number;
  allocated: number;
  gap: number;
  dispatch: false;
  state: 'HOLD' | 'FIXTURE_SIMULATION_0AI';
  verifierReserved: number;
  allocation: { A: number; B: number; C: number };
  reasons: string[];
  actualAiCalls: 0;
}

export function normalizeSearchText(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

function extractScriptJson<T>(html: string, scriptId: string): T {
  const pattern = new RegExp(
    `<script\\s+[^>]*id=["']${scriptId}["'][^>]*>([\\s\\S]*?)<\\/script>`,
    'i',
  );
  const match = html.match(pattern);
  if (!match || !match[1]) {
    throw new Error(`Không tìm thấy khối dữ liệu "${scriptId}" trong tài liệu AI ERA.`);
  }
  try {
    return JSON.parse(match[1]) as T;
  } catch (err) {
    throw new Error(
      `Lỗi giải mã JSON ở khối "${scriptId}": ${err instanceof Error ? err.message : 'không xác định'}`,
    );
  }
}

export function parseAiEraMatrixHtml(html: string): AiEraDataset {
  const payload = extractScriptJson<{ meta: AiEraMeta; records: AiEraRecord[] }>(
    html,
    'payload',
  );
  const resource = extractScriptJson<AiEraResourcePayload>(html, 'resourcePayload');
  const qc = extractScriptJson<AiEraQcPayload>(html, 'qcPayload');
  const research = extractScriptJson<AiEraResearchPayload>(html, 'researchPayload');

  if (!Array.isArray(payload.records) || payload.records.length === 0) {
    throw new Error('Tài liệu AI ERA không có bản ghi thẻ AI hợp lệ.');
  }

  return {
    meta: payload.meta,
    records: payload.records,
    resource,
    qc,
    research,
  };
}

export function getRecordLanes(record: AiEraRecord): string[] {
  const raw = record.fields?.work_types?.value;
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x)).filter(Boolean);
  }
  const r01 = record.resource_selection?.R01_capability?.domain_lanes;
  if (r01) {
    return r01
      .split(/[;,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function getRecordPriceCode(record: AiEraRecord): string {
  const pm = record.fields?.price_model?.value as AiEraPriceModel | null | undefined;
  if (pm && typeof pm === 'object' && pm.code) {
    return pm.code;
  }
  const r03 = record.resource_selection?.R03_resource_policy?.inherited_free_policy_status;
  if (r03 && r03 !== 'NOT_ASSESSED_IN_BATCH08') {
    return r03;
  }
  return 'UNKNOWN';
}

export function getRecordPriceDetail(record: AiEraRecord): string {
  const pm = record.fields?.price_model?.value as AiEraPriceModel | null | undefined;
  if (pm && typeof pm === 'object' && pm.detail) {
    return pm.detail;
  }
  const r03 = record.resource_selection?.R03_resource_policy;
  if (r03?.inherited_free_policy_detail && r03.inherited_free_policy_detail !== 'NOT_ASSESSED_IN_BATCH08') {
    return r03.inherited_free_policy_detail;
  }
  if (r03?.quota_policy && r03.quota_policy !== 'UNKNOWN') {
    return r03.quota_policy;
  }
  return 'Chưa xác minh chính sách giá công khai (UNKNOWN)';
}

export function isRecordB05Researched(record: AiEraRecord): boolean {
  const st = record.resource_selection?.R01_capability?.research_state;
  return Boolean(st && st !== 'PENDING_RESEARCH' && st !== 'UNKNOWN');
}

const EXPLICIT_CLOUD_ONLY_NAMES =
  /\b(v0|sitegpt|github copilot|copilot|chatgpt|claude|perplexity|cursor|windsurf|codex|lovable|bolt\.new|replit|midjourney|runway|suno|udio|heygen|synthesia|elevenlabs|jasper|copy\.ai|notion ai|canva|gamma|tome|devin|manus)\b/i;

const EXPLICIT_LOCAL_RUNTIME_SIGNAL =
  /(ollama|local agent runtime|gateway \/ local|self-host|self host|on-prem|local compute|local model|local llm|llama\.cpp|lm studio|vllm|open webui|anythingllm|localai|gpt4all|librechat|comfyui|stable diffusion|fooocus|\bjan\b|\baider\b|\bgoose\b|\bopenclaw\b|\bhermes agent\b|\bcline\b|\broomote\b|\bdify\b|\blangflow\b|\bflowise\b|\bn8n\b)/i;

export function classifyLocalCapability(record: AiEraRecord): LocalCapabilityClass {
  const name = String(record.name || '');
  const runtimeEnv = String(record.fields?.runtime_environment?.value || '');
  const summary = String(record.fields?.product_summary?.value || '');
  const r03Policy = String(record.resource_selection?.R03_resource_policy?.quota_policy || '');

  if (EXPLICIT_CLOUD_ONLY_NAMES.test(name)) {
    return 'HYBRID_OR_CLOUD';
  }

  const strictLocalHaystack = `${name} ${runtimeEnv} ${summary} ${r03Policy}`;
  if (EXPLICIT_LOCAL_RUNTIME_SIGNAL.test(strictLocalHaystack)) {
    return 'LOCAL_CANDIDATE';
  }

  const cloudCheck = `${runtimeEnv} ${summary} ${r03Policy}`.toLowerCase();
  if (/(cloud|saas|web|browser|api|hosted|subscription|credit)/.test(cloudCheck)) {
    return 'HYBRID_OR_CLOUD';
  }
  return 'UNKNOWN';
}

export function classifyBudgetTier(record: AiEraRecord): BudgetEvidenceClass {
  const priceCode = getRecordPriceCode(record);
  const detail = getRecordPriceDetail(record).toLowerCase();
  const r03Policy = String(record.resource_selection?.R03_resource_policy?.quota_policy || '').toLowerCase();
  const combined = `${detail} ${r03Policy}`;

  if (
    priceCode === 'FREE_TIER' ||
    /(free tier|free plan|\$0|miễn phí|open-source|open source|local compute|self-host|apache|mit license|byok|local llm)/.test(
      combined,
    ) ||
    classifyLocalCapability(record) === 'LOCAL_CANDIDATE'
  ) {
    return 'FREE_OR_LOCAL';
  }
  if (priceCode === 'FREE_CREDITS' || priceCode === 'FREE_TRIAL' || /(credit|trial|sandbox|dùng thử)/.test(combined)) {
    return 'TRIAL_OR_CREDITS';
  }
  if (
    priceCode === 'DEMO_OR_CONTACT_SALES' ||
    /(enterprise|contact sales|liên hệ bán hàng|paid only|subscription only)/.test(combined)
  ) {
    return 'PAID_OR_SALES';
  }
  return 'UNKNOWN';
}

export function filterAiEraRecords(
  records: AiEraRecord[],
  filters: AiEraAtlasFilters,
): AiEraRecord[] {
  const q = normalizeSearchText(filters.query);
  const providerQ = normalizeSearchText(filters.provider);

  return records.filter((rec) => {
    if (filters.lane && filters.lane !== 'all') {
      const lanes = getRecordLanes(rec);
      if (!lanes.includes(filters.lane)) return false;
    }
    if (filters.researchStatus && filters.researchStatus !== 'all') {
      if (rec.research_status !== filters.researchStatus) return false;
    }
    if (filters.priceCode && filters.priceCode !== 'all') {
      if (getRecordPriceCode(rec) !== filters.priceCode) return false;
    }
    if (filters.resourceState === 'researched' && !isRecordB05Researched(rec)) {
      return false;
    }
    if (filters.resourceState === 'pending' && isRecordB05Researched(rec)) {
      return false;
    }
    if (providerQ && providerQ !== 'all') {
      if (normalizeSearchText(rec.provider) !== providerQ) return false;
    }
    if (filters.localOnly && classifyLocalCapability(rec) !== 'LOCAL_CANDIDATE') {
      return false;
    }
    if (q) {
      const summary = String(rec.fields?.product_summary?.value || '');
      const r01 = rec.resource_selection?.R01_capability?.functional_framework || '';
      const haystack = normalizeSearchText(
        `${rec.name} ${rec.provider} ${rec.record_key} ${summary} ${r01} ${getRecordLanes(rec).join(' ')}`,
      );
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function buildMetersCountMap(meters: AiEraQuotaMeter[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of meters) {
    map.set(m.record_key, (map.get(m.record_key) || 0) + 1);
  }
  return map;
}

function assessCandidate(
  record: AiEraRecord,
  metersByKey: Map<string, number>,
): TacticalCandidateAssessment {
  const localClass = classifyLocalCapability(record);
  const budgetClass = classifyBudgetTier(record);
  const isB05Researched = isRecordB05Researched(record);
  const meterCount = metersByKey.get(record.record_key) || 0;
  const r03 = record.resource_selection?.R03_resource_policy;
  const hasDocumentedQuota =
    meterCount > 0 ||
    record.fields?.quota_model?.state === 'DOCUMENTED' ||
    r03?.quota_evidence === 'DOCUMENTED_EXTRACT';

  const evidenceSummary: string[] = [];
  if (isB05Researched) {
    evidenceSummary.push('B05: Trích xuất tài liệu chính chủ (chưa test runtime)');
  } else {
    evidenceSummary.push('B05: Chờ nghiên cứu sâu (PENDING_RESEARCH)');
  }
  if (localClass === 'LOCAL_CANDIDATE') {
    evidenceSummary.push('Có dấu hiệu chạy Local/CLI/Self-host trong hồ sơ');
  }
  if (budgetClass === 'FREE_OR_LOCAL') {
    evidenceSummary.push('Ghi nhận gói miễn phí hoặc chạy tài nguyên cục bộ');
  } else if (budgetClass === 'TRIAL_OR_CREDITS') {
    evidenceSummary.push('Ghi nhận credit / dùng thử có giới hạn');
  }
  if (meterCount > 0) {
    evidenceSummary.push(`Có ${meterCount} đồng hồ hạn mức công bố (chưa có số dư thực)`);
  }

  const caveats: string[] = [
    'Cờ HOLD: chưa kết nối tài khoản thật & chưa xác minh runtime (NOT_RUN)',
    'Hạn mức còn lại thực tế: UNKNOWN (chỉ đọc hồ sơ)',
  ];
  if (budgetClass === 'UNKNOWN') {
    caveats.push('Chính sách giá chưa có xác nhận công khai đủ rõ');
  }

  return {
    record,
    localClass,
    budgetClass,
    isB05Researched,
    hasDocumentedQuota,
    meterCount,
    evidenceSummary,
    caveats,
  };
}

function compareCandidatesDeterministically(
  a: TacticalCandidateAssessment,
  b: TacticalCandidateAssessment,
  constraints: TacticalPlannerConstraints,
): number {
  // Pure deterministic evidence-completeness ordering (NO invented numeric AI scores)
  // 1. Prefer B05 researched over pending
  if (a.isB05Researched !== b.isB05Researched) {
    return a.isB05Researched ? -1 : 1;
  }
  // 2. If urgent, prefer cards with documented quota / meters & clear CLI/IDE/API surface
  if (constraints.urgency === 'urgent') {
    if (a.hasDocumentedQuota !== b.hasDocumentedQuota) {
      return a.hasDocumentedQuota ? -1 : 1;
    }
    if (a.meterCount !== b.meterCount) {
      return b.meterCount - a.meterCount;
    }
  }
  // 3. If sensitivity is local_only or budget is zero_free_local, prefer explicit LOCAL_CANDIDATE & FREE_OR_LOCAL
  if (constraints.sensitivity === 'local_only' || constraints.budget === 'zero_free_local') {
    const aFree = a.budgetClass === 'FREE_OR_LOCAL' ? 1 : 0;
    const bFree = b.budgetClass === 'FREE_OR_LOCAL' ? 1 : 0;
    if (aFree !== bFree) return bFree - aFree;
  }
  // 4. Prefer richer document status (GATE01_DOC_REUSED > DOC_ENRICHED > DOC_PARTIAL)
  const rankStatus = (st: string) =>
    st === 'GATE01_DOC_REUSED' ? 3 : st === 'DOC_ENRICHED' ? 2 : 1;
  const diffStatus = rankStatus(b.record.research_status) - rankStatus(a.record.research_status);
  if (diffStatus !== 0) return diffStatus;

  // 5. Prefer documented quota policy when quality/clarity matters
  if (a.hasDocumentedQuota !== b.hasDocumentedQuota) {
    return a.hasDocumentedQuota ? -1 : 1;
  }

  // 6. Stable tie-break by original census index
  return a.record.index - b.record.index;
}

export function runTacticalAutoPlanner(
  dataset: AiEraDataset,
  constraints: TacticalPlannerConstraints,
): TacticalPlanResult {
  const playbook =
    dataset.meta.playbooks.find((p) => p.id === constraints.missionType) ||
    dataset.meta.playbooks[0];

  const laneLabelMap = new Map(dataset.meta.lanes.map((l) => [l.id, l.label]));
  const metersByKey = buildMetersCountMap(dataset.research.meters);

  let excludedBySensitivity = 0;
  let excludedByBudget = 0;
  const hardQualified: TacticalCandidateAssessment[] = [];

  for (const record of dataset.records) {
    const assessment = assessCandidate(record, metersByKey);

    // Hard Filter 1: Data Sensitivity
    if (constraints.sensitivity === 'local_only' && assessment.localClass !== 'LOCAL_CANDIDATE') {
      excludedBySensitivity += 1;
      continue;
    }

    // Hard Filter 2: Budget
    if (constraints.budget === 'zero_free_local') {
      if (assessment.budgetClass !== 'FREE_OR_LOCAL') {
        excludedByBudget += 1;
        continue;
      }
    } else if (constraints.budget === 'saving') {
      if (assessment.budgetClass === 'PAID_OR_SALES') {
        excludedByBudget += 1;
        continue;
      }
    }

    hardQualified.push(assessment);
  }

  const usedPrimaryKeys = new Set<string>();
  const steps: TacticalStepRecommendation[] = playbook.steps.map(([stepTitle, laneId], idx) => {
    const laneLabel = laneLabelMap.get(laneId) || laneId;
    const laneMatches = hardQualified
      .filter((c) => getRecordLanes(c.record).includes(laneId))
      .sort((a, b) => compareCandidatesDeterministically(a, b, constraints));

    if (laneMatches.length === 0) {
      return {
        stepIndex: idx + 1,
        stepTitle,
        laneId,
        laneLabel,
        status: 'HOLD_NO_QUALIFIED_CANDIDATE',
        primary: null,
        backup: null,
        qualifiedCount: 0,
        holdReason: `Không có thẻ nào trong 406 hồ sơ đạt đồng thời ràng buộc ${
          constraints.sensitivity === 'local_only' ? 'Nội bộ tuyệt đối (Local/Ollama)' : 'Độ nhạy dữ liệu'
        } và Ngân sách cho chuyên môn "${laneLabel}". Hệ thống giữ cờ HOLD, không tự bịa lựa chọn.`,
      };
    }

    const primary =
      laneMatches.find((c) => !usedPrimaryKeys.has(c.record.record_key)) || laneMatches[0];
    usedPrimaryKeys.add(primary.record.record_key);
    const backup =
      laneMatches.find((c) => c.record.record_key !== primary.record.record_key) || null;

    return {
      stepIndex: idx + 1,
      stepTitle,
      laneId,
      laneLabel,
      status: 'CANDIDATE_FOUND_HOLD',
      primary,
      backup,
      qualifiedCount: laneMatches.length,
    };
  });

  const stepsCovered = steps.filter((s) => s.primary !== null).length;
  const stepsOnHold = steps.length - stepsCovered;

  return {
    constraints,
    playbook,
    overallStatus: stepsOnHold === 0 ? 'PLAN_CANDIDATE_HOLD' : 'INCOMPLETE_HOLD',
    totalEvaluated: dataset.records.length,
    passedHardConstraints: hardQualified.length,
    excludedBySensitivity,
    excludedByBudget,
    stepsCovered,
    stepsOnHold,
    steps,
    governanceNotice:
      'Kỷ luật chỉ-đọc (GP-02/GP-07): Gợi ý đội hình được lọc trực tiếp từ 406 hồ sơ tĩnh, không chấm điểm ảo, không tự nối tài khoản thật và giữ nguyên cờ HOLD chờ kiểm tra thực tế.',
  };
}

export function simulateTacticalDispatch(
  input: DispatchSimulationInput,
  liveReasons?: string[],
): DispatchSimulationResult {
  const requested = Math.max(0, Math.floor(Number.isFinite(input.requested) ? input.requested : 0));

  if (input.mode === 'live') {
    return {
      mode: 'VAULT_SNAPSHOT',
      requested,
      allocated: 0,
      gap: requested,
      dispatch: false,
      state: 'HOLD',
      verifierReserved: 0,
      allocation: { A: 0, B: 0, C: 0 },
      reasons: liveReasons && liveReasons.length > 0
        ? liveReasons
        : [
            'READ_ONLY authority',
            'Chưa có xác minh entitlement và liên kết quota/pool thực tế',
            'Chưa có xác minh actor runtime/lease',
            'Chưa thiết lập điều phối B10 ngoài sandbox',
          ],
      actualAiCalls: 0,
    };
  }

  const capA = Math.max(0, Math.floor(input.poolA ?? 20));
  const capB = Math.max(0, Math.floor(input.poolB ?? 0));
  const capC = Math.max(0, Math.floor(input.poolC ?? 20));
  const verifierReserved = Math.max(0, Math.floor(input.verifierReserve ?? 40));

  let rem = requested;
  const allocA = Math.min(rem, capA);
  rem -= allocA;
  const allocB = Math.min(rem, capB);
  rem -= allocB;
  const allocC = Math.min(rem, capC);
  rem -= allocC;

  const allocated = allocA + allocB + allocC;
  return {
    mode: 'FIXTURE_ONLY',
    requested,
    allocated,
    gap: rem,
    dispatch: false,
    state: 'FIXTURE_SIMULATION_0AI',
    verifierReserved,
    allocation: { A: allocA, B: allocB, C: allocC },
    reasons: [
      'Chế độ mô phỏng 0-AI (FIXTURE_ONLY): không gọi mô hình thật, không ghi tài khoản.',
      `Dự trữ riêng cho Verifier độc lập: ${verifierReserved} đơn vị (không dùng cho worker).`,
    ],
    actualAiCalls: 0,
  };
}

export function formatTacticalPlanForChat(plan: TacticalPlanResult): string {
  const lines: string[] = [
    `[AI ERA · Live Tactical Plane — READ-ONLY / HOLD]`,
    `Nhiệm vụ: ${plan.playbook.title} (${plan.playbook.outcome})`,
    `Ràng buộc: Ngân sách=${plan.constraints.budget} · Độ nhạy=${plan.constraints.sensitivity} · Độ gấp=${plan.constraints.urgency}`,
    `Kết quả lọc cứng trên ${plan.totalEvaluated} thẻ: ${plan.passedHardConstraints} đạt ràng buộc (loại ${plan.excludedBySensitivity} do độ nhạy, loại ${plan.excludedByBudget} do ngân sách).`,
    '',
    'Đội hình 4 bước đề xuất (chờ kiểm chứng thực tế):',
  ];

  for (const step of plan.steps) {
    if (step.primary) {
      const backupLabel = step.backup ? ` | Dự phòng: ${step.backup.record.name}` : '';
      lines.push(
        `${step.stepIndex}. ${step.stepTitle} [${step.laneLabel}]: ${step.primary.record.name} (${step.primary.record.provider})${backupLabel} — trạng thái: HOLD`,
      );
    } else {
      lines.push(
        `${step.stepIndex}. ${step.stepTitle} [${step.laneLabel}]: HOLD — Chưa có thẻ đạt ràng buộc cứng`,
      );
    }
  }

  lines.push('', plan.governanceNotice);
  return lines.join('\n');
}
