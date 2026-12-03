import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeContentSha256,
  issueArtifactReceipt,
  evaluateArtifactAuthorityGate,
  buildStrictGroundedRequest,
  resolveInlineCitations,
  searchSourcesDeterministic,
  detectStaleArtifacts,
} from './v5ConvergenceAuthority';
import {
  createAsyncWorkerJob,
  completeWorkerStepWithCheckpoint,
  handoffWorkerJobFromCheckpoint,
  computePerceptualHashDiffPct,
  shouldTriggerAmbientExtraction,
  upsertBoundedAmbientEntry,
  searchLocalAmbientIndex,
  evaluateSensoryAudioFrame,
  type LocalAmbientFtsEntry,
} from './v5ConvergenceRuntime';
import {
  normalizeBridgeBaseUrl,
  classifyBridgeDataOrigin,
  createOrchestratedWorkerJob,
  advanceOrchestratedJobStep,
  applyJobControlTransition,
  buildSandboxAmbientFeed,
  filterAmbientFeedItems,
  buildDotProactiveCards,
  detectLiveArtifactCommand,
  buildLiveSessionEvolutionRun,
} from './bridgeLiveClient';
import {
  evolveArtifactVersion,
  requiresPermissionReconsent,
  grantArtifactVersionConsent,
  applyArtifactSectionPatch,
  createExecutionCheckpoint,
  pushCheckpoint,
  findCheckpointForRewind,
} from './artifactIntelligence';
import { extractArtifactsFromMarkdown } from './logic';
import { detectTranscriptSecrets } from './securityGovernanceV5';
import { buildSandboxedArtifactHtml } from './securityPolicy';
import type { ArtifactItem, ChatMessage, SourceDoc } from './types';

function makeDeterministicRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeBaseArtifact(idx: number): ArtifactItem {
  const now = 1770000000000 + idx * 1000;
  return {
    id: `art_stress_${idx}`,
    sessionId: `sess_${idx}`,
    messageId: `msg_${idx}`,
    title: `Artifact #${idx}`,
    kind: 'markdown',
    artifactCategory: 'document',
    language: 'markdown',
    versions: [
      {
        version: 1,
        content: `# Kế hoạch ${idx}\n\n## Mục tiêu\nMục tiêu ban đầu ${idx}\n\n## Triển khai\nBước thực thi ${idx}`,
        createdAt: now,
        note: 'v1 init',
      },
    ],
    currentVersion: 1,
    requiredPermissions: idx % 2 === 0 ? ['read_workspace', 'write_artifact'] : [],
    consentedVersion: idx % 2 === 0 ? 1 : null,
    verificationState: 'VERIFIED',
    acceptedByHuman: true,
    workId: `W-${String(idx).padStart(4, '0')}`,
    createdAt: now,
    updatedAt: now,
  };
}

function makeSourceDoc(id: string, name: string, content: string, enabled = true): SourceDoc {
  return {
    id,
    projectId: 'proj_isolated_gp04',
    name,
    fileType: 'markdown',
    content,
    enabled,
    charCount: content.length,
    createdAt: 1770000000000,
  };
}

/* ========================================================================== */
/* SUITE 1 (150 CASES): ARTIFACT AUTHORITY GATE (GP-02 + GP-07)               */
/* ========================================================================== */

