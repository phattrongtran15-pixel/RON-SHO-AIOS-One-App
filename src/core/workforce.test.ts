import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AiRole, AppSettings } from './types';
import {
  attributeExecutionFailure,
  buildReplacementApproval,
  buildSpecialistHandoff,
  deriveDefaultProfileForRole,
  draftRecruiterProposal,
  matchSpecialistForDemand,
  preflightWorkforceDispatch,
  type WorkforceAssignment,
} from './workforce';

const SAMPLE_ROLES: AiRole[] = [
  {
    id: 'role_ronsho',
    name: 'Trợ lý RON-SHO',
    description: 'Trợ lý tổng hợp tối giản, chính xác.',
    systemPrompt: 'Trình bày ngắn gọn, rõ cấu trúc.',
    isDefault: true,
    createdAt: 1000,
  },
  {
    id: 'role_gp07',
    name: 'Phản biện GP-07',
    description: 'Phản biện sắc bén, soi lỗ hổng logic, rủi ro và giả định ẩn.',
    systemPrompt: 'Chuyên gia phản biện GP-07 đánh giá rủi ro và lỗ hổng logic.',
    isDefault: false,
    createdAt: 2000,
  },
];

const READY_SETTINGS: AppSettings = {
  id: 'primary',
  theme: 'dark',
  activeProvider: 'gemini',
  defaultModel: 'auto',
  geminiApiKey: '',
  bridgeBaseUrl: '',
  bridgeToken: '',
  ollamaBaseUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  enableAgentTools: true,
  liveVoiceName: 'Zephyr',
};

describe('RON-SHO v0.4 One-App Workforce Experience (A01–A10)', () => {
  it('A01: matches existing eligible specialist without recruiting unnecessarily', () => {
    const res = matchSpecialistForDemand(
      'Hãy phản biện lỗ hổng logic và rủi ro trong kế hoạch Q1',
      SAMPLE_ROLES,
      {},
      {
        settings: READY_SETTINGS,
        serverGeminiConfigured: true,
        bridgeConnected: null,
        isOnline: true,
      },
    );
    assert.equal(res.matched, true);
    assert.equal(res.role?.id, 'role_gp07');
    assert.equal(res.gapSummary, null);
  });

  it('A02/A03: identifies genuine capability gap and drafts least-privilege Recruiter proposal as role_template', () => {
    const res = matchSpecialistForDemand(
      'Kiểm toán hợp đồng pháp lý sở hữu trí tuệ quốc tế',
      SAMPLE_ROLES,
      {},
      {
        settings: READY_SETTINGS,
        serverGeminiConfigured: true,
        bridgeConnected: null,
        isOnline: true,
      },
    );
    assert.equal(res.matched, false);
    assert.ok(res.gapSummary);

    const proposal = draftRecruiterProposal({
      demand: 'Kiểm toán hợp đồng pháp lý sở hữu trí tuệ quốc tế',
      gapReason: res.gapSummary!,
      now: 5000,
    });
    assert.equal(proposal.lifecycle, 'role_template');
    assert.ok(proposal.antiJob.length > 10);
    assert.ok(proposal.allowedTools.length > 0);
    assert.ok(proposal.authorityScope.toLowerCase().includes('least-privilege'));
  });

  it('A04/A09: Fail-Right preflight returns NOT_RUN when offline or missing API key and BLOCKED when role is suspended', () => {
    const role = SAMPLE_ROLES[1];
    const profile = deriveDefaultProfileForRole(role);

    const noKey = preflightWorkforceDispatch(role, profile, {
      settings: READY_SETTINGS,
      serverGeminiConfigured: false,
      bridgeConnected: null,
      isOnline: true,
    });
    assert.equal(noKey.ok, false);
    if (!noKey.ok) {
      assert.equal(noKey.status, 'NOT_RUN');
      assert.ok(noKey.recoveryAction.length > 5);
    }

    const suspended = preflightWorkforceDispatch(
      role,
      { ...profile, suspended: true },
      {
        settings: READY_SETTINGS,
        serverGeminiConfigured: true,
        bridgeConnected: null,
        isOnline: true,
      },
    );
    assert.equal(suspended.ok, false);
    if (!suspended.ok) assert.equal(suspended.status, 'BLOCKED');
  });

  it('A07: Auditor separates infrastructure/network/quota/permission faults from worker defect (penalizeWorker = false)', () => {
    const netEval = attributeExecutionFailure({
      assignmentId: 'assign_1',
      roleId: 'role_gp07',
      errorMessage: 'Failed to fetch: HTTP 429 quota exceeded',
      now: 6000,
    });
    assert.equal(netEval.attribution, 'quota_provider');
    assert.equal(netEval.penalizeWorker, false);
    assert.equal(netEval.recommendation, 'fix_infrastructure');

    const permEval = attributeExecutionFailure({
      assignmentId: 'assign_2',
      roleId: 'role_gp07',
      errorMessage: '403 APPROVAL_REQUIRED thiếu quyền thực thi',
      now: 6001,
    });
    assert.equal(permEval.attribution, 'permission_error');
    assert.equal(permEval.penalizeWorker, false);

    const defectEval = attributeExecutionFailure({
      assignmentId: 'assign_3',
      roleId: 'role_gp07',
      errorMessage: 'Đầu ra sai định dạng yêu cầu dù đủ ngữ cảnh',
      now: 6002,
    });
    assert.equal(defectEval.attribution, 'worker_defect');
    assert.equal(defectEval.penalizeWorker, true);
  });

  it('A05 & A08: preserves workId, artifact/version, checkpoint, and completedSideEffects across Handoff and Safe Replacement', () => {
    const assignment: WorkforceAssignment = {
      id: 'assign_10',
      workId: 'SANDBOX-W10',
      demand: 'Phân tích kế hoạch Q1',
      roleId: 'role_ronsho',
      specialistName: 'Trợ lý RON-SHO',
      status: 'DONE',
      receipt: {
        id: 'rcpt_1',
        executor: 'Gemini Cloud Gateway',
        timestamp: 7000,
        evidenceNote: 'OK',
      },
      outputSummary: 'Bản phân tích v1',
      artifactId: 'art_1',
      artifactVersion: 2,
      checkpointStep: 3,
      completedSideEffects: ['draft_created', 'table_checked'],
      failureReason: null,
      recoveryAction: null,
      createdAt: 7000,
      updatedAt: 7000,
    };

    const handoff = buildSpecialistHandoff({
      assignment,
      fromRole: SAMPLE_ROLES[0],
      toRole: SAMPLE_ROLES[1],
      sourceContext: 'Bản phân tích v1',
      remainingWork: 'Soi lỗ hổng logic GP-07',
      now: 7100,
    });
    assert.equal(handoff.sourceWorkId, 'SANDBOX-W10');
    assert.equal(handoff.artifactId, 'art_1');
    assert.equal(handoff.artifactVersion, 2);
    assert.equal(handoff.recipientReadBack, null);

    const repl = buildReplacementApproval({
      oldAssignment: assignment,
      newRole: SAMPLE_ROLES[1],
      reason: 'Chuyển sang chuyên gia phản biện',
      now: 7200,
    });
    assert.equal(repl.status, 'pending');
    assert.equal(repl.replacement?.preservedArtifactId, 'art_1');
    assert.equal(repl.replacement?.preservedCheckpointStep, 3);
    assert.deepEqual(repl.replacement?.completedSideEffects, ['draft_created', 'table_checked']);
  });
});
