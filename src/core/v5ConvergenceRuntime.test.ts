import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveCapabilityAtlas,
  completeWorkerStepWithCheckpoint,
  computePerceptualHashDiffPct,
  createAsyncWorkerJob,
  evaluateSensoryAudioFrame,
  handoffWorkerJobFromCheckpoint,
  runMetaCognitionAnalysis,
  shouldTriggerAmbientExtraction,
} from './v5ConvergenceRuntime';
import { buildAppArchitectureManifest } from './appManifest';

test('Tier B: Async Multi-Thread Worker Pool checkpoints & hands off without redoing completed steps', () => {
  const job = createAsyncWorkerJob({
    jobId: 'job_1',
    workId: 'W-501',
    title: 'Soạn thảo đặc tả song song',
    workerId: 'worker_alpha',
    stepLabels: ['Thu thập nguồn', 'Tổng hợp nháp', 'Kiểm định GP-07'],
  });
  const afterStep1 = completeWorkerStepWithCheckpoint(job, 'step_1', 'sha_step_1', 'OK');
  assert.equal(afterStep1.progressPct, 33);
  assert.equal(afterStep1.status, 'running');

  const recovered = handoffWorkerJobFromCheckpoint(afterStep1, 'worker_beta', 'Quota exceeded');
  assert.equal(recovered.workerId, 'worker_beta');
  assert.equal(recovered.handoffCount, 1);
  assert.equal(recovered.steps[0].status, 'done');
  assert.equal(recovered.steps[0].checkpointHash, 'sha_step_1');
  assert.equal(recovered.steps[1].status, 'pending');
});

test('Tier C: Ambient Memory pHash Diff triggers OCR strictly above 15% change threshold', () => {
  assert.equal(computePerceptualHashDiffPct('00000000', '00000000'), 0);
  assert.equal(computePerceptualHashDiffPct('00000000', 'ffffffff'), 100);

  // 1 bit out of 32 = 3.1% -> MUST NOT trigger OCR
  const tinyChange = shouldTriggerAmbientExtraction('00000000', '00000001', 15);
  assert.equal(tinyChange.trigger, false);
  assert.ok(tinyChange.diffPct < 15);

  // 8 bits out of 32 = 25% -> MUST trigger OCR
  const significantChange = shouldTriggerAmbientExtraction('00000000', '000000ff', 15);
  assert.equal(significantChange.trigger, true);
  assert.equal(significantChange.diffPct, 25);
});

test('Tier D: Sensory Audio VAD drops silence and Kill Switch immediately blocks all frames', () => {
  const silent = evaluateSensoryAudioFrame({
    rmsDb: -55,
    vadThresholdDb: -38,
    killSwitchActive: false,
  });
  assert.equal(silent.accepted, false);

  const speech = evaluateSensoryAudioFrame({
    rmsDb: -22,
    vadThresholdDb: -38,
    killSwitchActive: false,
  });
  assert.equal(speech.accepted, true);

  const killed = evaluateSensoryAudioFrame({
    rmsDb: -10,
    vadThresholdDb: -38,
    killSwitchActive: true,
  });
  assert.equal(killed.accepted, false);
  assert.ok(killed.reason.includes('KILL_SWITCH_ACTIVE'));
});

test('Tier E: Live Capability Atlas reads live manifest/connectors and Meta-Cognition proposes 7-day quarantine', () => {
  const manifest = buildAppArchitectureManifest({
    serverGeminiConfigured: true,
    bridgeConfigured: true,
    ollamaConfigured: false,
    authSignedIn: false,
    authEmail: null,
    deploymentMode: 'fullstack-server',
  });
  const atlas = buildLiveCapabilityAtlas({
    manifest,
    bridgeConnected: true,
    mcpConnectors: [
      {
        id: 'mcp_1',
        name: 'RON-SHO MCP 8001',
        provider: 'ronsho_bridge',
        endpoint: 'http://localhost:8001',
        scope: 'local_only',
        enabled: true,
        status: 'connected',
      },
    ],
    skillCount: 14,
  });
  assert.ok(atlas.some((e) => e.id === 'bridge_8001' && e.status === 'live'));
  assert.ok(atlas.some((e) => e.id === 'mcp_mcp_1' && e.status === 'live'));

  const tickets = runMetaCognitionAnalysis({
    staleArtifactsCount: 2,
    failedRunsCount: 1,
    offlineConnectorsCount: 1,
    totalSessionsCount: 10,
  });
  const staleTicket = tickets.find((t) => t.id === 'meta_stale_artifacts');
  assert.ok(staleTicket);
  assert.equal(staleTicket.quarantineDays, 7);
  assert.equal(staleTicket.status, 'pending_ron_approval');
});