for (let i = 0; i < 25; i += 1) {
  test(`[S1-Valid-${i + 1}] Independent verifier receipt unlocks VERIFIED/ACCEPTED`, async () => {
    const content = `# Report ${i}\nPayload unicode tiếng Việt xác thực độc lập #${i}`;
    const receipt = await issueArtifactReceipt({
      receiptId: `rcpt_ok_${i}`,
      workId: `W-OK-${i}`,
      artifactId: `art_${i}`,
      versionId: i + 1,
      content,
      builderId: `builder_${i}`,
      verifierId: `verifier_indep_${i}`,
      issuedAt: 1770000000000 + i,
    });
    const gate = await evaluateArtifactAuthorityGate({
      workId: `W-OK-${i}`,
      artifactId: `art_${i}`,
      currentVersion: i + 1,
      currentContent: content,
      receipt,
      acceptedByHuman: i % 2 === 1,
    });
    assert.equal(gate.receiptValid, true);
    assert.equal(gate.canVerify, true);
    assert.equal(gate.canAccept, true);
    assert.equal(gate.state, i % 2 === 1 ? 'ACCEPTED' : 'VERIFIED');
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S1-ForgedSig-${i + 1}] Tampered or empty signatureHex MUST HOLD`, async () => {
    const content = `Artifact secure content #${i}`;
    const receipt = await issueArtifactReceipt({
      receiptId: `rcpt_sig_${i}`,
      workId: `W-SIG-${i}`,
      artifactId: `art_sig_${i}`,
      versionId: 1,
      content,
      builderId: 'ron_builder',
      verifierId: 'gpt_verifier',
    });
    const tamperedSig =
      i === 0
        ? ''
        : (receipt.signatureHex[0] === 'a' ? 'b' : 'a') + receipt.signatureHex.slice(1);
    const gate = await evaluateArtifactAuthorityGate({
      workId: `W-SIG-${i}`,
      artifactId: `art_sig_${i}`,
      currentVersion: 1,
      currentContent: content,
      receipt: { ...receipt, signatureHex: tamperedSig },
    });
    assert.equal(gate.state, 'HOLD');
    assert.equal(gate.canVerify, false);
    assert.equal(gate.canAccept, false);
    assert.match(gate.reason, /SIGNATURE_MISMATCH/i);
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S1-SelfVerify-${i + 1}] Builder === Verifier (case/whitespace variants) MUST HOLD`, async () => {
    const content = `Self verify attempt #${i}`;
    const builder = i % 2 === 0 ? `Agent_${i}` : `  builder_core_${i} `;
    const verifier = i % 3 === 0 ? '' : builder.toUpperCase();
    const receipt = await issueArtifactReceipt({
      receiptId: `rcpt_self_${i}`,
      workId: `W-SELF-${i}`,
      artifactId: `art_self_${i}`,
      versionId: 1,
      content,
      builderId: builder,
      verifierId: verifier,
    });
    assert.equal(receipt.status, 'HOLD');
    const gate = await evaluateArtifactAuthorityGate({
      workId: `W-SELF-${i}`,
      artifactId: `art_self_${i}`,
      currentVersion: 1,
      currentContent: content,
      receipt: { ...receipt, status: 'VERIFIED' }, // attempt forged status override
    });
    assert.equal(gate.state, 'HOLD');
    assert.equal(gate.canAccept, false);
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S1-HashDrift-${i + 1}] Single-char mutation after signing resets to UNKNOWN`, async () => {
    const original = `Signed content v1 #${i}`;
    const receipt = await issueArtifactReceipt({
      receiptId: `rcpt_hash_${i}`,
      workId: `W-HASH-${i}`,
      artifactId: `art_hash_${i}`,
      versionId: 1,
      content: original,
      builderId: 'builder_a',
      verifierId: 'verifier_b',
    });
    const mutated = i % 2 === 0 ? `${original} ` : `${original}\n!`;
    const gate = await evaluateArtifactAuthorityGate({
      workId: `W-HASH-${i}`,
      artifactId: `art_hash_${i}`,
      currentVersion: 1,
      currentContent: mutated,
      receipt,
    });
    assert.equal(gate.state, 'UNKNOWN');
    assert.equal(gate.canVerify, false);
    assert.equal(gate.canAccept, false);
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S1-ScopeMismatch-${i + 1}] Wrong versionId / workId / artifactId locks gate`, async () => {
    const content = `Scoped content #${i}`;
    const receipt = await issueArtifactReceipt({
      receiptId: `rcpt_scope_${i}`,
      workId: `W-SCOPE-${i}`,
      artifactId: `art_scope_${i}`,
      versionId: 1,
      content,
      builderId: 'builder_a',
      verifierId: 'verifier_b',
    });
    const mode = i % 3;
    const gate = await evaluateArtifactAuthorityGate({
      workId: mode === 0 ? `W-WRONG-${i}` : `W-SCOPE-${i}`,
      artifactId: mode === 1 ? `art_other_${i}` : `art_scope_${i}`,
      currentVersion: mode === 2 ? 2 : 1,
      currentContent: content,
      receipt,
    });
    assert.equal(gate.canVerify, false);
    assert.equal(gate.canAccept, false);
    assert.equal(gate.state, mode === 2 ? 'UNKNOWN' : 'HOLD');
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S1-StaleOrMissing-${i + 1}] Stale source or null receipt locks gate cleanly`, async () => {
    const content = `Freshness check #${i}`;
    const receipt =
      i % 2 === 0
        ? null
        : await issueArtifactReceipt({
            receiptId: `rcpt_stale_${i}`,
            workId: `W-STALE-${i}`,
            artifactId: `art_stale_${i}`,
            versionId: 1,
            content,
            builderId: 'b1',
            verifierId: 'v2',
          });
    const gate = await evaluateArtifactAuthorityGate({
      workId: `W-STALE-${i}`,
      artifactId: `art_stale_${i}`,
      currentVersion: 1,
      currentContent: content,
      receipt,
      staleSourceDetected: i % 2 === 1,
    });
    assert.equal(gate.state, 'UNKNOWN');
    assert.equal(gate.canAccept, false);
    assert.equal(gate.stale, i % 2 === 1);
  });
}

