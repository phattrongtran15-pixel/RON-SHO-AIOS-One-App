export type A2AChannel = 'internal' | 'bridge_pc' | 'openclaw_tailscale';
export type A2AAgentStatus = 'online' | 'standby' | 'requires_bridge' | 'offline';
export type A2ATaskStatus =
  | 'queued'
  | 'dispatched'
  | 'running'
  | 'awaiting_verify'
  | 'verified'
  | 'rejected'
  | 'failed';

export type SwarmOrchestrationMode =
  | 'sequential_pipeline'
  | 'parallel_swarm'
  | 'hierarchical_foreman'
  | 'cross_verify_gp07';

export interface A2AAgentCard {
  id: string;
  name: string;
  role: 'architect' | 'builder' | 'verifier' | 'bridge_executor' | 'external_router';
  capabilities: string[];
  endpoint: string;
  channel: A2AChannel;
  authScope: string;
  status: A2AAgentStatus;
}

export interface A2ATaskEnvelope {
  taskId: string;
  fromAgent: string;
  toAgent: string;
  intent: string;
  payload: Record<string, unknown>;
  artifactRefs: string[];
  verificationOracle: string;
  status: A2ATaskStatus;
  builderAgentId?: string;
  verifierAgentId?: string;
  resultSummary?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SwarmSubagentLane {
  laneId: string;
  agentId: string;
  agentName: string;
  role: 'foreman' | 'builder' | 'verifier' | 'specialist';
  isolatedContextScope: string;
  envelope: A2ATaskEnvelope;
}

export interface SwarmOrchestrationPlan {
  planId: string;
  goal: string;
  mode: SwarmOrchestrationMode;
  crossVerifyEnforced: boolean;
  builderAgentId: string;
  verifierAgentId: string;
  lanes: SwarmSubagentLane[];
  createdAt: number;
}

export const SWARM_MODE_METADATA: Readonly<
  Record<SwarmOrchestrationMode, { id: SwarmOrchestrationMode; labelVi: string; summary: string }>
> = {
  sequential_pipeline: {
    id: 'sequential_pipeline',
    labelVi: 'Sequential Pipeline',
    summary: 'Chạy tuần tự từng bước, đầu ra Agent trước làm ngữ cảnh đầu vào Agent sau.',
  },
  parallel_swarm: {
    id: 'parallel_swarm',
    labelVi: 'Parallel Swarm',
    summary: 'Tách mục tiêu lớn thành nhiều Subagent chạy song song trong ngữ cảnh cô lập.',
  },
  hierarchical_foreman: {
    id: 'hierarchical_foreman',
    labelVi: 'Hierarchical Foreman',
    summary: 'Foreman phân rã việc, giao xuống các Subagent chuyên môn và tổng hợp kết quả.',
  },
  cross_verify_gp07: {
    id: 'cross_verify_gp07',
    labelVi: 'Cross-Verify GP-07 (Builder ≠ Verifier)',
    summary: 'Bắt buộc tách biệt Agent thực thi (Builder) và Agent phản biện/kiểm chứng độc lập (Verifier).',
  },
};

export function createStarterA2AAgentCards(): A2AAgentCard[] {
  return [
    {
      id: 'agent_foreman_ronsho',
      name: 'Foreman Điều phối RON-SHO',
      role: 'architect',
      capabilities: ['decompose_goal', 'swarm_dispatch', 'handoff_merge'],
      endpoint: 'internal://ronsho/foreman',
      channel: 'internal',
      authScope: 'workspace:read_plan',
      status: 'online',
    },
    {
      id: 'agent_builder_code',
      name: 'Builder Kỹ thuật & Mã nguồn',
      role: 'builder',
      capabilities: ['code_patch', 'artifact_build', 'test_fix_loop'],
      endpoint: 'internal://ronsho/builder',
      channel: 'internal',
      authScope: 'workspace:write_draft',
      status: 'online',
    },
    {
      id: 'agent_verifier_gp07',
      name: 'Verifier Phản biện GP-07',
      role: 'verifier',
      capabilities: ['gp07_audit', 'oracle_verify', 'gdpl_scan'],
      endpoint: 'internal://ronsho/verifier-gp07',
      channel: 'internal',
      authScope: 'audit:verify_only',
      status: 'online',
    },
    {
      id: 'agent_bridge_pc_node',
      name: 'RON-SHO Bridge PC Executor',
      role: 'bridge_executor',
      capabilities: ['local_shell_sandbox', 'git_worktree', 'chrome_cdp_session'],
      endpoint: 'http://localhost:8080/api/v2/a2a/dispatch',
      channel: 'bridge_pc',
      authScope: 'bridge:hmac_receipt',
      status: 'requires_bridge',
    },
    {
      id: 'agent_openclaw_tailscale',
      name: 'OpenClaw Remote Router (Tailscale)',
      role: 'external_router',
      capabilities: ['a2a_remote_routing', 'cross_device_handoff', 'tailscale_mesh'],
      endpoint: 'https://openclaw.tailnet.ts.net/a2a/v1/tasks',
      channel: 'openclaw_tailscale',
      authScope: 'a2a:bearer_session_only',
      status: 'standby',
    },
  ];
}

export function validateA2AAgentCard(card: Partial<A2AAgentCard>): { ok: boolean; error?: string } {
  if (!card.id?.trim() || !card.name?.trim()) {
    return { ok: false, error: 'A2AAgentCard yêu cầu đầy đủ id và name.' };
  }
  if (!Array.isArray(card.capabilities) || card.capabilities.length === 0) {
    return { ok: false, error: 'A2AAgentCard cần ít nhất 1 năng lực (capabilities).' };
  }
  const ep = (card.endpoint || '').trim();
  if (!ep) {
    return { ok: false, error: 'Thiếu endpoint/channel cho A2AAgentCard.' };
  }
  // Security GP-09: never embed tokens or passwords in endpoint URLs
  if (/[?&](token|secret|api_key|apikey|password)=/i.test(ep) || /^https?:\/\/[^/@]+:[^/@]+@/i.test(ep)) {
    return {
      ok: false,
      error: 'Vi phạm GP-09: không được nhúng token hoặc mật khẩu trực tiếp trong endpoint A2A.',
    };
  }
  return { ok: true };
}

/**
 * GP-07 Mandatory Cross-Verification Separation Guard: Builder MUST NOT equal Verifier.
 */
export function validateCrossVerifySeparation(
  builderAgentId: string,
  verifierAgentId: string,
): { ok: boolean; error?: string } {
  const b = (builderAgentId || '').trim();
  const v = (verifierAgentId || '').trim();
  if (!b || !v) {
    return { ok: false, error: 'Cần chỉ định rõ cả Builder Agent và Verifier Agent.' };
  }
  if (b === v) {
    return {
      ok: false,
      error: 'Vi phạm luật GP-07: Agent Builder không được tự đóng vai Verifier kiểm chứng chính mình.',
    };
  }
  return { ok: true };
}

export function createA2ATaskEnvelope(params: {
  taskId: string;
  fromAgent: string;
  toAgent: string;
  intent: string;
  payload: Record<string, unknown>;
  artifactRefs?: string[];
  verificationOracle: string;
  builderAgentId?: string;
  verifierAgentId?: string;
  now?: number;
}): A2ATaskEnvelope {
  const ts = params.now ?? Date.now();
  return {
    taskId: params.taskId,
    fromAgent: params.fromAgent.trim(),
    toAgent: params.toAgent.trim(),
    intent: params.intent.trim(),
    payload: params.payload,
    artifactRefs: params.artifactRefs ?? [],
    verificationOracle: params.verificationOracle.trim() || 'gp07_machine_check',
    status: 'queued',
    builderAgentId: params.builderAgentId,
    verifierAgentId: params.verifierAgentId,
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * Builds a multi-agent orchestration plan across 4 modes (Sequential, Parallel Swarm, Foreman, Cross-Verify GP-07).
 * Always enforces Builder != Verifier separation on Cross-Verify mode and populates isolated context scopes.
 */
export function orchestrateMultiAgentGoal(params: {
  goal: string;
  mode: SwarmOrchestrationMode;
  cards: A2AAgentCard[];
  artifactRefs?: string[];
  now?: number;
}): { ok: true; plan: SwarmOrchestrationPlan } | { ok: false; error: string } {
  const goal = (params.goal || '').trim();
  if (!goal) {
    return { ok: false, error: 'Vui lòng nhập mục tiêu cần điều phối đa tác nhân.' };
  }
  const now = params.now ?? Date.now();
  const foreman =
    params.cards.find((c) => c.role === 'architect') ?? params.cards[0];
  const builder =
    params.cards.find((c) => c.role === 'builder') ??
    params.cards.find((c) => c.id !== foreman?.id) ??
    foreman;
  const verifier =
    params.cards.find((c) => c.role === 'verifier' && c.id !== builder?.id) ??
    params.cards.find((c) => c.id !== builder?.id);
  const bridgeExec = params.cards.find((c) => c.role === 'bridge_executor');
  const openclaw = params.cards.find((c) => c.role === 'external_router');

  if (!foreman || !builder || !verifier) {
    return {
      ok: false,
      error: 'Cần tối thiểu 2 Agent tách biệt (Builder và Verifier) trong danh bạ A2A.',
    };
  }

  const sep = validateCrossVerifySeparation(builder.id, verifier.id);
  if (!sep.ok) {
    return { ok: false, error: sep.error || 'Lỗi tách biệt Builder ≠ Verifier.' };
  }

  const refs = params.artifactRefs ?? [];
  const planId = `swarm_${now.toString(36)}`;
  const lanes: SwarmSubagentLane[] = [];

  if (params.mode === 'sequential_pipeline') {
    lanes.push(
      {
        laneId: `${planId}_l1`,
        agentId: foreman.id,
        agentName: foreman.name,
        role: 'foreman',
        isolatedContextScope: 'stage_1:spec_decompose',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_t1`,
          fromAgent: 'owner',
          toAgent: foreman.id,
          intent: `Bước 1/3 · Phân rã đặc tả: ${goal}`,
          payload: { stage: 1, goal, mode: params.mode },
          artifactRefs: refs,
          verificationOracle: 'spec_completeness_check',
          now,
        }),
      },
      {
        laneId: `${planId}_l2`,
        agentId: builder.id,
        agentName: builder.name,
        role: 'builder',
        isolatedContextScope: 'stage_2:isolated_build',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_t2`,
          fromAgent: foreman.id,
          toAgent: builder.id,
          intent: `Bước 2/3 · Thực thi & tạo đầu ra: ${goal}`,
          payload: { stage: 2, goal, dependsOn: `${planId}_t1` },
          artifactRefs: refs,
          verificationOracle: 'tsc_and_unit_tests_pass',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + 1,
        }),
      },
      {
        laneId: `${planId}_l3`,
        agentId: verifier.id,
        agentName: verifier.name,
        role: 'verifier',
        isolatedContextScope: 'stage_3:independent_gp07_verify',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_t3`,
          fromAgent: builder.id,
          toAgent: verifier.id,
          intent: `Bước 3/3 · Kiểm chứng độc lập GP-07: ${goal}`,
          payload: { stage: 3, goal, dependsOn: `${planId}_t2` },
          artifactRefs: refs,
          verificationOracle: 'gp07_independent_oracle',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + 2,
        }),
      },
    );
  } else if (params.mode === 'parallel_swarm') {
    const workers = [builder, bridgeExec || foreman, openclaw || verifier].filter(Boolean);
    workers.forEach((agent, idx) => {
      lanes.push({
        laneId: `${planId}_p${idx + 1}`,
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role === 'verifier' ? 'verifier' : 'specialist',
        isolatedContextScope: `parallel_worktree_${idx + 1}`,
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_pt${idx + 1}`,
          fromAgent: foreman.id,
          toAgent: agent.id,
          intent: `Nhánh song song #${idx + 1} (${agent.capabilities[0]}): ${goal}`,
          payload: { parallelBranch: idx + 1, goal, channel: agent.channel },
          artifactRefs: refs,
          verificationOracle: 'branch_isolated_oracle',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + idx,
        }),
      });
    });
  } else if (params.mode === 'hierarchical_foreman') {
    lanes.push(
      {
        laneId: `${planId}_f0`,
        agentId: foreman.id,
        agentName: foreman.name,
        role: 'foreman',
        isolatedContextScope: 'foreman_root_orchestrator',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_ft0`,
          fromAgent: 'owner',
          toAgent: foreman.id,
          intent: `Foreman phân rã & giám sát tổng thể: ${goal}`,
          payload: { role: 'foreman', goal },
          artifactRefs: refs,
          verificationOracle: 'foreman_merge_oracle',
          now,
        }),
      },
      {
        laneId: `${planId}_f1`,
        agentId: builder.id,
        agentName: builder.name,
        role: 'builder',
        isolatedContextScope: 'worker_builder_sandbox',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_ft1`,
          fromAgent: foreman.id,
          toAgent: builder.id,
          intent: `Subagent Builder thực thi hạng mục chính: ${goal}`,
          payload: { parentTaskId: `${planId}_ft0`, goal },
          artifactRefs: refs,
          verificationOracle: 'build_and_diff_clean',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + 1,
        }),
      },
      {
        laneId: `${planId}_f2`,
        agentId: verifier.id,
        agentName: verifier.name,
        role: 'verifier',
        isolatedContextScope: 'worker_verifier_readonly',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_ft2`,
          fromAgent: foreman.id,
          toAgent: verifier.id,
          intent: `Subagent Verifier phản biện & nghiệm thu: ${goal}`,
          payload: { parentTaskId: `${planId}_ft0`, auditTarget: `${planId}_ft1` },
          artifactRefs: refs,
          verificationOracle: 'gp07_cross_verify_pass',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + 2,
        }),
      },
    );
  } else {
    // cross_verify_gp07 (strict Builder != Verifier enforcement)
    lanes.push(
      {
        laneId: `${planId}_cv_build`,
        agentId: builder.id,
        agentName: builder.name,
        role: 'builder',
        isolatedContextScope: 'gp07_builder_isolated',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_build`,
          fromAgent: foreman.id,
          toAgent: builder.id,
          intent: `[BUILDER] Thực thi và nộp bằng chứng cho: ${goal}`,
          payload: { phase: 'build', goal, strictlySeparatedFrom: verifier.id },
          artifactRefs: refs,
          verificationOracle: 'artifact_and_test_evidence',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now,
        }),
      },
      {
        laneId: `${planId}_cv_verify`,
        agentId: verifier.id,
        agentName: verifier.name,
        role: 'verifier',
        isolatedContextScope: 'gp07_verifier_blind_audit',
        envelope: createA2ATaskEnvelope({
          taskId: `${planId}_verify`,
          fromAgent: builder.id,
          toAgent: verifier.id,
          intent: `[VERIFIER GP-07] Kiểm chứng chéo độc lập (Builder ≠ Verifier): ${goal}`,
          payload: { phase: 'cross_verify', builderAgentId: builder.id, goal },
          artifactRefs: refs,
          verificationOracle: 'gp07_zero_defect_signoff',
          builderAgentId: builder.id,
          verifierAgentId: verifier.id,
          now: now + 1,
        }),
      },
    );
  }

  return {
    ok: true,
    plan: {
      planId,
      goal,
      mode: params.mode,
      crossVerifyEnforced: true,
      builderAgentId: builder.id,
      verifierAgentId: verifier.id,
      lanes,
      createdAt: now,
    },
  };
}

