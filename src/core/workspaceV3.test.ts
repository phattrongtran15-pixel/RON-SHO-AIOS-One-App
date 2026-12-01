import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptMissionByHuman,
  buildMissionHandoffMarkdown,
  buildWorkspaceV3Directive,
  CAPABILITY_GROUPS,
  computeDocumentReadingProgress,
  computeScrollProgressPct,
  createMissionRecord,
  deriveRuntimeCapabilityMatrix,
  getPreviousValidPageId,
  matchSkillsForDemand,
  popPreviousValidPage,
  pushPageHistory,
  recordMissionExecution,
  resolveSkillCatalog,
  SKILL_CATALOG,
  verifyMissionStage,
} from './workspaceV3';
import { DEFAULT_SETTINGS } from './db';

test('pushPageHistory, getPreviousValidPageId, and popPreviousValidPage handle navigation and deleted pages', () => {
  let history: string[] = [];
  history = pushPageHistory(history, 'page_a', 'page_b');
  history = pushPageHistory(history, 'page_b', 'page_c');
  assert.deepEqual(history, ['page_a', 'page_b']);

  // No-op when staying on same page
  assert.deepEqual(pushPageHistory(history, 'page_c', 'page_c'), ['page_a', 'page_b']);

  const validAll = new Set(['page_a', 'page_b', 'page_c']);
  assert.equal(getPreviousValidPageId(history, 'page_c', validAll), 'page_b');

  // If page_b was deleted, skip cleanly to page_a
  const validWithoutB = new Set(['page_a', 'page_c']);
  assert.equal(getPreviousValidPageId(history, 'page_c', validWithoutB), 'page_a');

  const popped = popPreviousValidPage(history, 'page_c', validWithoutB);
  assert.equal(popped.targetPageId, 'page_a');
  assert.deepEqual(popped.nextHistory, []);
});

test('computeScrollProgressPct and computeDocumentReadingProgress compute accurate 0–100% for both window.scrollY and container scroll', () => {
  assert.equal(computeScrollProgressPct(0, 600, 800), 0);
  assert.equal(computeScrollProgressPct(0, 2000, 800), 0);
  assert.equal(computeScrollProgressPct(600, 2000, 800), 50);
  assert.equal(computeScrollProgressPct(1200, 2000, 800), 100);
  assert.equal(computeScrollProgressPct(1500, 2000, 800), 100);
  assert.equal(computeScrollProgressPct(-50, 2000, 800), 0);

  // Window scroll using window.scrollY & document.body.scrollHeight
  assert.equal(
    computeDocumentReadingProgress({
      windowScrollY: 600,
      bodyScrollHeight: 2000,
      windowInnerHeight: 800,
    }),
    50,
  );
  assert.equal(
    computeDocumentReadingProgress({
      windowScrollY: 1200,
      bodyScrollHeight: 2000,
      windowInnerHeight: 800,
    }),
    100,
  );

  // Internal DocumentCanvas container scroll when window does not scroll
  assert.equal(
    computeDocumentReadingProgress({
      windowScrollY: 0,
      bodyScrollHeight: 900,
      windowInnerHeight: 900,
      containerScrollTop: 500,
      containerScrollHeight: 1500,
      containerClientHeight: 500,
    }),
    50,
  );
});

test('SKILL_CATALOG covers all 7 RON-SHO capability groups and lazy demand matching activates targeted skills only', () => {
  assert.equal(CAPABILITY_GROUPS.length, 7);
  const groupIds = new Set(SKILL_CATALOG.map((s) => s.groupId));
  assert.deepEqual(Array.from(groupIds).sort(), ['01', '02', '03', '04', '05', '06', '07']);

  // Trivial greeting should not activate any skill (smallest effective workflow)
  assert.equal(matchSkillsForDemand('xin chao'), null);

  // QA / GP-07 demand should activate QA skill without activating all 7
  const qaMatch = matchSkillsForDemand('Hãy phản biện GP-07 và kiểm tra rủi ro P0 của kế hoạch');
  assert.ok(qaMatch);
  assert.equal(qaMatch.primarySkill.id, 'skill_qa_gp07');
  assert.ok(qaMatch.executionSequence.length <= 2);

  // Multi-capability demand (research + product spec) respects dependency ordering
  const multiMatch = matchSkillsForDemand('Nghiên cứu nguồn web rồi viết đặc tả sản phẩm PRD mới');
  assert.ok(multiMatch);
  const ids = multiMatch.executionSequence.map((s) => s.id);
  assert.ok(ids.includes('skill_grounded_research'));
  assert.ok(ids.includes('skill_product_spec'));
  assert.ok(
    ids.indexOf('skill_grounded_research') < ids.indexOf('skill_product_spec'),
    'Prerequisite research skill must precede product spec skill',
  );
});