/* ========================================================================== */
/* SUITE 2 (150 CASES): VERSION EVOLUTION, RE-CONSENT & SECTION PATCHING      */
/* ========================================================================== */

for (let i = 0; i < 50; i += 1) {
  test(`[S2-Evolve-${i + 1}] evolveArtifactVersion clears authorityReceipt, resets UNKNOWN & enforces re-consent`, () => {
    const base = makeBaseArtifact(i);
    const evolved = evolveArtifactVersion(base, `# Updated v2 content #${i}`, `Evolve #${i}`);
    assert.equal(evolved.currentVersion, 2);
    assert.equal(evolved.authorityReceipt, null);
    assert.equal(evolved.acceptedByHuman, false);
    assert.equal(evolved.verificationState, 'UNKNOWN');
    if ((base.requiredPermissions?.length ?? 0) > 0) {
      assert.equal(requiresPermissionReconsent(evolved), true);
      const granted = grantArtifactVersionConsent(evolved);
      assert.equal(requiresPermissionReconsent(granted), false);
    } else {
      assert.equal(requiresPermissionReconsent(evolved), false);
    }
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S2-Patch-${i + 1}] applyArtifactSectionPatch preserves untouched sections cleanly`, () => {
    const doc = `# Tiêu đề ${i}\n\n## Phân tích\nNội dung cũ ${i}\n\n## Kết luận\nGiữ nguyên kết luận ${i}`;
    if (i % 5 === 0) {
      const empty = applyArtifactSectionPatch(doc, '   ', 'ignored');
      assert.equal(empty.matched, false);
      assert.equal(empty.updatedContent, doc);
    } else if (i % 2 === 0) {
      const res = applyArtifactSectionPatch(doc, 'Phân tích', `Nội dung mới chuẩn xác ${i}`);
      assert.equal(res.matched, true);
      assert.ok(res.updatedContent.includes(`Nội dung mới chuẩn xác ${i}`));
      assert.ok(res.updatedContent.includes(`Giữ nguyên kết luận ${i}`));
    } else {
      const res = applyArtifactSectionPatch(doc, `Nội dung cũ ${i}`, `Thay chuỗi con ${i}`);
      assert.equal(res.matched, true);
      assert.ok(res.updatedContent.includes(`Thay chuỗi con ${i}`));
    }
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S2-CheckpointCap-${i + 1}] Checkpoint ring cap never exceeds maxItems & rewinds accurately`, () => {
    const cap = (i % 15) + 1;
    let stack = [] as ReturnType<typeof createExecutionCheckpoint>[];
    for (let step = 0; step < cap + 6; step += 1) {
      const cp = createExecutionCheckpoint({
        id: `cp_${i}_${step}`,
        targetKind: step % 2 === 0 ? 'artifact' : 'page',
        targetId: `target_${i}`,
        label: step === 0 ? '' : `Mốc ${step}`,
        titleSnapshot: `Title ${step}`,
        contentSnapshot: `Body ${step}`,
        versionNumber: step + 1,
        now: 1770000000000 + step * 100,
      });
      stack = pushCheckpoint(stack, cp, cap);
    }
    assert.equal(stack.length, cap);
    const latest = findCheckpointForRewind(stack);
    assert.equal(latest?.id, `cp_${i}_${cap + 5}`);
    assert.equal(findCheckpointForRewind(stack, 'non_existent'), null);
  });
}

/* ========================================================================== */
/* SUITE 3 (150 CASES): STRICT GROUNDING, CITATIONS & ZERO-AI SEARCH          */
/* ========================================================================== */

const rngS3 = makeDeterministicRng(20260405);
for (let i = 0; i < 50; i += 1) {
  test(`[S3-StrictGrounding-${i + 1}] Randomized strictSourcesOnly guarantees zero context leakage`, () => {
    const strict = i % 2 === 0 || rngS3() > 0.5;
    const secretBg = `SECRET_BACKGROUND_TOKEN_${i}`;
    const secretMaster = `SECRET_MASTER_RULE_${i}`;
    const history: ChatMessage[] = [
      { id: 'm1', role: 'user', content: `OLD_HISTORY_SECRET_${i}`, createdAt: 1000 },
      { id: 'm2', role: 'assistant', content: 'old reply', createdAt: 2000 },
      { id: 'm3', role: 'user', content: `Question ${i}`, createdAt: 3000 },
    ];
    const sources = [
      makeSourceDoc(`s1_${i}`, 'DocA.md', `Fact alpha ${i}`, true),
      makeSourceDoc(`s2_${i}`, 'DocB.md', `Disabled secret ${i}`, false),
    ];
    const req = buildStrictGroundedRequest({
      strictSourcesOnly: strict,
      userPrompt: `Question ${i}`,
      history,
      sources,
      backgroundSystemPrompt: secretBg,
      masterInstructionsBlock: secretMaster,
      enableWebSearch: true,
      enableTools: true,
    });
    if (strict) {
      assert.equal(req.strictEnforced, true);
      assert.equal(req.enableWebSearch, false);
      assert.equal(req.enableTools, false);
      assert.equal(req.messages.length, 1);
      assert.equal(req.systemInstruction.includes(secretBg), false);
      assert.equal(req.systemInstruction.includes(secretMaster), false);
      assert.equal(req.systemInstruction.includes(`Disabled secret ${i}`), false);
      assert.deepEqual(req.includedSourceIds, [`s1_${i}`]);
    } else {
      assert.equal(req.strictEnforced, false);
      assert.equal(req.enableWebSearch, true);
      assert.equal(req.enableTools, true);
      assert.equal(req.messages.length, 3);
    }
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S3-CitationLine-${i + 1}] resolveInlineCitations matches exact non-line-1 source line`, () => {
    const targetLineIdx = (i % 6) + 2; // lines 2..7
    const lines = [
      'Dòng mở đầu chung chung không liên quan',
      'Ghi chú phiên bản hệ thống cũ',
      'Quy tắc bảo mật khóa chữ ký SHA256 độc lập',
      'Cấu hình Worker Pool song song và SSE Stream',
      'Cơ chế Humantiny Ambient pHash vượt ngưỡng 15%',
      'Trạng thái BRIDGE_OFFLINE phải báo trung thực GP02',
      'Strict Grounding cắt toàn bộ lịch sử cũ và Web Search',
    ];
    const targetPhrase = lines[targetLineIdx - 1];
    const sources = [makeSourceDoc(`cite_${i}`, 'Spec.md', lines.join('\n'), true)];
    const reply = `Theo tài liệu quy định rõ: ${targetPhrase} [1] và bỏ qua [99].`;
    const matches = resolveInlineCitations(reply, sources);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].citationIndex, 1);
    assert.equal(matches[0].matchLine, targetLineIdx);
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S3-ZeroAISearch-${i + 1}] searchSourcesDeterministic works 100% offline & respects enabled flag`, () => {
    const sources = [
      makeSourceDoc(`z1_${i}`, 'Arch.md', `Line 1 intro\nLine 2 ký hiệu đặc biệt token_${i} tiếng Việt\nLine 3 end`, true),
      makeSourceDoc(`z2_${i}`, 'Hidden.md', `token_${i} trong tài liệu đã tắt`, false),
    ];
    const hits = searchSourcesDeterministic(sources, `tieng viet token_${i}`, 10);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].sourceId, `z1_${i}`);
    assert.equal(hits[0].lineNumber, 2);
    assert.deepEqual(searchSourcesDeterministic(sources, '   '), []);
  });
}

/* ========================================================================== */
/* SUITE 4 (150 CASES): ASYNC WORKER POOL & CONCURRENT RECOVERY               */
/* ========================================================================== */

for (let i = 0; i < 50; i += 1) {
  test(`[S4-Orchestrator-${i + 1}] Orchestrated worker progresses Plan->Execute->Rewind with bounded logs`, () => {
    let job = createOrchestratedWorkerJob({
      jobId: `job_s4_${i}`,
      title: `Task ${i}`,
      kind: i % 2 === 0 ? 'artifact_build' : 'code_analysis',
      stepLabels: ['Plan', 'Build', 'Verify'],
      dataOrigin: 'SANDBOX_MOCK',
    });
    assert.equal(job.progressPct, 0);
    assert.equal(job.dataOrigin, 'SANDBOX_MOCK');
    for (let s = 0; s < job.steps.length; s += 1) {
      job = advanceOrchestratedJobStep(
        job,
        job.steps[s].stepId,
        `chk_${i}_${s}`,
        `Done step ${s}`,
        s === 2 ? `# Draft ${i}` : undefined,
      );
    }
    assert.equal(job.status, 'completed');
    assert.equal(job.progressPct, 100);
    assert.equal(job.checkpointCount, 3);
    assert.ok(job.logs.length <= 12);
    assert.equal(job.artifactDraftContent, `# Draft ${i}`);
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S4-ControlHandoff-${i + 1}] Pause/Resume/Checkpoint/Handoff preserves completed checkpointed steps`, () => {
    let job = createOrchestratedWorkerJob({
      jobId: `job_ctrl_${i}`,
      title: `Recoverable ${i}`,
      stepLabels: ['Step A', 'Step B', 'Step C'],
    });
    job = advanceOrchestratedJobStep(job, 'step_1', `chk_a_${i}`, 'Step A ok');
    job = applyJobControlTransition(job, 'pause');
    assert.equal(job.status, 'paused');
    job = applyJobControlTransition(job, 'checkpoint', { note: `Manual #${i}` });
    assert.equal(job.checkpointCount, 2);
    job = applyJobControlTransition(job, 'handoff', { nextWorkerId: `worker_backup_${i}` });
    assert.equal(job.workerId, `worker_backup_${i}`);
    assert.equal(job.handoffCount, 1);
    assert.equal(job.steps[0].status, 'done');
    assert.equal(job.steps[1].status, 'running');
    assert.equal(job.status, 'running');
  });
}