/**
 * Prepares a safe A2A HTTP dispatch descriptor for Bridge PC or OpenClaw (Tailscale).
 * Strips credentials/query parameters per GP-09.
 */
export function buildOpenClawRouteRequest(
  card: A2AAgentCard,
  envelope: A2ATaskEnvelope,
): { ok: true; targetUrl: string; bodyJson: string } | { ok: false; error: string } {
  const cardCheck = validateA2AAgentCard(card);
  if (!cardCheck.ok) {
    return { ok: false, error: cardCheck.error || 'AgentCard không hợp lệ.' };
  }
  if (card.channel === 'internal') {
    return { ok: false, error: 'Agent nội bộ chạy trực tiếp trong ứng dụng, không cần định tuyến HTTP.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(card.endpoint);
  } catch {
    return { ok: false, error: 'Endpoint định tuyến A2A không phải URL hợp lệ.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Chỉ hỗ trợ http:// hoặc https:// cho định tuyến A2A.' };
  }
  // Safe sanitized URL (origin + pathname only, no query/hash secrets)
  const targetUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  return {
    ok: true,
    targetUrl,
    bodyJson: JSON.stringify({
      protocol: 'ronsho_a2a_v1',
      targetAgentId: card.id,
      channel: card.channel,
      envelope,
    }),
  };
}