test('deriveRuntimeCapabilityMatrix and resolveSkillCatalog report honest limitations without faking readiness', () => {
  const unconfiguredMatrix = deriveRuntimeCapabilityMatrix({
    settings: { ...DEFAULT_SETTINGS, geminiApiKey: '', bridgeBaseUrl: '' },
    serverGeminiConfigured: false,
    bridgeConnected: false,
    isOnline: true,
    enabledSourcesCount: 0,
    webSearchEnabled: false,
    authSignedIn: false,
  });

  const docCap = unconfiguredMatrix.find((c) => c.id === 'cap_doc_tools');
  const bridgeCap = unconfiguredMatrix.find((c) => c.id === 'cap_bridge_pc');
  assert.equal(docCap?.status, 'unconfigured');
  assert.equal(bridgeCap?.status, 'unconfigured');

  const skills = resolveSkillCatalog(
    {
      settings: { ...DEFAULT_SETTINGS, geminiApiKey: '', bridgeBaseUrl: '' },
      serverGeminiConfigured: false,
      bridgeConnected: false,
      isOnline: true,
      enabledSourcesCount: 0,
      webSearchEnabled: false,
      authSignedIn: false,
    },
    [],
    [],
  );
  const buildSkill = skills.find((s) => s.id === 'skill_artifact_builder');
  const handoffSkill = skills.find((s) => s.id === 'skill_handoff_continuity');
  assert.equal(buildSkill?.evidenceStatus, 'BLOCKED');
  assert.equal(handoffSkill?.readinessStatus, 'ready');
});

test('Mission state machine enforces Executed != Verified != Accepted and UNKNOWN != PASS', () => {
  const mission = createMissionRecord({
    sessionId: 'sess_1',
    title: 'Kiểm thử Workspace v0.3',
    mode: 'ron',
    now: 1700000000000,
  });
  assert.match(mission.workId, /^RON-\d{8}-[A-Z0-9]{4}$/);
  assert.equal(mission.acceptedByHuman, false);

  // Cannot accept before real execution completes
  const earlyAccept = acceptMissionByHuman(mission);
  assert.equal(earlyAccept.ok, false);

  // Execution sets DONE (still not VERIFIED and not ACCEPTED)
  const executed = recordMissionExecution(mission, {
    status: 'completed',
    executor: 'gemini-4-hydrogen',
    skillId: 'skill_qa_gp07',
    evidence: 'Hoàn tất 2 bước công cụ tài liệu',
    now: 1700000005000,
  });
  assert.equal(executed.state, 'DONE');
  assert.equal(executed.acceptedByHuman, false);
  assert.equal(executed.stages.find((s) => s.id === 'stage_verify')?.state, 'UNKNOWN');

  // Explicit verification transitions stage_verify to VERIFIED (still not ACCEPTED)
  const verified = verifyMissionStage(
    executed,
    'stage_verify',
    'Đã đối chiếu nội dung trang và kết quả build',
    1700000010000,
  );
  assert.equal(verified.state, 'VERIFIED');
  assert.equal(verified.acceptedByHuman, false);

  // Explicit human decision transitions acceptedByHuman = true
  const accepted = acceptMissionByHuman(verified, 'Sẵn sàng chuyển sang bước triển khai.', 1700000015000);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.mission.acceptedByHuman, true);

  const handoffMd = buildMissionHandoffMarkdown(accepted.mission, 'Kế hoạch Tháng 12');
  assert.ok(handoffMd.includes(mission.workId));
  assert.ok(handoffMd.includes('ACCEPTED'));
  assert.ok(handoffMd.includes('Kế hoạch Tháng 12'));

  // Directive contains mode + single active skill only
  const directive = buildWorkspaceV3Directive({
    mode: 'ron',
    activeSkillId: 'skill_qa_gp07',
    workId: mission.workId,
  });
  assert.ok(directive.includes('R.O.N'));
  assert.ok(directive.includes('GP-07'));
  assert.ok(!directive.includes('Điều phối Nhiệm vụ E2E'));
});