for (let i = 0; i < 50; i += 1) {
  test(`[S4-RuntimeWorker-${i + 1}] Core AsyncWorkerJob preserves checkpoints across repeated handoffs`, () => {
    let job = createAsyncWorkerJob({
      jobId: `core_j_${i}`,
      workId: `W-C-${i}`,
      title: `Core Job ${i}`,
      workerId: 'w_init',
      stepLabels: i % 5 === 0 ? [] : ['S1', 'S2', 'S3', 'S4'],
    });
    assert.ok(job.steps.length >= 3);
    job = completeWorkerStepWithCheckpoint(job, 'step_1', `hash_1_${i}`, 'ok1');
    job = handoffWorkerJobFromCheckpoint(job, `w_rec_1_${i}`, 'quota_exhausted');
    job = handoffWorkerJobFromCheckpoint(job, `w_rec_2_${i}`, 'network_reset');
    assert.equal(job.handoffCount, 2);
    assert.equal(job.steps[0].status, 'done');
    assert.equal(job.steps[1].status, 'pending');
    assert.ok(job.progressPct > 0 && job.progressPct < 100);
  });
}

/* ========================================================================== */
/* SUITE 5 (150 CASES): AMBIENT PHASH, RING-TTL PRUNER, FTS & VAD KILL SWITCH */
/* ========================================================================== */

