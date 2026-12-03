import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveActiveRoute } from './routeRegistry';
import {
  buildLivingSpecsGraph,
  parseStructuredDataset,
  validateExplorerApproval,
  evaluateDangerousCodeCommand,
  handoffOrcaDagNode,
  type OrcaDagNode,
} from './architectureConsolidation';
import type { ChatWorkspaceView, SystemControlTab } from './types';

test('Single Route Registry maps 100% of ChatWorkspaceViews with zero ghost routes', () => {
  const views: ChatWorkspaceView[] = [
    'chat',
    'companion',
    'notes',
    'explorer',
    'orca_fleet',
    'mobile_more',
    'document',
    'bot_rooms',
    'local_agent',
    'agents_studio',
    'managed_browser',
    'artifacts',
    'studio',
    'office',
    'automation',
    'customize',
    'skills',
  ];
  for (const v of views) {
    const resolved = resolveActiveRoute({
      domain: 'workspace',
      workspaceView: v,
      systemTab: 'specs_tree',
    });
    assert.ok(resolved.sidebarKey, `Missing sidebarKey for ${v}`);
    assert.ok(resolved.breadcrumb.length >= 2, `Breadcrumb too short for ${v}`);
    assert.ok(resolved.dotGreeting.length > 5);
  }

  const sysTabs: SystemControlTab[] = [
    'specs_tree',
    'dashboard',
    'capability_atlas',
    'sensory_hub',
    'gen_ledger',
    'governance',
    'checkpoints',
    'uat',
    'automation',
    'customize',
    'manifest',
  ];
  for (const t of sysTabs) {
    const resolved = resolveActiveRoute({
      domain: 'system',
      workspaceView: 'chat',
      systemTab: t,
    });
    assert.equal(resolved.sidebarKey, 'system_control');
    assert.equal(resolved.breadcrumb[0], 'System Control');
  }
});

test('Living Specs Tree obeys GP-02: distinguishes LIVE_BRIDGE vs SANDBOX vs OFFLINE', () => {
  const offlineGraph = buildLivingSpecsGraph({
    bridgeConfigured: false,
    bridgeConnected: false,
    activeWorkerCount: 0,
    artifactsCount: 2,
    verifiedArtifactsCount: 1,
    skillsCount: 28,
    sensoryKillSwitch: true,
  });
  const atlasNode = offlineGraph.nodes.find((n) => n.id === 'tier_e_atlas');
  const sensoryNode = offlineGraph.nodes.find((n) => n.id === 'tier_d_sensory');
  assert.equal(atlasNode?.health, 'offline');
  assert.equal(atlasNode?.originLabel, 'BRIDGE_OFFLINE');
  assert.equal(sensoryNode?.health, 'offline');

  const liveGraph = buildLivingSpecsGraph({
    bridgeConfigured: true,
    bridgeConnected: true,
    activeWorkerCount: 2,
    artifactsCount: 5,
    verifiedArtifactsCount: 3,
    skillsCount: 28,
    sensoryKillSwitch: false,
  });
  assert.equal(liveGraph.nodes.find((n) => n.id === 'tier_e_atlas')?.originLabel, 'LIVE_BRIDGE');
  assert.ok(liveGraph.summary.activeFlowCount > 0);
});

test('Zero-AI Data Analysis parser handles CSV, JSON, and malformed inputs deterministically', () => {
  const csv = 'Thang,DoanhThu,ChiPhi\nT1,120,80\nT2,180,95\nT3,240,110';
  const parsedCsv = parseStructuredDataset(csv, 'kpi.csv');
  assert.equal(parsedCsv.error, undefined);
  assert.equal(parsedCsv.rowCount, 3);
  assert.equal(parsedCsv.numericColumns[0].column, 'DoanhThu');
  assert.equal(parsedCsv.numericColumns[0].sum, 540);
  assert.equal(parsedCsv.chartSeries.length, 3);

  const json = JSON.stringify([
    { team: 'Core', score: 92 },
    { team: 'UI', score: 88 },
  ]);
  const parsedJson = parseStructuredDataset(json, 'teams.json');
  assert.equal(parsedJson.format, 'json');
  assert.equal(parsedJson.rowCount, 2);

  const bad = parseStructuredDataset('{bad json', 'broken.json');
  assert.ok(bad.error);
});

test('AI Explorer Approval Gate blocks unapproved scans and allows explicit Ron approval', () => {
  const req = {
    nodeId: 'local_root',
    source: 'local_pc' as const,
    path: 'C:\\Users\\phatt\\System_AIOS',
    mode: 'read_only' as const,
    requestedAt: Date.now(),
  };
  assert.equal(validateExplorerApproval(req, false).allowed, false);
  assert.equal(validateExplorerApproval(null, true).allowed, false);
  assert.equal(validateExplorerApproval(req, true).allowed, true);
});

test('Orca Code Runner PreToolUse Guard blocks destructive shell commands and supports checkpoint handoff', () => {
  assert.equal(evaluateDangerousCodeCommand('rm -rf /tmp/prod').dangerous, true);
  assert.equal(evaluateDangerousCodeCommand('git push --force origin main').dangerous, true);
  assert.equal(evaluateDangerousCodeCommand('npm run test').dangerous, false);

  const dag: OrcaDagNode[] = [
    {
      id: 'n1',
      agent: 'claude',
      agentLabel: 'Claude 3.7',
      role: 'Architect',
      taskTitle: 'Review diff',
      dependsOn: [],
      status: 'running',
      outputSummary: 'Đang kiểm tra',
      checkpointId: null,
    },
  ];
  const handed = handoffOrcaDagNode(dag, 'n1', 'gemini', 'Gemini 2.5 Pro');
  assert.equal(handed[0].agent, 'gemini');
  assert.equal(handed[0].status, 'handed_off');
  assert.ok(handed[0].checkpointId?.startsWith('chk_orca_'));
});