test('v0.3.1 analyzeDemandWorkflow combines intent, context, and honest runtime limits', async () => {
  const { analyzeDemandWorkflow } = await import('./workspaceV3');
  const baseRuntime = {
    settings: { ...DEFAULT_SETTINGS, geminiApiKey: 'demo-key' },
    serverGeminiConfigured: true,
    bridgeConnected: false,
    isOnline: true,
    enabledSourcesCount: 2,
    webSearchEnabled: true,
    authSignedIn: false,
    isStaticHost: false,
  };

  const reviewRes = analyzeDemandWorkflow({
    demandText: 'Hãy kiểm định và phản biện rủi ro tài liệu này',
    hasActivePage: true,
    enabledSourcesCount: 0,
    webSearchEnabled: false,
    hasActiveArtifact: true,
    runtime: baseRuntime,
  });
  assert.ok(reviewRes);
  assert.equal(reviewRes.recommendedMode, 'review');
  assert.equal(reviewRes.runtimeReadiness, 'ready');

  const execStaticRes = analyzeDemandWorkflow({
    demandText: 'Chạy lệnh webhook kiểm tra trạng thái hệ thống',
    hasActivePage: false,
    enabledSourcesCount: 0,
    webSearchEnabled: false,
    hasActiveArtifact: false,
    runtime: { ...baseRuntime, isStaticHost: true },
  });
  assert.ok(execStaticRes);
  assert.equal(execStaticRes.recommendedMode, 'execute');
  assert.equal(execStaticRes.runtimeReadiness, 'limited');
});

test('v0.3.1 computeLineDiff computes accurate LCS added/removed/unchanged lines', async () => {
  const { computeLineDiff } = await import('./workspaceV3');
  const diff = computeLineDiff(
    'line 1\nline 2 old\nline 3\nline 4',
    'line 1\nline 2 new\nline 3\nline 4\nline 5 added',
  );
  assert.equal(diff.unchangedCount, 3);
  assert.equal(diff.removedCount, 1);
  assert.equal(diff.addedCount, 2);
  assert.ok(diff.entries.some((e) => e.type === 'removed' && e.text === 'line 2 old'));
  assert.ok(diff.entries.some((e) => e.type === 'added' && e.text === 'line 5 added'));
});

test('v0.3.1 computeContextProvenance and selectRelevantExcerpt track truncation and prioritize matching sections', async () => {
  const { computeContextProvenance } = await import('./workspaceV3');
  const { selectRelevantExcerpt } = await import('./logic');

  const longDoc = [
    '# Tổng quan dự án',
    'A'.repeat(250),
    '## Phần Ngân sách Quý 4',
    'Chi tiết ngân sách marketing và vận hành là 450 triệu đồng.',
    '## Phụ lục',
    'B'.repeat(250),
  ].join('\n\n');

  const excerpt = selectRelevantExcerpt(longDoc, 220, 'ngân sách quý 4');
  assert.equal(excerpt.truncated, true);
  assert.equal(excerpt.strategy, 'relevant_chunks');
  assert.ok(excerpt.text.includes('450 triệu đồng'));

  const prov = computeContextProvenance({
    activePage: {
      id: 'p1',
      projectId: null,
      title: 'Kế hoạch lớn',
      content: 'x'.repeat(25000),
      pinned: false,
      versions: [],
      createdAt: 1000,
      updatedAt: 2000,
    },
    includeActivePage: true,
    strictSourcesOnly: false,
    enabledSources: [],
    activeContexts: [],
    webSearchEnabled: true,
    activeSkillId: 'skill_qa_gp07',
    mission: null,
  });
  assert.equal(prov.anyTruncated, true);
  assert.equal(prov.entries[0].includedChars, 20000);
  assert.equal(prov.entries[0].totalChars, 25000);
});

