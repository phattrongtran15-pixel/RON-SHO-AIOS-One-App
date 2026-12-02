import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEvidenceHash,
  computeGenMaturityMetrics,
  createStarterGdplPatterns,
  createStarterGenAutomationRuns,
  exportAiosDbCompatibleLedgerJson,
  promoteFailureToGdplPattern,
  runGdplMachineCheck,
} from './genAutomationLedger';
import { createFailLedgerEntry } from './experienceSkillTree';

test('computeGenMaturityMetrics computes machine-verified automation score and D1-D5 weighted points', async () => {
  const runs = createStarterGenAutomationRuns(10000);
  const metrics = computeGenMaturityMetrics(runs);

  // 5 starter runs: 4 qualified (D3=5, D2=2, D4=10, D5=20 -> 37 pts) + 1 BLOCKED (D2=2)
  assert.equal(metrics.totalRuns, 5);
  assert.equal(metrics.qualifiedRuns, 4);
  assert.equal(metrics.blockedRuns, 1);
  assert.equal(metrics.qualifiedRatioLabel, '4 / 5');
  assert.equal(metrics.weightedMaturityPoints, 37);
  assert.equal(metrics.maxPossiblePoints, 39);
  assert.ok(metrics.automationScorePct >= 80 && metrics.automationScorePct <= 100);
  assert.equal(metrics.timeline.length, 5);

  const hash = await computeEvidenceHash({
    run_id: 'r1',
    source: 'machine_audit',
    status: 'VERIFIED',
    oracle_passed: true,
    title: 'Test run',
  });
  assert.equal(hash.length, 32);
});

test('runGdplMachineCheck blocks GP-02, GP-04, GP-09 violations and allows clean commands', () => {
  const patterns = createStarterGdplPatterns(1000);

  const envLeak = runGdplMachineCheck('cat .env.production', patterns);
  assert.equal(envLeak.blocked, true);
  assert.equal(envLeak.passed, false);
  assert.ok(envLeak.findings.some((f) => f.pattern_id === 'GP-02'));

  const destructive = runGdplMachineCheck('git push origin main --force', patterns);
  assert.equal(destructive.blocked, true);
  assert.ok(destructive.findings.some((f) => f.pattern_id === 'GP-04'));

  const qrTokenLeak = runGdplMachineCheck('https://pc.ts.net:8080/pair?token=secret123', patterns);
  assert.equal(qrTokenLeak.blocked, true);
  assert.ok(qrTokenLeak.findings.some((f) => f.pattern_id === 'GP-09'));

  const warnOnly = runGdplMachineCheck('run pipeline with skip_verify flag', patterns);
  assert.equal(warnOnly.blocked, false);
  assert.equal(warnOnly.passed, true);
  assert.ok(warnOnly.findings.some((f) => f.pattern_id === 'GP-07' && f.enforcement === 'WARN'));

  const clean = runGdplMachineCheck('git status && npm run lint', patterns);
  assert.equal(clean.passed, true);
  assert.equal(clean.findings.length, 0);
});

test('promoteFailureToGdplPattern generalizes a concrete Fail into a machine-enforced rule and exports AIOS.db JSON', async () => {
  const failEntry = await createFailLedgerEntry(
    {
      id: 'fail_custom_1',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D3',
      skill_id: 'bridge_guard_exec',
      failure_class: 'UNSAFE_DELETE',
      operation: 'cleanupDir',
      action: 'Xóa thư mục build cũ bằng lệnh không giới hạn',
      error: 'Blocked unsafe wildcard delete',
      fix_level: 3,
      root_cause: 'Dùng rm -rf * không kiểm tra đường dẫn đích',
    },
    5000,
  );

  const bad = promoteFailureToGdplPattern(failEntry, {
    pattern_id: 'GP-99',
    title_vi: 'Invalid',
    general_form: 'test',
    never_rule_vi: 'test',
    enforcement: 'BLOCK',
    detector_regex: '[unclosed',
  });
  assert.equal(bad.ok, false);

  const promoted = promoteFailureToGdplPattern(
    failEntry,
    {
      pattern_id: 'GP-11',
      title_vi: 'Cấm xóa wildcard không giới hạn thư mục',
      general_form: 'n + (n + 1): mọi lệnh xóa wildcard cấp gốc',
      never_rule_vi: 'KHÔNG chạy lệnh xóa wildcard * nếu chưa khóa thư mục đích.',
      enforcement: 'BLOCK',
      detector_regex: '\\brm\\s+-rf\\s+\\*',
    },
    6000,
  );
  assert.equal(promoted.ok, true);
  if (promoted.ok) {
    const check = runGdplMachineCheck('rm -rf *', [promoted.pattern]);
    assert.equal(check.blocked, true);
    assert.equal(check.findings[0].pattern_id, 'GP-11');

    const json = exportAiosDbCompatibleLedgerJson({
      runs: createStarterGenAutomationRuns(7000),
      patterns: [promoted.pattern],
      experienceLedger: [failEntry],
      exportedAt: '2026-12-02T13:30:00.000Z',
    });
    const parsed = JSON.parse(json) as {
      schema: string;
      machine_metrics: { total_runs: number };
      failure_ledger: unknown[];
      gdpl_patterns: unknown[];
    };
    assert.equal(parsed.schema, 'ronsho_aios_db_sync_v5_1');
    assert.equal(parsed.machine_metrics.total_runs, 5);
    assert.equal(parsed.failure_ledger.length, 1);
    assert.equal(parsed.gdpl_patterns.length, 1);
  }
});
