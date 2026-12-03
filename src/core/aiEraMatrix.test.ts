import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyBudgetTier,
  classifyLocalCapability,
  filterAiEraRecords,
  formatTacticalPlanForChat,
  parseAiEraMatrixHtml,
  runTacticalAutoPlanner,
  simulateTacticalDispatch,
} from './aiEraMatrix';

const REAL_HTML_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/AI_ERA_Agent_Card_Resource_Matrix_B05_6a906fc1.html',
);

const realHtml = fs.readFileSync(REAL_HTML_PATH, 'utf8');
const dataset = parseAiEraMatrixHtml(realHtml);

test('parseAiEraMatrixHtml extracts all 406 records and B05 resource/QC payloads accurately', () => {
  assert.equal(dataset.records.length, 406);
  assert.equal(dataset.meta.playbooks.length, 5);
  assert.equal(dataset.meta.lanes.length, 15);
  assert.equal(dataset.meta.resource_selection.batch, 'B05');
  assert.equal(dataset.meta.resource_selection.research_count, 250);
  assert.equal(dataset.meta.resource_selection.pending_count, 156);
  assert.equal(dataset.meta.resource_selection.actual_pools_verified, 0);
  assert.equal(dataset.resource.archetypes.length, 5);
  assert.equal(dataset.resource.actors.length, 31);
  assert.equal(dataset.resource.quotas.length, 6);
  assert.equal(dataset.research.meters.length, 106);
  assert.equal(dataset.research.sources.length, 446);
  assert.equal(dataset.qc.passed, 15);
  assert.equal(dataset.qc.actual_ai_calls, 0);
});

test('parseAiEraMatrixHtml throws clear error when required payload block is missing', () => {
  assert.throws(() => parseAiEraMatrixHtml('<html><body>no payload</body></html>'), /payload/i);
});

test('filterAiEraRecords filters by search query, lane, resource state, and local capability', () => {
  const openclawMatches = filterAiEraRecords(dataset.records, {
    query: 'openclaw',
    lane: 'all',
    researchStatus: 'all',
    priceCode: 'all',
    resourceState: 'all',
    provider: 'all',
    localOnly: false,
  });
  assert.equal(openclawMatches.length, 1);
  assert.equal(openclawMatches[0].name, 'OpenClaw');
  assert.equal(classifyLocalCapability(openclawMatches[0]), 'LOCAL_CANDIDATE');

  const researchedOnly = filterAiEraRecords(dataset.records, {
    query: '',
    lane: 'all',
    researchStatus: 'all',
    priceCode: 'all',
    resourceState: 'researched',
    provider: 'all',
    localOnly: false,
  });
  assert.equal(researchedOnly.length, 250);

  const pendingOnly = filterAiEraRecords(dataset.records, {
    query: '',
    lane: 'all',
    researchStatus: 'all',
    priceCode: 'all',
    resourceState: 'pending',
    provider: 'all',
    localOnly: false,
  });
  assert.equal(pendingOnly.length, 156);
});

test('runTacticalAutoPlanner enforces hard local_only + zero_free_local constraints and preserves HOLD flags', () => {
  const plan = runTacticalAutoPlanner(dataset, {
    missionType: 'software',
    budget: 'zero_free_local',
    sensitivity: 'local_only',
    urgency: 'urgent',
  });

  assert.equal(plan.totalEvaluated, 406);
  assert.ok(plan.excludedBySensitivity > 300, 'strict local_only must exclude cloud-only/unknown cards');
  assert.ok(plan.passedHardConstraints > 0, 'must find local/CLI/IDE candidates');
  assert.equal(plan.steps.length, 4);

  const forbiddenCloudNames = new Set(['v0', 'GitHub Copilot', 'SiteGPT', 'Codex', 'ChatGPT', 'Claude']);
  for (const step of plan.steps) {
    if (step.primary) {
      assert.equal(classifyLocalCapability(step.primary.record), 'LOCAL_CANDIDATE');
      assert.equal(classifyBudgetTier(step.primary.record), 'FREE_OR_LOCAL');
      assert.equal(
        forbiddenCloudNames.has(step.primary.record.name),
        false,
        `cloud SaaS "${step.primary.record.name}" must never pass local_only`,
      );
      assert.equal(step.status, 'CANDIDATE_FOUND_HOLD');
      assert.ok(
        step.primary.caveats.some((c) => c.includes('HOLD')),
        'every recommendation must preserve explicit HOLD caveat',
      );
    } else {
      assert.equal(step.status, 'HOLD_NO_QUALIFIED_CANDIDATE');
      assert.ok(step.holdReason && step.holdReason.includes('HOLD'));
    }
  }

  const chatText = formatTacticalPlanForChat(plan);
  assert.match(chatText, /READ-ONLY \/ HOLD/);
  assert.match(chatText, /Xây dựng phần mềm/);
});

test('runTacticalAutoPlanner covers all 5 mission playbooks under cloud_open + max_quality without errors', () => {
  const missions = ['research', 'software', 'operations', 'media', 'business'] as const;
  for (const missionType of missions) {
    const plan = runTacticalAutoPlanner(dataset, {
      missionType,
      budget: 'max_quality',
      sensitivity: 'cloud_open',
      urgency: 'standard',
    });
    assert.equal(plan.playbook.id, missionType);
    assert.equal(plan.steps.length, 4);
    assert.equal(plan.stepsCovered, 4, `all 4 steps for ${missionType} should find candidates in cloud_open`);
    assert.equal(plan.overallStatus, 'PLAN_CANDIDATE_HOLD');
  }
});

test('simulateTacticalDispatch keeps live mode strictly HOLD and computes deterministic 0-AI fixture allocation', () => {
  const live = simulateTacticalDispatch({ mode: 'live', requested: 60 }, dataset.qc.live_plan.reason);
  assert.equal(live.mode, 'VAULT_SNAPSHOT');
  assert.equal(live.allocated, 0);
  assert.equal(live.gap, 60);
  assert.equal(live.dispatch, false);
  assert.equal(live.state, 'HOLD');
  assert.equal(live.actualAiCalls, 0);

  const fixture = simulateTacticalDispatch({
    mode: 'fixture',
    requested: 60,
    poolA: 20,
    poolB: 0,
    poolC: 20,
    verifierReserve: 40,
  });
  assert.equal(fixture.mode, 'FIXTURE_ONLY');
  assert.equal(fixture.allocated, 40);
  assert.equal(fixture.gap, 20);
  assert.deepEqual(fixture.allocation, { A: 20, B: 0, C: 20 });
  assert.equal(fixture.verifierReserved, 40);
  assert.equal(fixture.dispatch, false);
  assert.equal(fixture.actualAiCalls, 0);
});
