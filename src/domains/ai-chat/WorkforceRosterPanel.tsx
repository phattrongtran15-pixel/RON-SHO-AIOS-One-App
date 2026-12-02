import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bot,
  Check,
  CheckCircle2,
  PauseCircle,
  Play,
  PlayCircle,
  Scale,
  Shield,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { streamAiResponse } from '../../core/aiGateway';
import { syncTeamBotToCloud } from '../../core/cloudSync';
import { createId, db, getOrInitWorkforceState, logAudit } from '../../core/db';
import { normalizeBotHandle, type TeamBotProfile } from '../../core/teamBotRooms';
import type { AiRole, AppSettings } from '../../core/types';
import {
  attributeExecutionFailure,
  buildReplacementApproval,
  buildSpecialistHandoff,
  deriveDefaultProfileForRole,
  draftRecruiterProposal,
  LIFECYCLE_LABELS,
  matchSpecialistForDemand,
  preflightWorkforceDispatch,
  type PendingWorkforceApproval,
  type SpecialistMatchResult,
  type WorkforceAssignment,
  type WorkforceWorkspaceRecord,
} from '../../core/workforce';

interface WorkforceRosterPanelProps {
  roles: AiRole[];
  settings: AppSettings;
  serverGeminiConfigured?: boolean;
  bridgeConnected?: boolean | null;
  authUser?: User | null;
  onOpenBotRoom?: () => void;
  onOpenArenaWithComparison?: (params: {
    prompt: string;
    leftRoleId: string;
    rightRoleId: string;
  }) => void;
  onNotify: (msg: string) => void;
}

const ASSIGNMENT_STATUS_STYLE: Record<WorkforceAssignment['status'], string> = {
  PENDING_APPROVAL: 'text-[var(--accent-rust)]',
  ASSIGNED: 'text-[var(--text-primary)]',
  RUNNING: 'text-[var(--accent-primary)]',
  BLOCKED: 'text-red-500',
  NOT_RUN: 'text-[var(--accent-rust)]',
  DONE: 'text-[var(--accent-primary)]',
  VERIFIED: 'text-[var(--accent-primary)]',
  HANDED_OFF: 'text-[var(--text-secondary)]',
  REPLACED: 'text-[var(--text-muted)]',
};