test('v0.3.1 Mission Outcome Hub linking, receipts, and Learning Loop candidate deduplication', async () => {
  const { linkMissionAsset, recordMissionReceipt, proposeCapabilityCandidate } = await import('./workspaceV3');

  let mission = createMissionRecord({
    sessionId: 's_hub',
    title: 'Kiểm định phát hành v0.3.1',
    mode: 'auto',
    now: 1700000000000,
  });

  // Cannot propose capability before real execution/evidence
  const early = proposeCapabilityCandidate({ mission, existingCommands: [] });
  assert.equal(early.ok, false);

  mission = linkMissionAsset(mission, {
    pageId: 'page_1',
    artifactId: 'art_1',
    sourceNames: ['Spec.md'],
    nextAction: 'Kiểm tra diff trước khi nghiệm thu',
  });
  mission = recordMissionReceipt(mission, {
    action: 'append_document_section',
    executor: 'local_doc_tool',
    status: 'completed',
    summary: 'Đã chèn mục kiểm định',
  });
  mission = recordMissionExecution(mission, {
    status: 'completed',
    executor: 'gemini-4-hydrogen',
    evidence: 'Hoàn tất biên tập',
  });

  assert.deepEqual(mission.linkedPageIds, ['page_1']);
  assert.deepEqual(mission.linkedArtifactIds, ['art_1']);
  assert.equal(mission.executionReceipts?.length, 1);

  const proposed = proposeCapabilityCandidate({
    mission,
    existingCommands: [
      {
        id: 'cmd_1',
        trigger: '/brief',
        label: 'Tóm tắt nhanh',
        description: '',
        template: '',
        createdAt: 1000,
      },
    ],
    customTrigger: '/brief',
  });
  assert.equal(proposed.ok, true);
  assert.equal(proposed.candidate?.status, 'CANDIDATE');
  assert.ok(proposed.candidate?.duplicateOf?.includes('/brief'));
});

test('v0.4 Context Basket provenance reports source, lastSyncLabel, and confidenceLevel/score for all items including attachments', async () => {
  const { computeContextProvenance } = await import('./workspaceV3');
  const now = 1_750_000_000_000;

  const prov = computeContextProvenance({
    activePage: {
      id: 'p_fresh',
      projectId: 'proj_1',
      title: 'Kế hoạch vận hành Q1',
      content: 'Nội dung ngắn gọn đầy đủ',
      pinned: false,
      versions: [],
      createdAt: now - 30_000,
      updatedAt: now - 10_000,
    },
    includeActivePage: true,
    strictSourcesOnly: false,
    enabledSources: [
      {
        id: 'src_1',
        projectId: 'proj_1',
        name: 'BaoCao.pdf',
        fileType: 'pdf',
        content: 'Chi tiết số liệu quý 1',
        charCount: 23,
        enabled: true,
        createdAt: now - 120_000,
      },
    ],
    activeContexts: [],
    webSearchEnabled: true,
    activeSkillId: null,
    mission: null,
    attachments: [
      {
        id: 'att_1',
        name: 'notes.md',
        mimeType: 'text/markdown',
        size: 120,
        textContent: 'Ghi chú đính kèm',
      },
    ],
    now,
  });

  assert.equal(prov.entries.length, 4); // page + source + attachment + web
  const pageEntry = prov.entries.find((e) => e.id === 'page:p_fresh');
  assert.ok(pageEntry);
  assert.equal(pageEntry.confidenceLevel, 'high');
  assert.ok(pageEntry.confidenceScore >= 85);
  assert.ok(pageEntry.lastSyncLabel.length > 0);
  assert.ok(pageEntry.sourceOrigin.includes('Document Canvas'));

  const webEntry = prov.entries.find((e) => e.sourceKind === 'web_search');
  assert.ok(webEntry);
  assert.equal(webEntry.confidenceLevel, 'medium');
  assert.ok(prov.overallConfidenceScore > 0);
});

