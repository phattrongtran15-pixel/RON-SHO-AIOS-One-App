import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { WorkspacePage } from './types';
import { SKILL_CATALOG } from './workspaceV3';
import {
  addHumanAnnotation,
  computeCapabilityUpliftComparison,
  createLearningSession,
  createReplayRun,
  evaluateReplayPreflight,
  executeNextReplayStep,
  exportSkillCandidateBundle,
  extractWorkflowFromRecording,
  generateSkillCandidateContract,
  recordExperienceEvent,
  sanitizeSensitiveText,
  type ReplayExecutionAdapter,
} from './teachTask';

function createMemoryWorkspaceAdapter(initialPages: WorkspacePage[] = []) {
  const store = new Map<string, WorkspacePage>();
  for (const p of initialPages) store.set(p.id, { ...p });
  let counter = 1;

  const adapter: ReplayExecutionAdapter = {
    getPageById: async (id) => store.get(id),
    createPage: async (title, content) => {
      const id = `page_replay_${counter++}`;
      const page: WorkspacePage = {
        id,
        projectId: 'proj_test',
        title,
        content,
        tags: ['Teach-Replay'],
        pinned: false,
        highPriority: false,
        versions: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      store.set(id, page);
      return page;
    },
    updatePage: async (id, patch) => {
      const existing = store.get(id);
      if (!existing) throw new Error(`Page ${id} not found`);
      const next = { ...existing, ...patch };
      store.set(id, next);
      return next;
    },
    exportMarkdown: async (page) => `# ${page.title}\n\n${page.content}`,
  };

  return { adapter, store };
}

function buildDemonstratedSession() {
  let s = createLearningSession({
    id: 'learn_case_a',
    name: 'Tạo báo cáo & checklist tuần',
    purpose: 'Học quy trình tạo tài liệu Markdown kèm checklist và xác minh tệp xuất',
    desiredOutcome: 'Tài liệu mới có tiêu đề, nội dung, checklist [x], bản lưu và tệp .md khớp 100%',
    completionCondition: 'Đọc lại tệp .md khớp tiêu đề, nội dung và mục checklist đã tick',
    now: 1000,
  });

  const events: Array<Parameters<typeof recordExperienceEvent>[1]> = [
    {
      targetContext: 'Document Workspace',
      actionType: 'create_document',
      semanticTarget: 'Tạo tài liệu A',
      inputRef: 'Tài liệu A',
      beforeState: '3 trang',
      afterState: '4 trang (page_a)',
      expectedEffect: 'Tạo trang mới',
      actualObservedEffect: 'Đã tạo page_a',
      permissionScope: 'local',
      evidenceRef: 'page:page_a',
      timestamp: 2000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'set_title',
      semanticTarget: 'Đặt tiêu đề A',
      inputRef: 'Báo cáo tuần A',
      beforeState: 'trống',
      afterState: 'Báo cáo tuần A',
      expectedEffect: 'Lưu tiêu đề',
      actualObservedEffect: 'Đã lưu tiêu đề A',
      permissionScope: 'local',
      evidenceRef: 'page:page_a',
      timestamp: 3000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'set_content',
      semanticTarget: 'Nhập nội dung A',
      inputRef: 'Nội dung tổng hợp tuần A',
      beforeState: '0 ký tự',
      afterState: '24 ký tự',
      expectedEffect: 'Lưu nội dung',
      actualObservedEffect: 'Đã lưu nội dung A',
      permissionScope: 'local',
      evidenceRef: 'page:page_a',
      timestamp: 4000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'generate_checklist',
      semanticTarget: 'Tạo 3 mục checklist',
      inputRef: '- [ ] Việc 1\n- [ ] Việc 2',
      beforeState: '0 mục',
      afterState: '2 mục',
      expectedEffect: 'Thêm checklist',
      actualObservedEffect: 'Đã thêm 2 mục checklist',
      permissionScope: 'local',
      evidenceRef: 'page:page_a',
      timestamp: 5000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'toggle_checklist_item',
      semanticTarget: 'Tick mục #1',
      inputRef: '0',
      beforeState: '[ ]',
      afterState: '[x]',
      expectedEffect: 'Chuyển sang [x]',
      actualObservedEffect: 'Đã chuyển sang [x]',
      permissionScope: 'local',
      evidenceRef: 'page:page_a#check-0',
      timestamp: 6000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'save_document',
      semanticTarget: 'Lưu phiên bản v1',
      inputRef: 'v1',
      beforeState: '0 phiên bản',
      afterState: '1 phiên bản',
      expectedEffect: 'Lưu revision',
      actualObservedEffect: 'Đã lưu v1',
      permissionScope: 'local',
      evidenceRef: 'page:page_a@v1',
      timestamp: 7000,
    },
    {
      targetContext: 'Document Workspace',
      actionType: 'export_markdown',
      semanticTarget: 'Xuất tệp Markdown',
      inputRef: 'bao-cao-tuan-a.md',
      beforeState: 'page_a',
      afterState: 'bao-cao-tuan-a.md',
      expectedEffect: 'Xuất tệp .md',
      actualObservedEffect: 'Đã xuất .md',
      permissionScope: 'local',
      evidenceRef: 'export:bao-cao-tuan-a.md',
      timestamp: 8000,
    },
  ];

  for (const ev of events) {
    s = recordExperienceEvent(s, ev);
  }
  s = addHumanAnnotation(s, s.events[1].eventId, 'rule', 'Tiêu đề không được để trống', 8100);
  s = addHumanAnnotation(s, s.events[6].eventId, 'assertion', 'Tệp xuất ra phải chứa mục [x]', 8200);
  return s;
}

describe('RON-SHO v0.4 Teach a Task & Capability Learning (T01–T12)', () => {
  it('T11: redacts passwords, OTPs, Bearer tokens, JWTs, and API keys before saving events', () => {
    const raw = 'password=MySecret99 AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234 Bearer tok_abc12345 otp:482910';
    const { sanitized, redactedFields } = sanitizeSensitiveText(raw);
    assert.ok(!sanitized.includes('MySecret99'));
    assert.ok(!sanitized.includes('AIzaSyAbCdEf'));
    assert.ok(!sanitized.includes('tok_abc12345'));
    assert.ok(!sanitized.includes('482910'));
    assert.ok(redactedFields.includes('google_api_key'));
    assert.ok(redactedFields.includes('bearer_token'));
    assert.ok(redactedFields.includes('credential_assignment'));

    let s = createLearningSession({
      id: 'learn_sec',
      name: 'Secret test',
      purpose: 'Verify redaction',
      desiredOutcome: 'No secrets stored',
      completionCondition: 'Redacted',
    });
    s = recordExperienceEvent(s, {
      targetContext: 'Document Workspace',
      actionType: 'set_content',
      semanticTarget: 'API key test',
      inputRef: 'api_key=sk-1234567890abcdefghijklmnop',
      beforeState: 'empty',
      afterState: 'Bearer secret_xyz_token_999',
      expectedEffect: 'save',
      actualObservedEffect: 'saved',
      permissionScope: 'local',
      evidenceRef: 'page:1',
    });
    assert.ok(!s.events[0].inputRef.includes('sk-1234567890'));
    assert.ok(!s.events[0].afterState.includes('secret_xyz_token_999'));
    assert.ok((s.events[0].redactedFields?.length ?? 0) >= 2);
  });

  it('T01–T04: records 13-field events, preserves annotations, extracts OBSERVED/INFERRED workflow & 16-field DRAFT skill candidate with 6 export files', () => {
    const s = buildDemonstratedSession();
    assert.equal(s.events.length, 7);
    assert.equal(s.events[1].annotations[0].kind, 'rule');
    assert.equal(s.events[6].annotations[0].kind, 'assertion');

    const steps = extractWorkflowFromRecording(s);
    assert.equal(steps.length, 8); // 7 observed + 1 inferred verify_export
    assert.equal(steps[0].origin, 'OBSERVED');
    assert.equal(steps[7].actionType, 'verify_export');
    assert.equal(steps[7].origin, 'INFERRED');

    const withSteps = { ...s, extractedSteps: steps, workflowVersion: 1 };
    const candidate = generateSkillCandidateContract(withSteps, SKILL_CATALOG);
    assert.equal(candidate.status, 'DRAFT');
    assert.equal(candidate.versionAndProvenance.acceptedByHuman, false);
    assert.equal(candidate.versionAndProvenance.routineEnabled, false);
    assert.equal(candidate.reuseRecommendation, 'extend_existing');
    assert.equal(candidate.matchedExistingSkillId, 'skill_product_spec');

    const bundle = exportSkillCandidateBundle(withSteps, candidate);
    assert.deepEqual(Object.keys(bundle).sort(), [
      'EVIDENCE.json',
      'HANDOFF.md',
      'INPUT_SCHEMA.json',
      'SKILL.md',
      'TEST_SPEC.json',
      'WORKFLOW.json',
    ]);
    assert.ok(bundle['SKILL.md'].includes('DRAFT'));
    assert.ok(bundle['HANDOFF.md'].includes('Routine Auto-Enabled:** NO'));
  });

  it('T05/T06 (Replay B): replays learned workflow on completely different dataset B without mutating original document A and reaches VERIFIED', async () => {
    const docA: WorkspacePage = {
      id: 'page_doc_a',
      projectId: 'proj_test',
      title: 'Tài liệu gốc A',
      content: 'Nội dung gốc A không được thay đổi',
      pinned: false,
      highPriority: false,
      versions: [],
      createdAt: 100,
      updatedAt: 100,
    };
    const { adapter, store } = createMemoryWorkspaceAdapter([docA]);

    const base = buildDemonstratedSession();
    const steps = extractWorkflowFromRecording(base);
    const session = { ...base, extractedSteps: steps, workflowVersion: 1 };

    let run = createReplayRun({
      runId: 'run_b',
      session,
      mode: 'run_all',
      inputs: {
        documentTitle: 'Kế hoạch kiểm thử B',
        documentContent: 'Nội dung hoàn toàn mới cho kịch bản B.',
        checklist: ['Mục B1', 'Mục B2', 'Mục B3'],
        checkItemIndex: 1,
        permissionGranted: true,
        runtimeAvailable: true,
      },
      now: 10000,
    });

    while (run.status === 'running') {
      run = await executeNextReplayStep(run, steps, adapter, { now: 11000 });
    }

    assert.equal(run.status, 'verified');
    assert.ok(run.createdPageId && run.createdPageId !== docA.id);
    assert.equal(store.get(docA.id)?.content, 'Nội dung gốc A không được thay đổi');
    const createdB = store.get(run.createdPageId);
    assert.ok(createdB);
    assert.equal(createdB.title, 'Kế hoạch kiểm thử B');
    assert.ok(createdB.content.includes('- [x] Mục B2'));
    assert.ok(run.exportedMarkdown?.includes('# Kế hoạch kiểm thử B'));
  });

  it('T07/T08 (Negative Test C): blocks safely before writing on missing input, missing target, or missing permission', () => {
    const base = buildDemonstratedSession();
    const steps = extractWorkflowFromRecording(base);

    const missingTitle = evaluateReplayPreflight(steps, {
      documentTitle: '   ',
      documentContent: 'OK',
      checklist: ['Item 1'],
      checkItemIndex: 0,
      permissionGranted: true,
    });
    assert.equal(missingTitle.ok, false);
    if (!missingTitle.ok) assert.equal(missingTitle.failure.blockerCategory, 'missing_required_input');

    const missingTarget = evaluateReplayPreflight(
      steps,
      {
        documentTitle: 'OK',
        documentContent: 'OK',
        checklist: ['Item 1'],
        checkItemIndex: 0,
        requireExistingTarget: true,
        targetPageId: 'page_nonexistent',
        permissionGranted: true,
      },
      new Set(['page_doc_a']),
    );
    assert.equal(missingTarget.ok, false);
    if (!missingTarget.ok) assert.equal(missingTarget.failure.blockerCategory, 'target_not_found');

    const noPerm = evaluateReplayPreflight(steps, {
      documentTitle: 'OK',
      documentContent: 'OK',
      checklist: ['Item 1'],
      checkItemIndex: 0,
      permissionGranted: false,
    });
    assert.equal(noPerm.ok, false);
    if (!noPerm.ok) assert.equal(noPerm.failure.blockerCategory, 'missing_permission');
  });

  it('T09 (Recovery Test D): pauses at checkpoint, resumes idempotently without duplicating created page, and records capability uplift', async () => {
    const { adapter, store } = createMemoryWorkspaceAdapter([]);
    const base = buildDemonstratedSession();
    const steps = extractWorkflowFromRecording(base);
    const session = { ...base, extractedSteps: steps, workflowVersion: 1 };

    let run = createReplayRun({
      runId: 'run_d_recovery',
      session,
      mode: 'run_all',
      inputs: {
        documentTitle: 'Tài liệu phục hồi D',
        documentContent: 'Kiểm thử tạm dừng checkpoint và khôi phục an toàn.',
        checklist: ['Bước D1', 'Bước D2'],
        checkItemIndex: 0,
        permissionGranted: true,
      },
      now: 20000,
    });

    // Run until checkpoint pause (generate_checklist has checkpoint: true)
    while (run.status === 'running') {
      run = await executeNextReplayStep(run, steps, adapter, { pauseOnCheckpoint: true, now: 21000 });
    }
    assert.equal(run.status, 'paused_checkpoint');
    assert.equal(store.size, 1);
    const pageIdBeforeReload = run.createdPageId;

    // Simulate reload: serialize & deserialize run state, then resume from checkpoint
    const reloadedRun = JSON.parse(JSON.stringify(run));
    reloadedRun.status = 'running';
    reloadedRun.metrics.recoveredFromCheckpoint = true;

    let resumed = reloadedRun;
    while (resumed.status === 'running') {
      resumed = await executeNextReplayStep(resumed, steps, adapter, {
        pauseOnCheckpoint: false,
        now: 22000,
      });
    }

    assert.equal(resumed.status, 'verified');
    assert.equal(store.size, 1); // Zero duplicate page created!
    assert.equal(resumed.createdPageId, pageIdBeforeReload);

    const uplift = computeCapabilityUpliftComparison({
      ...session,
      replayRuns: [resumed],
    });
    assert.equal(uplift.manualHumanActions, 7);
    assert.equal(uplift.replayAvgHumanActions, 1);
    assert.equal(uplift.recoverySuccessCount, 1);
    assert.equal(uplift.verificationCoveragePct, 100);
  });

  it('T10: stops at Human Takeover gate and enforces max 2 retries -> BLOCKED on repeated failure', async () => {
    const { adapter } = createMemoryWorkspaceAdapter([]);
    const base = buildDemonstratedSession();
    const steps = extractWorkflowFromRecording(base).map((s) =>
      s.actionType === 'save_document' ? { ...s, requiresHuman: true } : s,
    );
    const session = { ...base, extractedSteps: steps, workflowVersion: 1 };

    let run = createReplayRun({
      runId: 'run_human',
      session,
      mode: 'run_all',
      inputs: {
        documentTitle: 'Test Human Gate',
        documentContent: 'Body',
        checklist: ['Only 1 item'],
        checkItemIndex: 0,
      },
    });

    while (run.status === 'running') {
      run = await executeNextReplayStep(run, steps, adapter);
    }
    assert.equal(run.status, 'human_required');
    assert.ok(run.humanTakeover?.blockedStepLabel);

    // Retry limit test: invalid checkItemIndex = 5 -> 1st fail = 'failed', 2nd fail = 'blocked'
    let failRun = createReplayRun({
      runId: 'run_retry_limit',
      session,
      mode: 'run_all',
      inputs: {
        documentTitle: 'Fail Index',
        documentContent: 'Body',
        checklist: ['Item 1'],
        checkItemIndex: 5,
      },
    });
    while (failRun.status === 'running') {
      failRun = await executeNextReplayStep(failRun, steps, adapter);
    }
    assert.equal(failRun.status, 'failed');
    failRun = await executeNextReplayStep({ ...failRun, status: 'running' }, steps, adapter);
    assert.equal(failRun.status, 'blocked');
    assert.equal(failRun.retryCountByStep[failRun.failureDetail!.stepId], 2);
  });
});