export const WorkforceRosterPanel: React.FC<WorkforceRosterPanelProps> = ({
  roles,
  settings,
  serverGeminiConfigured = false,
  bridgeConnected = null,
  authUser = null,
  onOpenBotRoom,
  onOpenArenaWithComparison,
  onNotify,
}) => {
  const wfRecord = useLiveQuery(() => db.workforce_state.get('primary'), []);

  // Ensure primary workforce record exists in IndexedDB
  useEffect(() => {
    void getOrInitWorkforceState();
  }, []);

  const [demandInput, setDemandInput] = useState('');
  const [matchResult, setMatchResult] = useState<SpecialistMatchResult | null>(null);
  const [dispatching, setDispatching] = useState(false);

  // Handoff state
  const [handoffTargetRoleId, setHandoffTargetRoleId] = useState<string>('');
  const [handoffRemaining, setHandoffRemaining] = useState(
    'Đối chiếu lỗ hổng logic & xác nhận tiêu chí đầu ra trên tài liệu.',
  );
  const [readBackInput, setReadBackInput] = useState<Record<string, string>>({});

  // Replace state
  const [replaceTargetRoleId, setReplaceTargetRoleId] = useState<string>('');
  const [replaceReason, setReplaceReason] = useState(
    'Chuyển sang chuyên gia phù hợp hơn nhưng giữ nguyên tài liệu & checkpoint đã xong.',
  );

  // Audition rubric
  const [auditionLeftRoleId, setAuditionLeftRoleId] = useState<string>(roles[0]?.id ?? '');
  const [auditionRightRoleId, setAuditionRightRoleId] = useState<string>(
    roles[1]?.id ?? roles[0]?.id ?? '',
  );
  const [auditionPrompt, setAuditionPrompt] = useState(
    'Phân tích 3 rủi ro vận hành chính và đề xuất kế hoạch kiểm chứng 7 ngày cho dự án hiện tại.',
  );

  const state: WorkforceWorkspaceRecord | null = wfRecord ?? null;

  const runtimeCheck = useMemo(
    () => ({
      settings,
      serverGeminiConfigured,
      bridgeConnected,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    }),
    [settings, serverGeminiConfigured, bridgeConnected],
  );

  const getProfile = (role: AiRole) =>
    state?.profiles[role.id] ?? deriveDefaultProfileForRole(role);

  const saveWorkforce = async (next: WorkforceWorkspaceRecord) => {
    await db.workforce_state.put({ ...next, updatedAt: Date.now() });
  };

  const handlePromoteRoleToTeamBot = async (role: AiRole) => {
    const profile = getProfile(role);
    const botId = `bot_role_${role.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const existingBot = await db.team_bots.get(botId);
    const now = Date.now();
    const handle = normalizeBotHandle(role.name);
    const bot: TeamBotProfile = existingBot
      ? {
          ...existingBot,
          name: role.name,
          specialty: role.description || profile.job,
          systemPrompt: role.systemPrompt,
          updatedAt: now,
        }
      : {
          id: botId,
          name: role.name,
          handle,
          specialty: role.description || profile.job,
          description: profile.job,
          isPrimary: false,
          systemPrompt: role.systemPrompt,
          keywords: `${role.name} ${role.description}`
            .toLowerCase()
            .split(/[\s,&/]+/)
            .filter((w) => w.length >= 2)
            .slice(0, 12),
          allowedTools: profile.allowedTools.slice(0, 10),
          attachedDocIds: [],
          credentialsScope: profile.authorityScope || 'workspace:read',
          memories: [
            {
              id: createId('mem'),
              content: `Nhiệm vụ cốt lõi: ${profile.job}`.slice(0, 320),
              source: 'manual',
              pinned: true,
              createdAt: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
    await db.team_bots.put(bot);
    if (authUser?.emailVerified) {
      void syncTeamBotToCloud(authUser, bot).catch(() => {});
    }
    onNotify(`Đã đưa ${bot.handle} vào hệ thống Team Bot (có Bộ nhớ riêng & đồng bộ Cloud).`);
    onOpenBotRoom?.();
  };

  // A01: Manager Demand Match (Reuse Existing Specialist Before Recruiting)
  const handleMatchDemand = () => {
    if (!demandInput.trim()) {
      onNotify('Nhập yêu cầu công việc (Demand) để Manager kiểm tra đội ngũ hiện hữu.');
      return;
    }
    const result = matchSpecialistForDemand(
      demandInput,
      roles,
      state?.profiles ?? {},
      runtimeCheck,
    );
    setMatchResult(result);
    if (result.matched && result.role) {
      onNotify(`Manager tìm thấy chuyên gia sẵn có: ${result.role.name}.`);
    } else {
      onNotify('Chưa có chuyên gia khớp trực tiếp — bạn có thể đề xuất Recruiter tạo bản nháp ứng viên.');
    }
  };

  // A02: Draft Least-Privilege Recruiter Proposal (Pending Human Approval)
  const handleDraftRecruiter = async () => {
    if (!state || !demandInput.trim()) return;
    const proposal = draftRecruiterProposal({
      demand: demandInput,
      gapReason:
        matchResult?.gapSummary ??
        `Chưa có vai trò chuyên biệt trong Đội AI cho yêu cầu: "${demandInput.trim()}".`,
    });
    const approval: PendingWorkforceApproval = {
      id: createId('appr'),
      kind: 'recruit_candidate',
      title: `Duyệt ứng viên mới: ${proposal.proposedName}`,
      summary: `Quyền tối thiểu (Least-privilege) · Trạng thái ban đầu: ${LIFECYCLE_LABELS.role_template}. Không tự kích hoạt hoặc gọi dịch vụ trả phí.`,
      status: 'pending',
      proposal,
      createdAt: Date.now(),
    };
    await saveWorkforce({
      ...state,
      pendingApprovals: [approval, ...state.pendingApprovals],
    });
    await logAudit({
      action: `workforce:recruit_draft:${approval.id}`,
      target: proposal.proposedName,
      decision: 'approved',
      detail: `Recruiter tạo bản nháp ứng viên chờ con người phê duyệt (${proposal.lifecycle}).`,
    });
    onNotify('Recruiter đã tạo bản nháp ứng viên. Vui lòng xem kỹ và Chấp thuận hoặc Từ chối.');
  };

  // A03: Human Approve / Reject Pending Approval (Recruit or Replace)
  const handleDecideApproval = async (
    approval: PendingWorkforceApproval,
    decision: 'approved' | 'rejected',
  ) => {
    if (!state) return;
    const now = Date.now();
    const updatedApprovals = state.pendingApprovals.map((a) =>
      a.id === approval.id ? { ...a, status: decision, decidedAt: now } : a,
    );

    if (decision === 'rejected') {
      await saveWorkforce({ ...state, pendingApprovals: updatedApprovals });
      await logAudit({
        action: `workforce:approval_rejected:${approval.id}`,
        target: approval.title,
        decision: 'denied',
        detail: 'Người dùng từ chối đề xuất — không thay đổi danh sách vai trò hoặc phân công.',
      });
      onNotify('Đã từ chối đề xuất. Không có thay đổi nào được áp dụng.');
      return;
    }

    if (approval.kind === 'recruit_candidate' && approval.proposal) {
      const p = approval.proposal;
      const newRoleId = createId('role');
      const newRole: AiRole = {
        id: newRoleId,
        name: p.proposedName,
        description: p.description,
        systemPrompt: p.systemPrompt,
        isDefault: false,
        createdAt: now,
      };
      // Reuse existing db.roles — NO second registry!
      await db.roles.put(newRole);
      const nextProfiles = {
        ...state.profiles,
        [newRoleId]: {
          roleId: newRoleId,
          job: p.job,
          antiJob: p.antiJob,
          inputs: p.inputs,
          outputs: p.outputs,
          requiredSkills: p.requiredSkills,
          allowedTools: p.allowedTools,
          authorityScope: p.authorityScope,
          expectedAcceptance: p.expectedAcceptance,
          lifecycle: 'configured_role' as const,
          runtimeBinding: 'prompt_role_only' as const,
          suspended: false,
          verifiedOutcomesCount: 0,
          updatedAt: now,
        },
      };
      await saveWorkforce({
        ...state,
        profiles: nextProfiles,
        pendingApprovals: updatedApprovals,
      });
      await logAudit({
        action: `workforce:recruit_approved:${newRoleId}`,
        target: newRole.name,
        decision: 'approved',
        detail: 'Đã duyệt ứng viên mới vào kho Vai trò AI (db.roles) ở mức Vai trò đã cấu hình.',
      });
      onNotify(`Đã duyệt "${newRole.name}" vào kho Vai trò AI hiện hữu.`);
      return;
    }

    if (approval.kind === 'replace_worker' && approval.replacement) {
      const rep = approval.replacement;
      const nextAssignments: WorkforceAssignment[] = state.assignments.map((a) =>
        a.id === rep.oldAssignmentId
          ? {
              ...a,
              status: 'REPLACED',
              updatedAt: now,
              failureReason: `Đã chuyển giao an toàn sang ${rep.newSpecialistName} (tài sản & lịch sử được bảo toàn).`,
            }
          : a,
      );
      const oldAssignment = state.assignments.find((a) => a.id === rep.oldAssignmentId);
      const continuation: WorkforceAssignment = {
        id: createId('assign'),
        workId: oldAssignment?.workId ?? `SANDBOX-${now.toString(36).toUpperCase()}`,
        demand: oldAssignment?.demand ?? 'Tiếp nhận phân công thay thế',
        roleId: rep.newRoleId,
        specialistName: rep.newSpecialistName,
        status: 'ASSIGNED',
        receipt: {
          id: createId('rcpt'),
          executor: 'Human Replacement Approval',
          timestamp: now,
          evidenceNote: `Tiếp nhận từ checkpoint #${rep.preservedCheckpointStep} với ${rep.completedSideEffects.length} tác vụ đã hoàn tất.`,
        },
        outputSummary: null,
        artifactId: rep.preservedArtifactId,
        artifactVersion: oldAssignment?.artifactVersion ?? null,
        checkpointStep: rep.preservedCheckpointStep,
        completedSideEffects: [...rep.completedSideEffects],
        failureReason: null,
        recoveryAction: null,
        createdAt: now,
        updatedAt: now,
      };
      await saveWorkforce({
        ...state,
        assignments: [continuation, ...nextAssignments],
        pendingApprovals: updatedApprovals,
      });
      await logAudit({
        action: `workforce:replace_approved:${rep.oldAssignmentId}`,
        target: rep.newSpecialistName,
        decision: 'approved',
        detail: `Thay phân công an toàn giữ nguyên checkpoint #${rep.preservedCheckpointStep} và ${rep.completedSideEffects.length} tác vụ đã hoàn tất.`,
      });
      onNotify(`Đã chuyển giao an toàn sang "${rep.newSpecialistName}" (giữ nguyên tài sản & checkpoint).`);
    }
  };

  // A04 / A09: Dispatch Scoped Task with Honest Fail-Right Preflight & Real Execution
  const handleAssignAndRun = async (role: AiRole) => {
    if (!state || dispatching) return;
    const demand = demandInput.trim() || `Thực hiện phân tích chuyên môn theo vai trò ${role.name}`;
    const profile = getProfile(role);
    const now = Date.now();
    const preflight = preflightWorkforceDispatch(role, profile, runtimeCheck);

    if (!preflight.ok) {
      const blockedAssignment: WorkforceAssignment = {
        id: createId('assign'),
        workId: `SANDBOX-${now.toString(36).toUpperCase()}`,
        demand,
        roleId: role.id,
        specialistName: role.name,
        status: preflight.status,
        receipt: null,
        outputSummary: null,
        artifactId: null,
        artifactVersion: null,
        checkpointStep: 0,
        completedSideEffects: [],
        failureReason: preflight.reason,
        recoveryAction: preflight.recoveryAction,
        createdAt: now,
        updatedAt: now,
      };
      // A07: Record Auditor Evaluation separating infra/runtime error from worker defect
      const evalEntry = attributeExecutionFailure({
        assignmentId: blockedAssignment.id,
        roleId: role.id,
        errorMessage: `${preflight.status}: ${preflight.reason}`,
        now,
      });
      await saveWorkforce({
        ...state,
        assignments: [blockedAssignment, ...state.assignments],
        evaluations: [evalEntry, ...state.evaluations],
      });
      await logAudit({
        action: `workforce:dispatch_${preflight.status.toLowerCase()}:${blockedAssignment.id}`,
        target: role.name,
        decision: 'denied',
        detail: `${preflight.reason} · Auditor: ${evalEntry.attribution} (penalizeWorker=${evalEntry.penalizeWorker})`,
      });
      onNotify(`${preflight.status}: ${preflight.reason}`);
      return;
    }

    setDispatching(true);
    const assignmentId = createId('assign');
    const workId = `SANDBOX-${now.toString(36).toUpperCase()}`;
    try {
      let output = '';
      await streamAiResponse({
        settings,
        model: settings.defaultModel || 'auto',
        messages: [
          {
            id: createId('wf_msg'),
            role: 'user',
            content: `Nhiệm vụ được phân công (${workId}):\n${demand}\n\nHãy trả lời súc tích theo đúng phạm vi vai trò, nêu rõ giả định và bước kiểm chứng đề xuất.`,
            createdAt: now,
          },
        ],
        systemInstruction: role.systemPrompt,
        enableWebSearch: false,
        enableTools: false,
        onChunk: (chunk) => {
          output += chunk;
        },
      });

      const doneAssignment: WorkforceAssignment = {
        id: assignmentId,
        workId,
        demand,
        roleId: role.id,
        specialistName: role.name,
        status: 'DONE',
        receipt: {
          id: createId('rcpt'),
          executor: preflight.executorLabel,
          timestamp: Date.now(),
          evidenceNote: `Phản hồi thực tế (${output.length} ký tự) qua ${preflight.executorLabel}. Chờ con người kiểm chứng (VERIFY).`,
        },
        outputSummary: output.slice(0, 600),
        artifactId: null,
        artifactVersion: 1,
        checkpointStep: 1,
        completedSideEffects: [`generated_response:${assignmentId}`],
        failureReason: null,
        recoveryAction: null,
        createdAt: now,
        updatedAt: Date.now(),
      };
      await saveWorkforce({
        ...state,
        profiles: {
          ...state.profiles,
          [role.id]: {
            ...profile,
            lifecycle: 'active_worker',
            runtimeBinding:
              settings.activeProvider === 'bridge'
                ? 'bridge_pc'
                : settings.activeProvider === 'ollama'
                  ? 'ollama_local'
                  : 'gemini_api',
            updatedAt: Date.now(),
          },
        },
        assignments: [doneAssignment, ...state.assignments],
      });
      await logAudit({
        action: `workforce:dispatch_done:${assignmentId}`,
        target: role.name,
        decision: 'approved',
        detail: `Thực thi thật qua ${preflight.executorLabel} (DONE, chờ con người kiểm chứng).`,
      });
      onNotify(`"${role.name}" đã hoàn tất bản nháp (DONE). Vui lòng kiểm tra trước khi xác nhận VERIFIED.`);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Lỗi kết nối runtime không xác định.';
      const failedAssignment: WorkforceAssignment = {
        id: assignmentId,
        workId,
        demand,
        roleId: role.id,
        specialistName: role.name,
        status: 'NOT_RUN',
        receipt: null,
        outputSummary: null,
        artifactId: null,
        artifactVersion: null,
        checkpointStep: 0,
        completedSideEffects: [],
        failureReason: errMsg,
        recoveryAction: 'Kiểm tra kết nối mạng, hạn mức API hoặc cấu hình nhà cung cấp trong Cài đặt.',
        createdAt: now,
        updatedAt: Date.now(),
      };
      const evalEntry = attributeExecutionFailure({
        assignmentId,
        roleId: role.id,
        errorMessage: errMsg,
      });
      await saveWorkforce({
        ...state,
        assignments: [failedAssignment, ...state.assignments],
        evaluations: [evalEntry, ...state.evaluations],
      });
      onNotify(`Không thể thực thi (${evalEntry.attribution}): ${errMsg}`);
    } finally {
      setDispatching(false);
    }
  };

  // Toggle Suspend (Never deletes role, artifacts, or history)
  const handleToggleSuspend = async (role: AiRole) => {
    if (!state) return;
    const profile = getProfile(role);
    const nextSuspended = !profile.suspended;
    await saveWorkforce({
      ...state,
      profiles: {
        ...state.profiles,
        [role.id]: { ...profile, suspended: nextSuspended, updatedAt: Date.now() },
      },
    });
    onNotify(
      nextSuspended
        ? `Đã tạm ngưng "${role.name}" (giữ nguyên toàn bộ tài sản và lịch sử).`
        : `Đã kích hoạt lại "${role.name}".`,
    );
  };

  // Mark Assignment Verified (Human Gate)
  const handleVerifyAssignment = async (assignment: WorkforceAssignment) => {
    if (!state) return;
    const role = roles.find((r) => r.id === assignment.roleId);
    const nextAssignments = state.assignments.map((a) =>
      a.id === assignment.id ? { ...a, status: 'VERIFIED' as const, updatedAt: Date.now() } : a,
    );
    const nextProfiles = { ...state.profiles };
    if (role) {
      const prof = getProfile(role);
      nextProfiles[role.id] = {
        ...prof,
        lifecycle: 'verified_performance',
        verifiedOutcomesCount: prof.verifiedOutcomesCount + 1,
        updatedAt: Date.now(),
      };
    }
    await saveWorkforce({
      ...state,
      profiles: nextProfiles,
      assignments: nextAssignments,
    });
    onNotify(`Đã xác nhận VERIFIED cho phân công ${assignment.workId}.`);
  };

  // A05: Create Structured Handoff
  const handleCreateHandoff = async (assignment: WorkforceAssignment) => {
    if (!state) return;
    const fromRole = roles.find((r) => r.id === assignment.roleId);
    const toRole = roles.find((r) => r.id === (handoffTargetRoleId || roles[0]?.id));
    if (!fromRole || !toRole) return;
    const handoff = buildSpecialistHandoff({
      assignment,
      fromRole,
      toRole,
      sourceContext: assignment.outputSummary || assignment.demand,
      remainingWork: handoffRemaining,
    });
    const nextAssignments = state.assignments.map((a) =>
      a.id === assignment.id ? { ...a, status: 'HANDED_OFF' as const, updatedAt: Date.now() } : a,
    );
    await saveWorkforce({
      ...state,
      assignments: nextAssignments,
      handoffs: [handoff, ...state.handoffs],
    });
    onNotify(`Đã tạo bàn giao sang "${toRole.name}". Cần xác nhận đọc lại (Read-back) trước khi tiếp tục.`);
  };

  const handleConfirmReadBack = async (handoffId: string) => {
    if (!state) return;
    const text = (readBackInput[handoffId] ?? '').trim();
    if (!text) {
      onNotify('Nhập tóm tắt xác nhận hiểu đúng nhiệm vụ (Read-back) trước khi chốt.');
      return;
    }
    const nextHandoffs = state.handoffs.map((h) =>
      h.id === handoffId ? { ...h, recipientReadBack: text, confirmedAt: Date.now() } : h,
    );
    await saveWorkforce({ ...state, handoffs: nextHandoffs });
    onNotify('Đã xác nhận Read-back bàn giao giữa chuyên gia.');
  };

  // A08: Propose Safe Replacement (Requires Human Approval)
  const handleProposeReplacement = async (assignment: WorkforceAssignment) => {
    if (!state) return;
    const targetRole = roles.find((r) => r.id === replaceTargetRoleId && r.id !== assignment.roleId);
    if (!targetRole) {
      onNotify('Chọn một chuyên gia khác để chuyển giao an toàn.');
      return;
    }
    const approval = buildReplacementApproval({
      oldAssignment: assignment,
      newRole: targetRole,
      reason: replaceReason,
    });
    await saveWorkforce({
      ...state,
      pendingApprovals: [approval, ...state.pendingApprovals],
    });
    onNotify('Đã gửi đề xuất thay phân công an toàn vào Cổng phê duyệt của con người.');
  };

  // A06: Comparable Audition Reusing Existing Arena
  const handleLaunchAudition = async () => {
    if (!state) return;
    const left = roles.find((r) => r.id === auditionLeftRoleId) ?? roles[0];
    const right = roles.find((r) => r.id === auditionRightRoleId) ?? roles[1] ?? roles[0];
    if (!left || !right) return;

    const record = {
      id: createId('audition'),
      demandInput: auditionPrompt.trim(),
      frozenRubric: [
        '1. Đúng phạm vi nhiệm vụ & không bịa dữ kiện',
        '2. Chỉ rõ giả định ẩn và bước kiểm chứng thực tế',
        '3. Đầu ra dùng được ngay trong Document Workspace',
      ],
      budgetNote: 'Cùng 1 prompt, cùng 1 bộ tiêu chí cố định (Frozen Rubric) trong Arena',
      leftRoleId: left.id,
      leftName: left.name,
      rightRoleId: right.id,
      rightName: right.name,
      leftOutput: '',
      rightOutput: '',
      verifierMode: 'SELF_CHECK_ONLY' as const,
      evidenceNote:
        'Mở bằng Arena hiện hữu — đánh giá sơ bộ mang tính SELF_CHECK_ONLY cho tới khi con người hoặc Auditor độc lập xác minh.',
      createdAt: Date.now(),
    };
    await saveWorkforce({
      ...state,
      auditions: [record, ...state.auditions],
    });
    if (onOpenArenaWithComparison) {
      onOpenArenaWithComparison({
        prompt: auditionPrompt.trim(),
        leftRoleId: left.id,
        rightRoleId: right.id,
      });
    }
    onNotify(`Đã lưu phiên đối chiếu (${left.name} vs ${right.name}) và chuyển sang Arena.`);
  };

  const pendingApprovals = useMemo(
    () => (state?.pendingApprovals ?? []).filter((a) => a.status === 'pending'),
    [state?.pendingApprovals],
  );

  return (
    <div data-testid="workforce-roster-panel" className="mx-auto max-w-6xl space-y-6">
      {/* Banner: Zero Duplication & Honest Lifecycle */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[var(--accent-rust)]">
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>One-App Workforce · Tái sử dụng kho Vai trò AI & Arena hiện hữu</span>
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-[var(--text-secondary)]">
            Mỗi thành viên trong Đội AI ánh xạ trực tiếp tới <code className="font-mono">db.roles</code> hiện có — không tạo kho nhân sự trùng lặp. Trạng thái vòng đời tách bạch trung thực giữa{' '}
            <strong className="text-[var(--text-primary)]">Vai trò đã cấu hình</strong> và{' '}
            <strong className="text-[var(--text-primary)]">Đang thực thi</strong>; mọi tuyển mới hoặc thay thế đều qua phê duyệt của con người.
          </p>
        </div>
        <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          {roles.length} vai trò · {state?.assignments.length ?? 0} phân công · {pendingApprovals.length} chờ duyệt
        </div>
      </div>

      {/* SECTION 1: Manager Demand Intake & Match (A01 / A02) */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            1. Manager tiếp nhận yêu cầu (Demand) & Tái sử dụng nhân sự sẵn có
          </h2>
          <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
            A01 · Reuse Before Recruit
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            data-testid="workforce-demand-input"
            value={demandInput}
            onChange={(e) => setDemandInput(e.target.value)}
            placeholder="Ví dụ: Phản biện rủi ro lỗ hổng logic cho kế hoạch Q1/2027, hoặc Kiểm toán bảo mật hợp đồng…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          <button
            type="button"
            data-testid="workforce-match-btn"
            onClick={handleMatchDemand}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-4 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Tìm chuyên gia phù hợp</span>
          </button>
        </div>

        {matchResult && (
          <div
            data-testid="workforce-match-result"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">
                {matchResult.matched && matchResult.role
                  ? `Đề xuất tái sử dụng: ${matchResult.role.name}`
                  : 'Phát hiện khoảng trống năng lực (Capability Gap)'}
              </div>
              <span
                className={`font-mono text-[10px] font-semibold ${
                  matchResult.matched ? 'text-[var(--accent-primary)]' : 'text-[var(--accent-rust)]'
                }`}
              >
                {matchResult.matched ? `MATCH · ${matchResult.score}đ` : 'NO DIRECT MATCH'}
              </span>
            </div>
            <p className="text-[var(--text-secondary)]">{matchResult.rationale}</p>
            {matchResult.gapSummary && (
              <p className="text-[var(--accent-rust)]">{matchResult.gapSummary}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {matchResult.matched && matchResult.role ? (
                <button
                  type="button"
                  data-testid="workforce-dispatch-matched-btn"
                  disabled={dispatching}
                  onClick={() => void handleAssignAndRun(matchResult.role!)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] disabled:opacity-40 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{dispatching ? 'Đang chạy…' : `Phân công & Chạy (${matchResult.role.name})`}</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="workforce-recruit-draft-btn"
                  onClick={() => void handleDraftRecruiter()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Recruiter tạo bản nháp ứng viên (Least-Privilege)</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: Human Approval Queue (A02 / A03 / A08) */}
      {pendingApprovals.length > 0 && (
        <section
          data-testid="workforce-approval-queue"
          className="rounded-xl border border-[var(--accent-rust)]/40 bg-[var(--bg-elevated)] p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--accent-rust)]">
            <Shield className="h-4 w-4" strokeWidth={1.75} />
            <span>Cổng phê duyệt của con người ({pendingApprovals.length})</span>
          </div>

          <div className="space-y-3">
            {pendingApprovals.map((appr) => (
              <div
                key={appr.id}
                data-testid={`workforce-approval-${appr.kind}`}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-2"
              >
                <div className="font-semibold text-[var(--text-primary)]">{appr.title}</div>
                <p className="text-[var(--text-secondary)]">{appr.summary}</p>
                {appr.proposal && (
                  <div className="grid grid-cols-1 gap-1.5 border-t border-[var(--border-hairline)] pt-2 text-[11px] md:grid-cols-2">
                    <div>
                      <strong className="text-[var(--text-primary)]">Nhiệm vụ (Job):</strong>{' '}
                      <span className="text-[var(--text-secondary)]">{appr.proposal.job}</span>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Giới hạn (Anti-job):</strong>{' '}
                      <span className="text-[var(--text-secondary)]">{appr.proposal.antiJob}</span>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Công cụ tối thiểu:</strong>{' '}
                      <span className="text-[var(--text-secondary)]">
                        {appr.proposal.allowedTools.join(' · ')}
                      </span>
                    </div>
                    <div>
                      <strong className="text-[var(--text-primary)]">Phạm vi quyền:</strong>{' '}
                      <span className="text-[var(--text-secondary)]">
                        {appr.proposal.authorityScope}
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid={`workforce-approve-${appr.kind}`}
                    onClick={() => void handleDecideApproval(appr, 'approved')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Chấp thuận (Approve)</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`workforce-reject-${appr.kind}`}
                    onClick={() => void handleDecideApproval(appr, 'rejected')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-red-500 whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Từ chối (Không thay đổi)</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SECTION 3: Team Roster (Mapped Directly to db.roles) */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          2. Danh sách Đội AI (Trực tiếp từ Vai trò AI hiện hữu)
        </h2>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {roles.map((role) => {
            const profile = getProfile(role);
            return (
              <article
                key={role.id}
                data-testid={`workforce-role-card-${role.id}`}
                className={`rounded-xl border bg-[var(--bg-elevated)] p-4 space-y-2.5 ${
                  profile.suspended
                    ? 'border-[var(--border-hairline)] opacity-60'
                    : 'border-[var(--border-hairline)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {role.name}
                    </h3>
                    <div className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {LIFECYCLE_LABELS[profile.lifecycle]} · Binding: {profile.runtimeBinding}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleSuspend(role)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      {profile.suspended ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                          <span>Kích hoạt</span>
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-[var(--accent-rust)]" strokeWidth={1.75} />
                          <span>Tạm ngưng</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid={`workforce-promote-bot-${role.id}`}
                      onClick={() => void handlePromoteRoleToTeamBot(role)}
                      title="Đưa chuyên gia này vào hệ thống Team Bot để mời vào Phòng Chat nhóm"
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      <Bot className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} />
                      <span>Đưa vào Đội Bot</span>
                    </button>
                    <button
                      type="button"
                      disabled={dispatching || profile.suspended}
                      onClick={() => void handleAssignAndRun(role)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)] disabled:opacity-40 whitespace-nowrap"
                    >
                      <Play className="h-3 w-3" strokeWidth={1.75} />
                      <span>Giao việc</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">{profile.job}</p>
                <div className="grid grid-cols-1 gap-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--text-muted)]">
                  <div>
                    <strong className="text-[var(--text-secondary)]">Anti-job:</strong>{' '}
                    {profile.antiJob}
                  </div>
                  <div>
                    <strong className="text-[var(--text-secondary)]">Phạm vi quyền:</strong>{' '}
                    {profile.authorityScope} · Đã kiểm chứng:{' '}
                    <span className="font-mono text-[var(--text-primary)] tabular-nums">
                      {profile.verifiedOutcomesCount}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Assignments, Handoffs (A05), Safe Replacement (A08) & Auditor Attribution (A07) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Assignments & Handoff/Replace */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              3. Phân công, Bàn giao (A05) & Thay thế an toàn (A08)
            </h2>
            <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
              {state?.assignments.length ?? 0} bản ghi
            </span>
          </div>

          {!state || state.assignments.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Chưa có phân công nào. Nhập yêu cầu ở mục 1 hoặc nhấn <strong>Giao việc</strong> trên một chuyên gia để kiểm tra thực thi thật / Fail-Right.
            </p>
          ) : (
            <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {state.assignments.map((a) => (
                <div
                  key={a.id}
                  data-testid={`workforce-assignment-${a.status}`}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {a.specialistName} · <code className="font-mono text-[10px]">{a.workId}</code>
                    </span>
                    <span className={`font-mono text-[10px] font-semibold ${ASSIGNMENT_STATUS_STYLE[a.status]}`}>
                      {a.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">{a.demand}</p>

                  {a.receipt && (
                    <div className="font-mono text-[10px] text-[var(--accent-primary)]">
                      Biên nhận: {a.receipt.executor} — {a.receipt.evidenceNote}
                    </div>
                  )}

                  {a.failureReason && (
                    <div className="rounded border border-[var(--accent-rust)]/30 bg-[var(--accent-rust)]/5 p-2 text-[11px]">
                      <div className="flex items-center gap-1 font-semibold text-[var(--accent-rust)]">
                        <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{a.failureReason}</span>
                      </div>
                      {a.recoveryAction && (
                        <div className="mt-0.5 text-[var(--text-secondary)]">
                          Khắc phục: {a.recoveryAction}
                        </div>
                      )}
                    </div>
                  )}

                  {a.outputSummary && (
                    <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[11px] text-[var(--text-secondary)]">
                      {a.outputSummary}
                    </pre>
                  )}

                  {/* Actions for Active/Done Assignments */}
                  {a.status !== 'REPLACED' && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2">
                      {a.status === 'DONE' && (
                        <button
                          type="button"
                          onClick={() => void handleVerifyAssignment(a)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-semibold text-[var(--btn-primary-fg)]"
                        >
                          <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                          <span>Xác nhận VERIFIED</span>
                        </button>
                      )}

                      <select
                        aria-label="Chọn chuyên gia bàn giao hoặc thay thế"
                        value={handoffTargetRoleId || replaceTargetRoleId}
                        onChange={(e) => {
                          setHandoffTargetRoleId(e.target.value);
                          setReplaceTargetRoleId(e.target.value);
                        }}
                        className="h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-[11px]"
                      >
                        <option value="">Chọn chuyên gia nhận…</option>
                        {roles
                          .filter((r) => r.id !== a.roleId)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => void handleCreateHandoff(a)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        <ArrowRightLeft className="h-3 w-3" strokeWidth={1.75} />
                        <span>Bàn giao</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleProposeReplacement(a)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 text-[11px] text-[var(--accent-rust)] hover:bg-[var(--bg-hover)]"
                      >
                        <span>Đề xuất thay an toàn</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Handoffs Read-Back List */}
          {state && state.handoffs.length > 0 && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Bàn giao giữa chuyên gia (A05 Read-Back)
              </div>
              {state.handoffs.map((h) => (
                <div
                  key={h.id}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px] space-y-1.5"
                >
                  <div className="font-medium text-[var(--text-primary)]">
                    {h.fromName} → {h.toName} ({h.sourceWorkId})
                  </div>
                  <div className="text-[var(--text-secondary)]">Việc còn lại: {h.remainingWork}</div>
                  {h.confirmedAt ? (
                    <div className="font-mono text-[10px] text-[var(--accent-primary)]">
                      Đã Read-back: “{h.recipientReadBack}”
                    </div>
                  ) : (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={readBackInput[h.id] ?? ''}
                        onChange={(e) =>
                          setReadBackInput((prev) => ({ ...prev, [h.id]: e.target.value }))
                        }
                        placeholder="Bên nhận tóm tắt lại phạm vi để xác nhận hiểu đúng…"
                        className="flex-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleConfirmReadBack(h.id)}
                        className="rounded bg-[var(--btn-primary-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                      >
                        Xác nhận Read-back
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Comparable Audition (A06 via Arena) & Auditor Attribution (A07) */}
        <section className="space-y-4">
          {/* A06 Comparable Audition */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Scale className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.75} />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  4. Đối chiếu công bằng qua Arena (A06)
                </h2>
              </div>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                Frozen Rubric · SELF_CHECK_ONLY
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                aria-label="Ứng viên A"
                value={auditionLeftRoleId}
                onChange={(e) => setAuditionLeftRoleId(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    A: {r.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Ứng viên B"
                value={auditionRightRoleId}
                onChange={(e) => setAuditionRightRoleId(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    B: {r.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={auditionPrompt}
              onChange={(e) => setAuditionPrompt(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <button
              type="button"
              data-testid="workforce-open-arena-btn"
              onClick={() => void handleLaunchAudition()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
            >
              <Scale className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Mở đối chiếu 2 cột trong Arena</span>
            </button>
          </div>

          {/* A07 Auditor Failure Attribution */}
          <div
            data-testid="workforce-auditor-panel"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-[var(--accent-rust)]" strokeWidth={1.75} />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  5. Kiểm toán nguyên nhân lỗi (A07 Auditor)
                </h2>
              </div>
              <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                {state?.evaluations.length ?? 0} đánh giá
              </span>
            </div>

            {!state || state.evaluations.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Khi phát sinh lỗi mạng, thiếu API Key, thiếu quyền hoặc lỗi đầu ra, Auditor tự động phân loại rõ lỗi hạ tầng vs lỗi chuyên gia (không đổ lỗi oan cho nhân sự AI).
              </p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {state.evaluations.map((ev) => (
                  <div
                    key={ev.id}
                    data-testid={`auditor-eval-${ev.attribution}`}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px] space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {ev.attribution}
                      </span>
                      <span
                        className={
                          ev.penalizeWorker
                            ? 'font-semibold text-red-500'
                            : 'font-semibold text-[var(--accent-primary)]'
                        }
                      >
                        {ev.penalizeWorker ? 'Đánh giá lỗi chuyên gia' : 'KHÔNG phạt chuyên gia'}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)]">{ev.rationale}</p>
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Khuyến nghị: {ev.recommendation} · {ev.evidenceRef}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