for (let i = 0; i < 40; i += 1) {
  test(`[S5-pHash-${i + 1}] pHash Hamming distance symmetry & >15% gate boundaries`, () => {
    if (i < 10) {
      const hex = 'a5f01234';
      assert.equal(computePerceptualHashDiffPct(hex, hex), 0);
      assert.equal(shouldTriggerAmbientExtraction(hex, hex, 15).trigger, false);
    } else if (i < 20) {
      assert.equal(computePerceptualHashDiffPct('00000000', 'ffffffff'), 100);
      assert.equal(shouldTriggerAmbientExtraction('00000000', 'ffffffff', 15).trigger, true);
    } else if (i < 30) {
      assert.equal(computePerceptualHashDiffPct('abc', 'abcd'), 100);
      assert.equal(computePerceptualHashDiffPct('zzzz', '0000'), 100);
    } else {
      const a = i.toString(16).padStart(8, '0');
      const b = (i ^ 0x0f0f0f0f).toString(16).padStart(8, '0');
      assert.equal(computePerceptualHashDiffPct(a, b), computePerceptualHashDiffPct(b, a));
    }
  });
}

for (let i = 0; i < 40; i += 1) {
  test(`[S5-AmbientRingTTL-${i + 1}] upsertBoundedAmbientEntry enforces maxEntries & prunes expired TTL`, () => {
    const now = 1770000000000;
    const maxEntries = (i % 10) + 3;
    let list: LocalAmbientFtsEntry[] = [];
    for (let k = 0; k < maxEntries + 5; k += 1) {
      list = upsertBoundedAmbientEntry(
        list,
        {
          id: `amb_${i}_${k}`,
          channel: 'webcam',
          phashHex: 'a1b2c3d4',
          diffPct: 28,
          text: `OCR frame ${k}`,
          origin: 'SANDBOX_MOCK',
          createdAt: now - k * 1000,
          expiresAt: k < 2 ? now - 100 : now + 600_000,
        },
        { maxEntries, now },
      );
    }
    assert.ok(list.length <= maxEntries);
    assert.equal(list.some((e) => e.expiresAt <= now), false);
  });
}

