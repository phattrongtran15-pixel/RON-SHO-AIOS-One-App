import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenClawRouteRequest,
  createA2ATaskEnvelope,
  createStarterA2AAgentCards,
  orchestrateMultiAgentGoal,
  validateA2AAgentCard,
  validateCrossVerifySeparation,
} from './multiAgentA2A';

test('validateCrossVerifySeparation enforces Builder != Verifier per GP-07', () => {
  const bad = validateCrossVerifySeparation('agent_builder_code', 'agent_builder_code');
  assert.equal(bad.ok, false);
  assert.match(bad.error || '', /GP-07/);

  const good = validateCrossVerifySeparation('agent_builder_code', 'agent_verifier_gp07');
  assert.equal(good.ok, true);
});

test('orchestrateMultiAgentGoal generates plans across all 4 modes with Builder != Verifier', () => {
  const cards = createStarterA2AAgentCards();
  for (const mode of [
    'sequential_pipeline',
    'parallel_swarm',
    'hierarchical_foreman',
    'cross_verify_gp07',
  ] as const) {
    const res = orchestrateMultiAgentGoal({
      goal: 'Kiểm thử phát hành bản V5.2 Ultimate',
      mode,
      cards,
      artifactRefs: ['art_kpi_dashboard_dec'],
      now: 1700000000000,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.notEqual(res.plan.builderAgentId, res.plan.verifierAgentId);
      assert.ok(res.plan.lanes.length >= 2);
      assert.equal(res.plan.crossVerifyEnforced, true);
    }
  }
});

test('validateA2AAgentCard and buildOpenClawRouteRequest block GP-09 secrets in endpoint', () => {
  const unsafe = validateA2AAgentCard({
    id: 'bad_node',
    name: 'Bad Node',
    role: 'external_router',
    capabilities: ['route'],
    endpoint: 'https://openclaw.tailnet.ts.net/a2a?token=supersecret',
    channel: 'openclaw_tailscale',
    authScope: 'a2a',
    status: 'standby',
  });
  assert.equal(unsafe.ok, false);

  const cards = createStarterA2AAgentCards();
  const openclaw = cards.find((c) => c.channel === 'openclaw_tailscale')!;
  const env = createA2ATaskEnvelope({
    taskId: 't_101',
    fromAgent: 'agent_foreman_ronsho',
    toAgent: openclaw.id,
    intent: 'Dispatch remote build audit',
    payload: { branch: 'main' },
    verificationOracle: 'tsc_zero_errors',
  });
  const req = buildOpenClawRouteRequest(openclaw, env);
  assert.equal(req.ok, true);
  if (req.ok) {
    assert.equal(req.targetUrl, 'https://openclaw.tailnet.ts.net/a2a/v1/tasks');
    assert.match(req.bodyJson, /ronsho_a2a_v1/);
  }
});
