import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStrictGroundedRequest,
  computeContentSha256,
  detectStaleArtifacts,
  evaluateArtifactAuthorityGate,
  issueArtifactReceipt,
  resolveInlineCitations,
} from './v5ConvergenceAuthority';
import type { ChatMessage, SourceDoc } from './types';

test('Case 03: Missing receipt or wrong Work ID locks Verify & Accept (GP-02 / GP-07)', async () => {
  const noReceipt = await evaluateArtifactAuthorityGate({
    workId: 'W-101',
    artifactId: 'art_1',
    currentVersion: 1,
    currentContent: '# Bản nháp V1',
    receipt: null,
  });
  assert.equal(noReceipt.state, 'UNKNOWN');
  assert.equal(noReceipt.canVerify, false);
  assert.equal(noReceipt.canAccept, false);

  const validReceipt = await issueArtifactReceipt({
    receiptId: 'rcpt_1',
    workId: 'W-101',
    artifactId: 'art_1',
    versionId: 1,
    content: '# Bản nháp V1',
    builderId: 'builder_gemini',
    verifierId: 'verifier_gpt_gp07',
  });

  // Wrong Work ID must return HOLD
  const wrongWork = await evaluateArtifactAuthorityGate({
    workId: 'W-999',
    artifactId: 'art_1',
    currentVersion: 1,
    currentContent: '# Bản nháp V1',
    receipt: validReceipt,
  });
  assert.equal(wrongWork.state, 'HOLD');
  assert.equal(wrongWork.canVerify, false);
  assert.equal(wrongWork.canAccept, false);
});

test('Case 03: Builder self-verification is blocked with HOLD; content edit or version switch resets to UNKNOWN', async () => {
  const selfReceipt = await issueArtifactReceipt({
    receiptId: 'rcpt_self',
    workId: 'W-200',
    artifactId: 'art_2',
    versionId: 1,
    content: 'Hello World',
    builderId: 'agent_builder',
    verifierId: 'agent_builder',
  });
  assert.equal(selfReceipt.status, 'HOLD');

  const selfEval = await evaluateArtifactAuthorityGate({
    workId: 'W-200',
    artifactId: 'art_2',
    currentVersion: 1,
    currentContent: 'Hello World',
    receipt: selfReceipt,
  });
  assert.equal(selfEval.state, 'HOLD');
  assert.equal(selfEval.canAccept, false);

  const independentReceipt = await issueArtifactReceipt({
    receiptId: 'rcpt_ind',
    workId: 'W-200',
    artifactId: 'art_2',
    versionId: 1,
    content: 'Hello World',
    builderId: 'agent_builder',
    verifierId: 'independent_auditor',
  });
  const verified = await evaluateArtifactAuthorityGate({
    workId: 'W-200',
    artifactId: 'art_2',
    currentVersion: 1,
    currentContent: 'Hello World',
    receipt: independentReceipt,
  });
  assert.equal(verified.state, 'VERIFIED');
  assert.equal(verified.canAccept, true);

  // Editing content invalidates receipt -> UNKNOWN
  const mutated = await evaluateArtifactAuthorityGate({
    workId: 'W-200',
    artifactId: 'art_2',
    currentVersion: 1,
    currentContent: 'Hello World (edited)',
    receipt: independentReceipt,
  });
  assert.equal(mutated.state, 'UNKNOWN');
  assert.equal(mutated.canVerify, false);
  assert.equal(mutated.canAccept, false);

  // Switching to unverified version v2 -> UNKNOWN
  const switchedVersion = await evaluateArtifactAuthorityGate({
    workId: 'W-200',
    artifactId: 'art_2',
    currentVersion: 2,
    currentContent: 'Hello World',
    receipt: independentReceipt,
  });
  assert.equal(switchedVersion.state, 'UNKNOWN');
  assert.equal(switchedVersion.canAccept, false);
});

test('Case 04: Strict Grounding strips background context, old history, Web Search, and Agent Tools', () => {
  const sources: SourceDoc[] = [
    {
      id: 'src_1',
      projectId: 'p1',
      name: 'STD_02_ZERO_TRUST.md',
      fileType: 'md',
      content: 'Luật GP-07 yêu cầu Builder và Verifier độc lập hoàn toàn.',
      enabled: true,
      charCount: 57,
      createdAt: 1000,
    },
    {
      id: 'src_2',
      projectId: 'p1',
      name: 'DISABLED_NOTE.md',
      fileType: 'md',
      content: 'Tài liệu bị tắt không được rò rỉ.',
      enabled: false,
      charCount: 33,
      createdAt: 1000,
    },
  ];
  const history: ChatMessage[] = [
    { id: 'm1', role: 'user', content: 'Tin nhắn cũ bí mật', createdAt: 100 },
    { id: 'm2', role: 'assistant', content: 'Trả lời cũ', createdAt: 101 },
  ];

  const grounded = buildStrictGroundedRequest({
    strictSourcesOnly: true,
    userPrompt: 'GP-07 quy định gì?',
    history,
    sources,
    backgroundSystemPrompt: 'Ngữ cảnh nền ngoài nguồn',
    masterInstructionsBlock: 'Master Instructions ngoài nguồn',
    enableWebSearch: true,
    enableTools: true,
  });

  assert.equal(grounded.strictEnforced, true);
  assert.equal(grounded.enableWebSearch, false);
  assert.equal(grounded.enableTools, false);
  assert.equal(grounded.messages.length, 1);
  assert.equal(grounded.messages[0].content, 'GP-07 quy định gì?');
  assert.equal(grounded.systemInstruction.includes('STD_02_ZERO_TRUST.md'), true);
  assert.equal(grounded.systemInstruction.includes('DISABLED_NOTE.md'), false);
  assert.equal(grounded.systemInstruction.includes('Master Instructions ngoài nguồn'), false);
  assert.deepEqual(grounded.includedSourceIds, ['src_1']);

  const citations = resolveInlineCitations('Theo tài liệu [1], Builder khác Verifier.', sources);
  assert.equal(citations.length, 1);
  assert.equal(citations[0].sourceId, 'src_1');
});

test('Knowledge Freshness flags artifact as STALE_NEEDS_RECHECK when source hash changes', async () => {
  const initialHash = await computeContentSha256('Phiên bản gốc 1.0');
  const updatedSources: SourceDoc[] = [
    {
      id: 'src_fresh',
      projectId: 'p1',
      name: 'BLUEPRINT.md',
      fileType: 'md',
      content: 'Phiên bản mới 2.0 đã sửa đổi',
      enabled: true,
      charCount: 28,
      createdAt: 2000,
    },
  ];

  const report = await detectStaleArtifacts(
    [{ id: 'art_dep', title: 'Báo cáo kiến trúc', sourceHashes: { src_fresh: initialHash } }],
    updatedSources,
  );
  assert.equal(report.art_dep.stale, true);
  assert.deepEqual(report.art_dep.changedSources, ['BLUEPRINT.md']);
});