for (let i = 0; i < 35; i += 1) {
  test(`[S5-AmbientFTS-${i + 1}] searchLocalAmbientIndex filters multi-term queries & excludes expired`, () => {
    const now = 1770000000000;
    const entries: LocalAmbientFtsEntry[] = [
      {
        id: `live_${i}`,
        channel: 'mobile_webrtc',
        phashHex: '11223344',
        diffPct: 33,
        text: `Kế hoạch dự án alpha_${i} hoàn thành`,
        origin: 'SANDBOX_MOCK',
        createdAt: now - 1000,
        expiresAt: now + 60_000,
      },
      {
        id: `exp_${i}`,
        channel: 'webcam',
        phashHex: '55667788',
        diffPct: 40,
        text: `alpha_${i} đã hết hạn TTL`,
        origin: 'SANDBOX_MOCK',
        createdAt: now - 900_000,
        expiresAt: now - 500,
      },
    ];
    const hits = searchLocalAmbientIndex(entries, `mobile_webrtc alpha_${i}`, now);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].id, `live_${i}`);
  });
}

for (let i = 0; i < 35; i += 1) {
  test(`[S5-SensoryVAD-${i + 1}] Privacy Kill Switch overrides loud speech; VAD blocks silence`, () => {
    const kill = i % 3 === 0;
    const rmsDb = -60 + i * 2; // -60 dB .. +8 dB
    const res = evaluateSensoryAudioFrame({
      rmsDb,
      vadThresholdDb: -38,
      killSwitchActive: kill,
    });
    if (kill) {
      assert.equal(res.accepted, false);
      assert.match(res.reason, /KILL_SWITCH_ACTIVE/);
    } else if (rmsDb < -38) {
      assert.equal(res.accepted, false);
    } else {
      assert.equal(res.accepted, true);
    }
  });
}

