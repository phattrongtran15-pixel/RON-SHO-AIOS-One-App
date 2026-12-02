import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFailLedgerEntry,
  createStarterSkillTreeNodes,
  createWinLedgerEntry,
  DIFFICULTY_WEIGHTS,
  evaluateSkillNodeLevel,
  extractOwnerLearningCandidate,
  hydrateSkillTreeWithLedger,
  type ExperienceLedgerEntry,
} from './experienceSkillTree';

test('Fail and Win ledger entries produce deterministic SHA-256 signatures and store full metadata', async () => {
  const fail1 = await createFailLedgerEntry(
    {
      id: 'fail_1',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D3',
      skill_id: 'bridge_guard_exec',
      failure_class: 'BRIDGE_TIMEOUT',
      operation: 'execCommand',
      action: 'Chạy npm run build qua Bridge PC',
      error: 'ECONNREFUSED localhost:8080',
      fix_level: 2,
      root_cause: 'Bridge PC chưa khởi chạy trước khi gửi lệnh',
    },
    1000,
  );
  assert.equal(fail1.signature.length, 64);
  assert.equal(fail1.fix_level, 2);

  const win1 = await createWinLedgerEntry(
    {
      id: 'win_1',
      pillar: 'CORE_INFRA',
      difficulty_tier: 'D4',
      skill_id: 'bridge_guard_exec',
      action: 'Kiểm tra sức khỏe Bridge trước khi chạy lệnh',
      speed_gain: 'Nhanh hơn 2.5x',
      proven_success_path: 'healthCheck -> PreToolUse -> exec',
      verification_oracle: 'HTTP 200 /api/v2/chatbot/health',
      evidence_ref: 'receipt_hmac_001',
    },
    2000,
  );
  assert.equal(win1.signature.length, 64);
  assert.notEqual(fail1.signature, win1.signature);
});

test('extractOwnerLearningCandidate turns inline comment and Human Takeover into pending Knowledge Queue items', () => {
  const fromComment = extractOwnerLearningCandidate(
    {
      id: 'kq_owner_1',
      triggerKind: 'inline_comment',
      contextTitle: 'Kế hoạch Tháng 12',
      ownerInstruction: 'Luôn ghi rõ mốc thời gian và người chịu trách nhiệm.',
      excerpt: 'Rà soát KPI vận hành',
    },
    3000,
  );
  assert.equal(fromComment.status, 'pending');
  assert.equal(fromComment.tier, 'core_identity');
  assert.match(fromComment.ruleText, /Bài học từ Chủ nhân/);
  assert.match(fromComment.ruleText, /Rà soát KPI vận hành/);

  const fromTakeover = extractOwnerLearningCandidate(
    {
      id: 'kq_owner_2',
      triggerKind: 'human_takeover',
      contextTitle: 'Đăng nhập 2FA CRM',
      ownerInstruction: 'Dừng trước màn hình OTP để chủ nhân nhập thủ công.',
    },
    4000,
  );
  assert.equal(fromTakeover.tier, 'episodic');
  assert.match(fromTakeover.ruleText, /Human Takeover/);
});

test('Spec Skill Tree evaluates autonomy L1..L5 strictly from verified Win/Fail evidence & D1..D5 weights', async () => {
  assert.deepEqual(DIFFICULTY_WEIGHTS, { D1: 1, D2: 2, D3: 5, D4: 10, D5: 20 });

  const nodes = createStarterSkillTreeNodes(1000);
  const targetNode = nodes[0]; // bridge_guard_exec

  // Empty ledger -> L1
  assert.equal(evaluateSkillNodeLevel(targetNode, []).level, 1);

  // Build 6 verified wins with D4/D5 -> L5
  const wins: ExperienceLedgerEntry[] = [];
  for (let i = 0; i < 6; i += 1) {
    wins.push(
      await createWinLedgerEntry(
        {
          id: `w_${i}`,
          pillar: 'CORE_INFRA',
          difficulty_tier: i === 0 ? 'D5' : 'D4',
          skill_id: targetNode.skill_id,
          action: `Verified run ${i}`,
          speed_gain: '2x',
          proven_success_path: 'Guarded path',
          verification_oracle: 'node:test PASS',
          evidence_ref: `ev_${i}`,
        },
        1000 + i,
      ),
    );
  }
  const evalL5 = evaluateSkillNodeLevel(targetNode, wins);
  assert.equal(evalL5.level, 5);
  assert.equal(evalL5.weightedPoints, 20 + 5 * 10);
  assert.equal(evalL5.winRatePct, 100);

  const hydrated = hydrateSkillTreeWithLedger([targetNode], wins, 5000);
  assert.equal(hydrated[0].level, 5);
  assert.equal(hydrated[0].wins, 6);
});
