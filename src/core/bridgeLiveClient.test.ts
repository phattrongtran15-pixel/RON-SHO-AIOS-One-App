import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceOrchestratedJobStep,
  applyJobControlTransition,
  BRIDGE_PRESETS,
  buildDotProactiveCards,
  buildLiveSessionEvolutionRun,
  buildSandboxAmbientFeed,
  classifyBridgeDataOrigin,
  createOrchestratedWorkerJob,
  detectLiveArtifactCommand,
  filterAmbientFeedItems,
  normalizeBridgeBaseUrl,
} from './bridgeLiveClient';
import type { GenAutomationRun } from './genAutomationLedger';

test('Bridge presets include Local 127.0.0.1:8001 and Tailscale HTTPS', () => {
  const urls = BRIDGE_PRESETS.map((p) => p.baseUrl);
  assert.ok(urls.includes('http://127.0.0.1:8001'));
  assert.ok(urls.includes('https://ronaios.tailf358c7.ts.net'));
  assert.equal(normalizeBridgeBaseUrl('http://127.0.0.1:8001///'), 'http://127.0.0.1:8001');
  assert.equal(normalizeBridgeBaseUrl('not-a-url'), '');
});

test('GP-02 honesty: classifyBridgeDataOrigin never claims LIVE_BRIDGE when offline or unconfigured', () => {
  const unconfigured = classifyBridgeDataOrigin({
    bridgeConfigured: false,
    bridgeConnected: false,
    fallbackMode: 'static',
  });
  assert.equal(unconfigured.dataOrigin, 'STATIC_DECLARATION');
  assert.equal(unconfigured.statusBadge, 'BRIDGE_OFFLINE');

  const offlineSandbox = classifyBridgeDataOrigin({
    bridgeConfigured: true,
    bridgeConnected: false,
    fallbackMode: 'sandbox',
  });
  assert.equal(offlineSandbox.dataOrigin, 'SANDBOX_MOCK');
  assert.equal(offlineSandbox.statusBadge, 'BRIDGE_OFFLINE');

  const live = classifyBridgeDataOrigin({
    bridgeConfigured: true,
    bridgeConnected: true,
    fallbackMode: 'static',
  });
  assert.equal(live.dataOrigin, 'LIVE_BRIDGE');
  assert.equal(live.statusBadge, 'LIVE_BRIDGE');
});

test('Async Worker Pool: Plan -> Execute -> Rewind, Pause, Checkpoint, and Handoff preserve completed steps', () => {
  let job = createOrchestratedWorkerJob({
    jobId: 'job_test_1',
    workId: 'W-201',
    title: 'Dựng Dashboard KPI Q4',
    kind: 'artifact_build',
    workerId: 'worker_1',
    now: 1_700_000_000_000,
  });
  assert.equal(job.phase, 'Plan');
  assert.equal(job.status, 'running');

  job = advanceOrchestratedJobStep(job, 'step_1', 'sha_chk_1', 'Hoàn tất Plan', undefined, 1_700_000_001_000);
  assert.equal(job.phase, 'Execute');
  assert.equal(job.progressPct, 33);

  job = applyJobControlTransition(job, 'pause', { now: 1_700_000_002_000 });
  assert.equal(job.status, 'paused');

  job = applyJobControlTransition(job, 'checkpoint', { note: 'Trước handoff', now: 1_700_000_003_000 });
  assert.equal(job.checkpointCount, 2);
  assert.ok(job.lastCheckpointHash?.startsWith('chk_'));

  job = applyJobControlTransition(job, 'handoff', {
    nextWorkerId: 'worker_backup_2',
    note: 'Hết quota API trên worker_1',
    now: 1_700_000_004_000,
  });
  assert.equal(job.workerId, 'worker_backup_2');
  assert.equal(job.phase, 'Rewind');
  assert.equal(job.status, 'running');
  assert.equal(job.handoffCount, 1);
  // Step 1 with checkpointHash MUST stay done after rewind/handoff
  assert.equal(job.steps[0].status, 'done');
  assert.equal(job.steps[1].status, 'running');
});

test('Humantiny Ambient Feed filtering & GP-02 Sandbox fallback', () => {
  const now = 1_700_000_000_000;
  const items = buildSandboxAmbientFeed(now);
  assert.equal(items.every((i) => i.dataOrigin === 'SANDBOX_MOCK'), true);
  assert.equal(items.every((i) => i.phashDiffPct > 15), true);

  const byTag = filterAmbientFeedItems(items, { query: 'tailscale', platform: 'all', timeWindow: '1h', now });
  assert.equal(byTag.length, 1);
  assert.equal(byTag[0].platform, 'terminal');

  const byPlatform = filterAmbientFeedItems(items, { query: '', platform: 'vscode', timeWindow: '24h', now });
  assert.equal(byPlatform.length, 1);
});

test('Dot Proactive Loop cross-references Ambient Feed & Evolution Ledger without auto-destructive execution', () => {
  const now = 1_700_000_000_000;
  const ambient = buildSandboxAmbientFeed(now);
  const failedRun: GenAutomationRun = {
    run_id: 'run_fail_1',
    source: 'local_pc_agent',
    title: 'Sync Bridge 8001 thất bại',
    pillar: 'CORE_INFRA',
    difficulty_tier: 'D2',
    status: 'FAIL',
    duration_ms: 1200,
    oracle_passed: false,
    evidence_hash: 'abc123',
    createdAt: now - 10_000,
  };
  const cards = buildDotProactiveCards({
    ambientItems: ambient,
    evolutionRuns: [failedRun],
    staleArtifactCount: 2,
    dataOrigin: 'SANDBOX_MOCK',
    now,
  });
  assert.ok(cards.some((c) => c.kind === 'issue_proposal'));
  assert.ok(cards.some((c) => c.kind === 'upgrade_demand'));
  assert.ok(cards.some((c) => c.kind === 'reminder'));
  assert.equal(cards.every((c) => c.requiresRonApproval === true && c.status === 'pending_ron_approval'), true);
});

test('Parallel Live Studio intent detection & GP-07 Evolution Ledger record', () => {
  const cmd = detectLiveArtifactCommand('Hãy chỉnh Dashboard KPI quý 4 và thêm cột tăng trưởng');
  assert.equal(cmd.isArtifactCommand, true);
  assert.equal(cmd.kind, 'artifact_build');
  assert.ok(cmd.ackReply.includes('Async Worker Pool'));

  const chatOnly = detectLiveArtifactCommand('Xin chào em, hôm nay trời đẹp quá');
  assert.equal(chatOnly.isArtifactCommand, false);

  const run = buildLiveSessionEvolutionRun({
    runId: 'run_live_1',
    turnsCount: 6,
    jobsCount: 2,
    artifactTitles: ['Dashboard KPI Q4'],
    durationMs: 48_000,
    evidenceHash: 'deadbeef',
  });
  // GP-07: must NEVER self-mark VERIFIED or ACCEPTED
  assert.equal(run.status, 'HOLD');
  assert.equal(run.oracle_passed, false);
  assert.ok(run.note?.includes('Dashboard KPI Q4'));
});