/* ========================================================================== */
/* SUITE 6 (150 CASES): BRIDGE GP-02, DOT PROACTIVE LOOP & LIVE STUDIO        */
/* ========================================================================== */

for (let i = 0; i < 40; i += 1) {
  test(`[S6-BridgeGP02-${i + 1}] normalizeBridgeBaseUrl & classifyBridgeDataOrigin obey GP-02`, () => {
    const badUrls = ['', '   ', 'javascript:alert(1)', 'ftp://127.0.0.1:8001', '127.0.0.1:8001'];
    if (i < 20) {
      const sample = badUrls[i % badUrls.length];
      assert.equal(normalizeBridgeBaseUrl(sample), '');
      const origin = classifyBridgeDataOrigin({
        bridgeConfigured: false,
        bridgeConnected: false,
        fallbackMode: i % 2 === 0 ? 'static' : 'sandbox',
      });
      assert.notEqual(origin.dataOrigin, 'LIVE_BRIDGE');
      assert.equal(origin.statusBadge, 'BRIDGE_OFFLINE');
    } else {
      const cleaned = normalizeBridgeBaseUrl(`https://ronaios.tailf358c7.ts.net/// `);
      assert.equal(cleaned, 'https://ronaios.tailf358c7.ts.net');
      const connected = i % 2 === 0;
      const origin = classifyBridgeDataOrigin({
        bridgeConfigured: true,
        bridgeConnected: connected,
        fallbackMode: 'sandbox',
      });
      assert.equal(origin.dataOrigin, connected ? 'LIVE_BRIDGE' : 'SANDBOX_MOCK');
    }
  });
}

for (let i = 0; i < 40; i += 1) {
  test(`[S6-AmbientFilter-${i + 1}] filterAmbientFeedItems filters platform, time window & query`, () => {
    const now = 1770000000000;
    const items = buildSandboxAmbientFeed(now);
    const platforms = ['all', 'vscode', 'terminal', 'browser'] as const;
    const p = platforms[i % platforms.length];
    const filtered = filterAmbientFeedItems(items, {
      query: p === 'terminal' ? '8001' : '',
      platform: p,
      timeWindow: i % 2 === 0 ? '1h' : '24h',
      now,
    });
    if (p === 'all') {
      assert.equal(filtered.length, 3);
    } else {
      assert.equal(filtered.length, 1);
      assert.equal(filtered[0].platform, p);
    }
  });
}

for (let i = 0; i < 35; i += 1) {
  test(`[S6-DotProactive-${i + 1}] Every Dot proactive card enforces requiresRonApproval (non-destructive)`, () => {
    const items = buildSandboxAmbientFeed(1770000000000);
    const cards = buildDotProactiveCards({
      ambientItems: items,
      evolutionRuns:
        i % 2 === 0
          ? [
              {
                run_id: `r_${i}`,
                source: 'routine_bot',
                title: `Run ${i}`,
                pillar: 'CORE_INFRA',
                difficulty_tier: 'D2',
                status: 'FAIL',
                duration_ms: 1200,
                oracle_passed: false,
                evidence_hash: 'abc123',
                createdAt: 1770000000000,
              },
            ]
          : [],
      staleArtifactCount: i % 3,
      dataOrigin: 'SANDBOX_MOCK',
    });
    assert.ok(cards.length >= 2);
    for (const c of cards) {
      assert.equal(c.requiresRonApproval, true);
      assert.equal(c.status, 'pending_ron_approval');
    }
  });
}

for (let i = 0; i < 35; i += 1) {
  test(`[S6-LiveStudio-${i + 1}] detectLiveArtifactCommand & buildLiveSessionEvolutionRun enforce GP-07 HOLD`, () => {
    const isCmd = i % 2 === 0;
    const text = isCmd
      ? `Chỉnh sửa Dashboard KPI số ${i} giúp anh nhé`
      : `Hôm nay trời đẹp quá cảm ơn em ${i}`;
    const detected = detectLiveArtifactCommand(text);
    assert.equal(detected.isArtifactCommand, isCmd);
    const evo = buildLiveSessionEvolutionRun({
      runId: `live_${i}`,
      turnsCount: i + 1,
      jobsCount: isCmd ? 1 : 0,
      artifactTitles: isCmd ? [`Dashboard ${i}`] : [],
      durationMs: 2500 + i * 100,
      evidenceHash: `ev_${i}`,
    });
    assert.equal(evo.status, 'HOLD');
    assert.equal(evo.oracle_passed, false);
  });
}