test('v0.4 aggregateMissionWorkspace aggregates active chat, relevant docs, selected skills, execution logs, and artifact states', async () => {
  const { aggregateMissionWorkspace } = await import('./workspaceV3');
  const mission = createMissionRecord({
    sessionId: 'sess_agg',
    title: 'Kiểm định kế hoạch Tháng 12',
    mode: 'ron',
    selectedSkillIds: ['skill_qa_gp07'],
    now: 10_000,
  });

  const agg = aggregateMissionWorkspace({
    mission,
    activeSession: {
      id: 'sess_agg',
      title: 'Thảo luận Kế hoạch Tháng 12',
      projectId: 'proj_ops_dec',
      pinned: false,
      messages: [
        { id: 'm1', role: 'user', content: 'Kiểm tra kế hoạch tháng 12', createdAt: 10_100 },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Đã kiểm tra xong',
          createdAt: 10_200,
          toolSteps: [
            {
              id: 'ts1',
              name: 'append_document_section',
              label: 'Chèn mục phân tích',
              target: 'page_1',
              params: {},
              status: 'completed',
              resultSummary: 'Thành công',
              timestamp: 10_150,
            },
          ],
        },
      ],
      draft: '',
      model: 'auto',
      roleId: null,
      webSearchEnabled: false,
      strictSourcesOnly: false,
      activeContextIds: [],
      createdAt: 10_000,
      updatedAt: 10_200,
    },
    activePage: {
      id: 'page_1',
      projectId: 'proj_ops_dec',
      title: 'Kế hoạch Tháng 12',
      content: 'Nội dung',
      pinned: true,
      versions: [],
      createdAt: 9_000,
      updatedAt: 10_000,
    },
    activeSkillId: 'skill_qa_gp07',
    pages: [
      {
        id: 'page_1',
        projectId: 'proj_ops_dec',
        title: 'Kế hoạch Tháng 12',
        content: 'Nội dung',
        pinned: true,
        versions: [],
        createdAt: 9_000,
        updatedAt: 10_000,
      },
      {
        id: 'page_2',
        projectId: 'proj_ops_dec',
        title: 'Báo cáo kiểm định tháng 12',
        content: 'Báo cáo liên quan',
        pinned: false,
        versions: [],
        createdAt: 9_500,
        updatedAt: 10_050,
      },
    ],
    artifacts: [
      {
        id: 'art_1',
        sessionId: 'sess_agg',
        messageId: 'm2',
        title: 'Checklist QA',
        kind: 'markdown',
        language: 'markdown',
        currentVersion: 1,
        versions: [{ version: 1, content: '- [x] OK', createdAt: 10_200 }],
        verificationState: 'VERIFIED',
        acceptedByHuman: false,
        updatedAt: 10_200,
      },
    ],
    auditLogs: [
      {
        id: 'aud_1',
        action: 'bridge:health',
        target: 'localhost',
        decision: 'approved',
        detail: 'OK',
        timestamp: 10_250,
      },
    ],
    pipelineRuns: [],
  });

  assert.equal(agg.chatSummary.messageCount, 2);
  assert.equal(agg.linkedDocuments.length + agg.suggestedDocuments.length, 2);
  assert.ok(agg.selectedSkills.some((s) => s.id === 'skill_qa_gp07'));
  assert.ok(agg.executionLogs.length >= 2);
  assert.equal(agg.artifactStates.length, 1);
  assert.equal(agg.artifactStates[0].state, 'VERIFIED');
});

test('v0.4 forkSessionFromMessage branches thread up to chosen AI reply while preserving full context', async () => {
  const { forkSessionFromMessage } = await import('./workspaceV3');
  const source = {
    id: 'sess_orig',
    title: 'Kế hoạch sản phẩm',
    projectId: 'proj_1',
    pinned: true,
    messages: [
      { id: 'u1', role: 'user' as const, content: 'Câu hỏi 1', createdAt: 1000 },
      { id: 'a1', role: 'assistant' as const, content: 'Trả lời 1', createdAt: 2000 },
      { id: 'u2', role: 'user' as const, content: 'Câu hỏi 2', createdAt: 3000 },
      { id: 'a2', role: 'assistant' as const, content: 'Trả lời 2', createdAt: 4000 },
    ],
    draft: 'Đang soạn dở…',
    model: 'gemini-4-carbon',
    roleId: 'role_gp07',
    webSearchEnabled: true,
    strictSourcesOnly: true,
    activeContextIds: ['ctx_1', 'ctx_2'],
    experienceMode: 'review' as const,
    activeSkillId: 'skill_qa_gp07',
    includeActivePageContext: true,
    createdAt: 1000,
    updatedAt: 4000,
  };

  let seq = 1;
  const forked = forkSessionFromMessage({
    sourceSession: source,
    messageId: 'a1',
    newSessionId: 'sess_fork_1',
    idFactory: () => `fork_msg_${seq++}`,
    now: 5000,
  });

  assert.ok(forked);
  assert.equal(forked.id, 'sess_fork_1');
  assert.equal(forked.messages.length, 2);
  assert.equal(forked.messages[1].content, 'Trả lời 1');
  assert.notEqual(forked.messages[1].id, 'a1');
  assert.equal(forked.projectId, 'proj_1');
  assert.equal(forked.model, 'gemini-4-carbon');
  assert.equal(forked.roleId, 'role_gp07');
  assert.equal(forked.webSearchEnabled, true);
  assert.equal(forked.strictSourcesOnly, true);
  assert.deepEqual(forked.activeContextIds, ['ctx_1', 'ctx_2']);
  assert.equal(forked.experienceMode, 'review');
  assert.equal(forked.activeSkillId, 'skill_qa_gp07');
  assert.equal(forked.draft, '');
  assert.ok(forked.title.startsWith('Nhánh · '));
  // Original session untouched
  assert.equal(source.messages.length, 4);
});