/* ========================================================================== */
/* SUITE 7 (100 CASES): FAIL-HINH-1 ARTIFACT GUARD & SECURITY FUZZING         */
/* ========================================================================== */

for (let i = 0; i < 25; i += 1) {
  test(`[S7-NoBogusArtifact-${i + 1}] Conversational diagnostic Q&A NEVER spawns false-positive artifacts`, () => {
    const pad = 'Giải thích chi tiết trạng thái hiện tại của hệ thống và lý do chưa kết nối dữ liệu ngoài. '.repeat(12);
    const qaReply = [
      '### 1. Cái em đọc được (có bằng chứng)',
      pad,
      '### 2. Cái em chưa đọc được',
      `- Không đọc được dữ liệu thật trong Dexie/Bridge PC (đang \`bridgeConfigured: false\`).`,
      `- Rủi ro (GP-07): Self-Aware Manifest có thể lệch code thật nếu chưa đồng bộ.`,
      `Anh Ron muốn soi lỗi code trực tiếp lần ${i} thì có thể dán log vào đây ạ.`,
    ].join('\n\n');
    const extracted = extractArtifactsFromMarkdown(qaReply);
    assert.equal(extracted.length, 0);
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S7-RealArtifact-${i + 1}] Real code/HTML/table deliverables STILL extract artifacts reliably`, () => {
    const md =
      i % 2 === 0
        ? `Đây là trang báo cáo HTML:\n\`\`\`html\n<!doctype html><html><body><h1>Dashboard ${i}</h1><p>${'KPI data '.repeat(25)}</p></body></html>\n\`\`\``
        : `## Báo cáo hiệu năng ${i}\n\n| Chỉ số | Giá trị |\n| --- | --- |\n| Latency | ${10 + i}ms |\n\n## Đề xuất tối ưu\n${'Phân tích kỹ thuật chuyên sâu cho kiến trúc hệ thống phân tán và tối ưu bộ nhớ. '.repeat(15)}`;
    const extracted = extractArtifactsFromMarkdown(md);
    assert.ok(extracted.length >= 1);
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S7-SecurityFuzz-${i + 1}] Secret Guard detects leaked tokens & Sandbox HTML wraps safely`, () => {
    const fakeKey = i % 2 === 0 ? `sk-proj-testkey${String(i).padStart(20, '9')}` : `AIzaSyTestKeyValue${String(i).padStart(20, 'A')}`;
    const secretCheck = detectTranscriptSecrets(`Please use key ${fakeKey} now`);
    assert.equal(secretCheck.hasSecrets, true);
    assert.ok(secretCheck.redactedText.includes('[REDACTED_SECRET]'));
    assert.equal(secretCheck.redactedText.includes(fakeKey), false);
    const sandbox = buildSandboxedArtifactHtml(`<div>Safe ${i}</div><script>window.top.evil=${i}</script>`);
    assert.ok(sandbox.includes('Content-Security-Policy'));
    assert.ok(sandbox.includes(`Safe ${i}`));
  });
}

for (let i = 0; i < 25; i += 1) {
  test(`[S7-StaleFreshness-${i + 1}] detectStaleArtifacts flags mutated source hashes deterministically`, async () => {
    const srcContent = `Source doc content v1 #${i}`;
    const oldHash = await computeContentSha256(srcContent);
    const mutated = i % 2 === 0;
    const sources = [
      makeSourceDoc(
        `src_f_${i}`,
        `Doc_${i}.md`,
        mutated ? `${srcContent} [EDITED]` : srcContent,
        true,
      ),
    ];
    const report = await detectStaleArtifacts(
      [{ id: `art_f_${i}`, title: `Art ${i}`, sourceHashes: { [`src_f_${i}`]: oldHash } }],
      sources,
    );
    assert.equal(report[`art_f_${i}`].stale, mutated);
  });
}
