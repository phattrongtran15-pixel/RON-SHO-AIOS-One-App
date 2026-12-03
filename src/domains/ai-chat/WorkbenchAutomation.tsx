import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Globe,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
  Square,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import {
  deleteServerAutomationJob,
  executeHttpViaProxy,
  fetchServerAutomationJobs,
  issueServerApprovalReceipt,
  runServerAutomationJob,
  saveServerAutomationJob,
  streamAiResponse,
  type ServerAutomationJobItem,
  type ServerAutomationRunItem,
} from '../../core/aiGateway';
import { createId, db, logAudit } from '../../core/db';
import { computeEvidenceHash } from '../../core/genAutomationLedger';
import { formatViDateTime, resolvePipelineTemplate } from '../../core/logic';
import {
  isTransientAutomationError,
  resolveTriggerTargetKind,
} from '../../core/shipCheckpoints';
import type {
  AiRole,
  AppSettings,
  Pipeline,
  PipelineRun,
  PipelineRunStepOutput,
  PipelineStep,
  TriggerItem,
} from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface WorkbenchAutomationProps {
  pipelines: Pipeline[];
  pipelineRuns: PipelineRun[];
  triggers: TriggerItem[];
  roles: AiRole[];
  settings: AppSettings;
  serverGeminiConfigured?: boolean;
  onSyncAutomation?: (kind: 'pipeline' | 'trigger', item: Pipeline | TriggerItem) => void;
  onDeleteAutomation?: (itemId: string) => void;
  onNotify: (msg: string) => void;
}

export const WorkbenchAutomation: React.FC<WorkbenchAutomationProps> = ({
  pipelines,
  pipelineRuns,
  triggers,
  roles,
  settings,
  serverGeminiConfigured,
  onSyncAutomation,
  onDeleteAutomation,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'pipeline' | 'triggers' | 'server'>('pipeline');

  // Pipeline state
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(
    pipelines[0]?.id ?? '',
  );
  const [pipelineInput, setPipelineInput] = useState('');
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [runningStepIdx, setRunningStepIdx] = useState<number | null>(null);
  const [liveOutputs, setLiveOutputs] = useState<PipelineRunStepOutput[]>([]);
  const [failedStepIndex, setFailedStepIndex] = useState<number | null>(null);
  const pipelineAbortRef = useRef<AbortController | null>(null);

  // Trigger state
  const [selectedTriggerId, setSelectedTriggerId] = useState<string>(
    triggers[0]?.id ?? '',
  );
  const [pendingTriggerApproval, setPendingTriggerApproval] = useState<TriggerItem | null>(
    null,
  );
  const [triggerRunning, setTriggerRunning] = useState(false);

  // Server Scheduler & Inbound Webhook state
  const [serverJobs, setServerJobs] = useState<ServerAutomationJobItem[]>([]);
  const [serverRuns, setServerRuns] = useState<ServerAutomationRunItem[]>([]);
  const [loadingServerJobs, setLoadingServerJobs] = useState(false);
  const [savingServerJob, setSavingServerJob] = useState(false);
  const [runningServerJobId, setRunningServerJobId] = useState<string | null>(null);
  const [newJobName, setNewJobName] = useState('');
  const [newJobKind, setNewJobKind] = useState<'interval' | 'inbound_webhook'>('interval');
  const [newJobInterval, setNewJobInterval] = useState(60);
  const [newJobAction, setNewJobAction] = useState<'gemini_prompt' | 'outbound_webhook'>('gemini_prompt');
  const [newJobPrompt, setNewJobPrompt] = useState('Tổng hợp nhanh 3 việc ưu tiên nhất từ dữ liệu kích hoạt.');
  const [newJobWebhookUrl, setNewJobWebhookUrl] = useState('');
  const [createdJobSecret, setCreatedJobSecret] = useState<{
    jobId: string;
    jobName: string;
    hookSecret: string;
  } | null>(null);

  const currentPipeline =
    pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0] ?? null;

  const currentTrigger =
    triggers.find((t) => t.id === selectedTriggerId) ?? triggers[0] ?? null;

  const loadServerJobs = async () => {
    setLoadingServerJobs(true);
    const res = await fetchServerAutomationJobs();
    if (res.ok) {
      setServerJobs(res.jobs);
      setServerRuns(res.runs);
    }
    setLoadingServerJobs(false);
  };

  useEffect(() => {
    if (activeTab === 'server') {
      void loadServerJobs();
    }
  }, [activeTab]);

  const handleCreatePipeline = async () => {
    const now = Date.now();
    const newPipe: Pipeline = {
      id: createId('pipe'),
      name: 'Pipeline mới',
      description: 'Chuỗi xử lý nhiều bước',
      steps: [
        {
          id: createId('step'),
          name: 'Bước 1',
          roleId: roles[0]?.id ?? null,
          promptTemplate: 'Phân tích yêu cầu sau:\n\n{{input}}',
          enableWebSearch: false,
        },
        {
          id: createId('step'),
          name: 'Bước 2',
          roleId: roles[0]?.id ?? null,
          promptTemplate: 'Dựa trên kết quả bước trước:\n{{prev}}\n\nHãy đề xuất hành động cụ thể.',
          enableWebSearch: false,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await db.pipelines.put(newPipe);
    onSyncAutomation?.('pipeline', newPipe);
    setSelectedPipelineId(newPipe.id);
    onNotify('Đã tạo Pipeline mới và đồng bộ.');
  };

  const updatePipeline = async (patch: Partial<Pipeline>) => {
    if (!currentPipeline) return;
    const updated: Pipeline = {
      ...currentPipeline,
      ...patch,
      updatedAt: Date.now(),
    };
    await db.pipelines.put(updated);
    onSyncAutomation?.('pipeline', updated);
  };

  const handleAddStep = async () => {
    if (!currentPipeline) return;
    const nextStep: PipelineStep = {
      id: createId('step'),
      name: `Bước ${currentPipeline.steps.length + 1}`,
      roleId: roles[0]?.id ?? null,
      promptTemplate: 'Tiếp tục xử lý kết quả trước:\n\n{{prev}}',
      enableWebSearch: false,
    };
    await updatePipeline({ steps: [...currentPipeline.steps, nextStep] });
  };

  const handleUpdateStep = async (stepId: string, patch: Partial<PipelineStep>) => {
    if (!currentPipeline) return;
    const updated = currentPipeline.steps.map((s) =>
      s.id === stepId ? { ...s, ...patch } : s,
    );
    await updatePipeline({ steps: updated });
  };

  const handleDeleteStep = async (stepId: string) => {
    if (!currentPipeline || currentPipeline.steps.length <= 1) return;
    await updatePipeline({
      steps: currentPipeline.steps.filter((s) => s.id !== stepId),
    });
  };

  const handleDeletePipeline = async (id: string) => {
    await db.pipelines.delete(id);
    onDeleteAutomation?.(id);
    const remaining = pipelines.filter((p) => p.id !== id);
    setSelectedPipelineId(remaining[0]?.id ?? '');
    onNotify('Đã xóa Pipeline.');
  };

  const handleStopPipeline = () => {
    pipelineAbortRef.current?.abort();
    onNotify('Đang dừng chuỗi Pipeline…');
  };

  const runPipelineFromIndex = async (startIdx = 0) => {
    if (!currentPipeline) return;
    if (!pipelineInput.trim()) {
      onNotify('Vui lòng nhập dữ liệu đầu vào ({{input}}) trước khi chạy Pipeline.');
      return;
    }

    const controller = new AbortController();
    pipelineAbortRef.current = controller;
    setRunningPipeline(true);
    setFailedStepIndex(null);

    const stepOutputs: PipelineRunStepOutput[] =
      startIdx > 0 ? liveOutputs.slice(0, startIdx) : [];
    let prev =
      startIdx > 0 && stepOutputs.length > 0
        ? stepOutputs[stepOutputs.length - 1].output
        : '';
    let failed = false;
    let aborted = false;

    setLiveOutputs([...stepOutputs]);

    for (let i = startIdx; i < currentPipeline.steps.length; i++) {
      const step = currentPipeline.steps[i];
      setRunningStepIdx(i);
      const started = Date.now();
      const role = roles.find((r) => r.id === step.roleId) ?? null;
      const prompt = resolvePipelineTemplate(step.promptTemplate, pipelineInput.trim(), prev);

      let output = '';
      let lastErrMsg = '';
      let succeeded = false;

      // Up to 2 automatic retries on transient 429/503/network errors with exponential backoff
      for (let attempt = 0; attempt < 3; attempt++) {
        if (controller.signal.aborted) {
          aborted = true;
          break;
        }
        output = '';
        try {
          await streamAiResponse({
            settings,
            model: settings.defaultModel,
            messages: [{ id: createId('m'), role: 'user', content: prompt, createdAt: Date.now() }],
            systemInstruction: role?.systemPrompt || '',
            enableWebSearch: Boolean(step.enableWebSearch),
            enableTools: false,
            serverGeminiConfigured,
            signal: controller.signal,
            onChunk: (delta) => {
              output += delta;
              setLiveOutputs([
                ...stepOutputs,
                {
                  stepId: step.id,
                  stepName: step.name,
                  output,
                  durationMs: Date.now() - started,
                },
              ]);
            },
          });
          succeeded = true;
          break;
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') {
            aborted = true;
            lastErrMsg = 'Đã dừng theo yêu cầu người dùng.';
            break;
          }
          lastErrMsg = err instanceof Error ? err.message : 'Lỗi chạy bước Pipeline.';
          if (attempt < 2 && isTransientAutomationError(lastErrMsg)) {
            await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
            continue;
          }
          break;
        }
      }

      if (succeeded) {
        const item: PipelineRunStepOutput = {
          stepId: step.id,
          stepName: step.name,
          output,
          durationMs: Date.now() - started,
        };
        stepOutputs.push(item);
        prev = output;
        setLiveOutputs([...stepOutputs]);
      } else {
        stepOutputs.push({
          stepId: step.id,
          stepName: step.name,
          output,
          durationMs: Date.now() - started,
          error: lastErrMsg || 'Lỗi chạy bước Pipeline.',
        });
        setLiveOutputs([...stepOutputs]);
        setFailedStepIndex(i);
        failed = true;
        break;
      }
    }

    const finishedAt = Date.now();
    await db.pipeline_runs.put({
      id: createId('prun'),
      pipelineId: currentPipeline.id,
      pipelineName: currentPipeline.name,
      input: pipelineInput.trim(),
      outputs: stepOutputs,
      status: failed ? 'failed' : 'completed',
      createdAt: finishedAt,
    });

    const totalDurationMs = stepOutputs.reduce((acc, s) => acc + (s.durationMs || 0), 0);
    const genRunId = createId('gen_pipe');
    const genStatus = aborted ? 'HOLD' : failed ? 'FAIL' : 'VERIFIED';
    const oraclePassed = !failed && !aborted && stepOutputs.length > 0;
    const genTitle = `Pipeline "${currentPipeline.name}" (${stepOutputs.length} bước)`;
    const evidenceHash = await computeEvidenceHash({
      run_id: genRunId,
      source: 'pipeline',
      status: genStatus,
      oracle_passed: oraclePassed,
      title: genTitle,
    });
    await db.gen_automation_runs.put({
      run_id: genRunId,
      source: 'pipeline',
      title: genTitle,
      pillar: 'COMPLEX_OPS',
      difficulty_tier: stepOutputs.length >= 3 ? 'D3' : 'D2',
      status: genStatus,
      duration_ms: Math.max(10, totalDurationMs),
      oracle_passed: oraclePassed,
      evidence_hash: evidenceHash,
      note: failed
        ? 'Pipeline dừng tại bước lỗi — chưa đạt oracle.'
        : aborted
          ? 'Người dùng chủ động tạm dừng Pipeline.'
          : 'Hoàn tất toàn bộ bước Pipeline có đầu ra thực.',
      createdAt: finishedAt,
    });

    pipelineAbortRef.current = null;
    setRunningPipeline(false);
    setRunningStepIdx(null);
    onNotify(
      aborted
        ? 'Đã dừng Pipeline. Anh có thể bấm "Chạy tiếp từ bước lỗi" để tiếp tục.'
        : failed
          ? 'Pipeline tạm dừng tại bước lỗi. Anh có thể thử chạy tiếp từ bước này.'
          : 'Đã hoàn thành chạy toàn bộ Pipeline.',
    );
  };

  // Trigger handlers
  const handleCreateTrigger = async () => {
    const trig: TriggerItem = {
      id: createId('trig'),
      name: 'Webhook / Bridge mới',
      method: 'POST',
      url: '',
      targetMode: 'auto',
      headersJson: '{\n  "Content-Type": "application/json"\n}',
      bodyJson: '{\n  "source": "ron-sho"\n}',
      createdAt: Date.now(),
    };
    await db.triggers.put(trig);
    onSyncAutomation?.('trigger', trig);
    setSelectedTriggerId(trig.id);
    onNotify('Đã tạo Trigger mới.');
  };

  const updateTrigger = async (patch: Partial<TriggerItem>) => {
    if (!currentTrigger) return;
    const updated: TriggerItem = { ...currentTrigger, ...patch };
    await db.triggers.put(updated);
    onSyncAutomation?.('trigger', updated);
  };

  const handleDeleteTrigger = async (id: string) => {
    await db.triggers.delete(id);
    onDeleteAutomation?.(id);
    const remaining = triggers.filter((t) => t.id !== id);
    setSelectedTriggerId(remaining[0]?.id ?? '');
    onNotify('Đã xóa Trigger.');
  };

  const requestTriggerRun = () => {
    if (!currentTrigger) return;
    if (!currentTrigger.url.trim()) {
      onNotify('Vui lòng nhập URL đích trước khi chạy Trigger.');
      return;
    }
    setPendingTriggerApproval(currentTrigger);
  };

  const currentTriggerResolution = currentTrigger?.url.trim()
    ? resolveTriggerTargetKind({
        url: currentTrigger.url.trim(),
        explicitTargetKind: currentTrigger.targetMode ?? 'auto',
        bridgeBaseUrl: settings.bridgeBaseUrl,
        ollamaBaseUrl: settings.ollamaBaseUrl,
      })
    : null;

  const approveAndRunTrigger = async () => {
    const trig = pendingTriggerApproval;
    if (!trig) return;
    setPendingTriggerApproval(null);
    setTriggerRunning(true);

    let parsedHeaders: Record<string, string> = {};
    if (trig.headersJson.trim()) {
      try {
        parsedHeaders = JSON.parse(trig.headersJson) as Record<string, string>;
      } catch {
        setTriggerRunning(false);
        onNotify('Headers JSON không hợp lệ.');
        return;
      }
    }

    const resolved = resolveTriggerTargetKind({
      url: trig.url.trim(),
      explicitTargetKind: trig.targetMode ?? 'auto',
      bridgeBaseUrl: settings.bridgeBaseUrl,
      ollamaBaseUrl: settings.ollamaBaseUrl,
    });

    // Attach configured Bridge token automatically when calling configured Bridge PC if not manually set
    if (
      resolved.targetKind === 'bridge_action' &&
      settings.bridgeToken.trim() &&
      !Object.keys(parsedHeaders).some((k) => k.toLowerCase() === 'x-ron-bridge-token')
    ) {
      parsedHeaders['X-RON-BRIDGE-TOKEN'] = settings.bridgeToken.trim();
    }

    let receipt: string | undefined;
    if (resolved.targetKind === 'webhook' || resolved.targetKind === 'bridge_action') {
      const approval = await issueServerApprovalReceipt({
        url: trig.url.trim(),
        method: trig.method,
        targetKind: resolved.targetKind,
        allowedBridgeOrigin: resolved.allowedBridgeOrigin,
        allowedOllamaOrigin: resolved.allowedOllamaOrigin,
      });
      if (!approval.ok || !approval.receipt) {
        setTriggerRunning(false);
        await logAudit({
          action: `Trigger ${trig.method} (${trig.name})`,
          target: trig.url.trim(),
          decision: 'error',
          detail: approval.error || 'Không thể cấp biên nhận phê duyệt.',
        });
        onNotify(`Bị chặn bởi bảo vệ đích: ${approval.error || 'Địa chỉ không hợp lệ.'}`);
        return;
      }
      receipt = approval.receipt;
    }

    const res = await executeHttpViaProxy({
      url: trig.url.trim(),
      method: trig.method,
      headers: parsedHeaders,
      body: trig.method === 'POST' ? trig.bodyJson : undefined,
      targetKind: resolved.targetKind,
      allowedBridgeOrigin: resolved.allowedBridgeOrigin,
      allowedOllamaOrigin: resolved.allowedOllamaOrigin,
      approvalReceipt: receipt,
    });

    const updatedTrig: TriggerItem = {
      ...trig,
      lastStatus: res.status,
      lastRunAt: Date.now(),
      lastResponse: res.error
        ? `Lỗi: ${res.error}`
        : `${res.body || `(HTTP ${res.status} ${res.statusText})`}${res.truncated ? '\n\n[Nội dung đã cắt gọn ở mốc 250KB]' : ''}`,
    };
    await db.triggers.put(updatedTrig);
    onSyncAutomation?.('trigger', updatedTrig);

    await logAudit({
      action: `Trigger ${trig.method} (${trig.name}) [${resolved.targetKind}]`,
      target: trig.url.trim(),
      decision: res.ok ? 'approved' : 'error',
      detail: res.error
        ? res.error
        : `HTTP ${res.status} ${res.statusText} (${res.durationMs}ms${res.redirectCount ? `, ${res.redirectCount} redirect` : ''})`,
    });

    setTriggerRunning(false);
    onNotify(
      res.ok
        ? `Trigger chạy thành công (HTTP ${res.status}, ${res.durationMs}ms).`
        : `Trigger lỗi: ${res.error || `HTTP ${res.status}`}`,
    );
  };

  const denyTriggerRun = async () => {
    if (!pendingTriggerApproval) return;
    await logAudit({
      action: `Trigger ${pendingTriggerApproval.method} (${pendingTriggerApproval.name})`,
      target: pendingTriggerApproval.url.trim(),
      decision: 'denied',
      detail: 'Người dùng từ chối thực thi Trigger.',
    });
    setPendingTriggerApproval(null);
    onNotify('Đã từ chối chạy Trigger.');
  };

  // Server Scheduler & Inbound Webhook handlers
  const handleCreateServerJob = async () => {
    if (!newJobName.trim()) {
      onNotify('Vui lòng nhập tên tác vụ máy chủ.');
      return;
    }
    setSavingServerJob(true);
    const res = await saveServerAutomationJob({
      name: newJobName.trim(),
      kind: newJobKind,
      enabled: true,
      intervalMinutes: newJobKind === 'interval' ? newJobInterval : 0,
      actionType: newJobAction,
      promptTemplate: newJobPrompt.trim(),
      webhookUrl: newJobAction === 'outbound_webhook' ? newJobWebhookUrl.trim() : undefined,
      webhookMethod: 'POST',
    });
    setSavingServerJob(false);
    if (!res.ok || !res.job) {
      onNotify(`Không thể tạo tác vụ máy chủ: ${res.error || 'Lỗi không xác định'}`);
      return;
    }
    setNewJobName('');
    setNewJobWebhookUrl('');
    if (res.job.hookSecret && !res.job.hookSecret.includes('****')) {
      setCreatedJobSecret({
        jobId: res.job.id,
        jobName: res.job.name,
        hookSecret: res.job.hookSecret,
      });
    }
    await loadServerJobs();
    onNotify('Đã đăng ký tác vụ chạy nền trên máy chủ. Hãy sao chép khóa bí mật ngay (chỉ hiện 1 lần).');
  };

  const handleToggleServerJob = async (job: ServerAutomationJobItem) => {
    const res = await saveServerAutomationJob({
      id: job.id,
      name: job.name,
      kind: job.kind,
      enabled: !job.enabled,
      intervalMinutes: job.intervalMinutes,
      actionType: job.actionType,
      promptTemplate: job.promptTemplate,
      webhookUrl: job.webhookUrl,
      webhookMethod: job.webhookMethod,
    });
    if (res.ok) {
      await loadServerJobs();
      onNotify(job.enabled ? `Đã tạm tắt "${job.name}".` : `Đã bật "${job.name}".`);
    }
  };

  const handleRunServerJobNow = async (job: ServerAutomationJobItem) => {
    setRunningServerJobId(job.id);
    const res = await runServerAutomationJob(job.id);
    setRunningServerJobId(null);
    await loadServerJobs();
    onNotify(
      res.ok
        ? `Tác vụ "${job.name}" chạy thành công (${res.run?.durationMs ?? 0}ms).`
        : `Tác vụ "${job.name}" báo lỗi: ${res.run?.summary || res.error || 'Không rõ'}`,
    );
  };

  const handleDeleteServerJob = async (jobId: string) => {
    const res = await deleteServerAutomationJob(jobId);
    if (res.ok) {
      await loadServerJobs();
      onNotify('Đã xóa tác vụ máy chủ.');
    }
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    onNotify(`Đã sao chép ${label}.`);
  };

  const currentPipeRuns = pipelineRuns
    .filter((r) => !currentPipeline || r.pipelineId === currentPipeline.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 8);

  const originBase = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Tự động hóa
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Chuỗi AI đa bước (Abort · Retry · Resume), Trigger định tuyến chuẩn Bridge/Webhook và Bộ lập lịch chạy nền máy chủ.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('pipeline')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'pipeline'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Pipeline
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('triggers')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'triggers'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Triggers
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('server')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'server'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Server className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Lịch chạy & Webhook</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Pipeline */}
      {activeTab === 'pipeline' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left Pipeline List */}
          <div className="border-b border-[var(--border-hairline)] p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Danh sách Pipeline
              </span>
              <button
                type="button"
                onClick={handleCreatePipeline}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Tạo mới</span>
              </button>
            </div>
            <div className="space-y-1">
              {pipelines.map((p) => (
                <div
                  key={p.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                    currentPipeline?.id === p.id
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPipelineId(p.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-medium">{p.name}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {p.steps.length} bước
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePipeline(p.id)}
                    aria-label={`Xóa pipeline ${p.name}`}
                    className="text-[var(--text-muted)] transition-opacity hover:text-red-400 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right Pipeline Editor & Runner */}
          <div className="space-y-6 p-6 lg:col-span-9 lg:overflow-y-auto">
            {currentPipeline ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Tên Pipeline
                    </label>
                    <input
                      type="text"
                      value={currentPipeline.name}
                      onChange={(e) => updatePipeline({ name: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Mô tả ngắn
                    </label>
                    <input
                      type="text"
                      value={currentPipeline.description}
                      onChange={(e) => updatePipeline({ description: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Steps */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Các bước thực thi (hỗ trợ biến <code className="font-mono">{'{{input}}'}</code> và <code className="font-mono">{'{{prev}}'}</code>)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddStep}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Thêm bước</span>
                    </button>
                  </div>

                  {currentPipeline.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      className={`space-y-2.5 rounded-xl border p-4 transition-colors ${
                        runningStepIdx === idx
                          ? 'border-[var(--accent-primary)] bg-[var(--bg-active)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          0{idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={step.name}
                          onChange={(e) => handleUpdateStep(step.id, { name: e.target.value })}
                          aria-label={`Tên bước ${idx + 1}`}
                          className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
                        />
                        <select
                          aria-label={`Vai trò AI cho bước ${idx + 1}`}
                          value={step.roleId ?? ''}
                          onChange={(e) =>
                            handleUpdateStep(step.id, { roleId: e.target.value || null })
                          }
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] focus:outline-none"
                        >
                          <option value="">Vai trò mặc định</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            checked={Boolean(step.enableWebSearch)}
                            onChange={(e) =>
                              handleUpdateStep(step.id, { enableWebSearch: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                          />
                          <Globe className="h-3 w-3" strokeWidth={1.75} />
                          <span>Web Search</span>
                        </label>
                        {currentPipeline.steps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStep(step.id)}
                            aria-label={`Xóa bước ${step.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={3}
                        value={step.promptTemplate}
                        onChange={(e) =>
                          handleUpdateStep(step.id, { promptTemplate: e.target.value })
                        }
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                {/* Run Box */}
                <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Đầu vào chạy Pipeline (<code className="font-mono">{'{{input}}'}</code>)
                  </label>
                  <textarea
                    rows={3}
                    value={pipelineInput}
                    onChange={(e) => setPipelineInput(e.target.value)}
                    placeholder="Nhập đề bài, ý tưởng hoặc dữ liệu cần chạy qua toàn bộ Pipeline…"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Tự động thử lại tối đa 2 lần khi gặp lỗi tạm thời (429/503/mạng).
                    </span>
                    <div className="flex items-center gap-2">
                      {!runningPipeline && failedStepIndex !== null && (
                        <button
                          type="button"
                          onClick={() => runPipelineFromIndex(failedStepIndex)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Chạy tiếp từ bước 0{failedStepIndex + 1}</span>
                        </button>
                      )}
                      {runningPipeline ? (
                        <button
                          type="button"
                          onClick={handleStopPipeline}
                          className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/25 whitespace-nowrap"
                        >
                          <Square className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Dừng chạy (Abort)</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => runPipelineFromIndex(0)}
                          className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Chạy Pipeline</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Outputs */}
                {liveOutputs.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                      Kết quả phiên chạy hiện tại
                    </h3>
                    {liveOutputs.map((out, i) => (
                      <div
                        key={out.stepId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                      >
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--text-primary)]">
                            0{i + 1}. {out.stepName}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                            {(out.durationMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        {out.error ? (
                          <p className="text-xs text-red-400">{out.error}</p>
                        ) : (
                          <MarkdownRenderer content={out.output} />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Run History */}
                {currentPipeRuns.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                      Lịch sử chạy gần đây
                    </h3>
                    <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)]">
                      {currentPipeRuns.map((run) => (
                        <div key={run.id} className="px-4 py-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {run.input.slice(0, 80)}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                              {run.status === 'completed' ? 'Hoàn tất' : 'Lỗi'} ·{' '}
                              {formatViDateTime(run.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                Chưa có Pipeline nào. Nhấn “Tạo mới” để bắt đầu.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Triggers */}
      {activeTab === 'triggers' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left Trigger List */}
          <div className="border-b border-[var(--border-hairline)] p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Danh sách Triggers
              </span>
              <button
                type="button"
                onClick={handleCreateTrigger}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Tạo mới</span>
              </button>
            </div>
            <div className="space-y-1">
              {triggers.map((t) => (
                <div
                  key={t.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                    currentTrigger?.id === t.id
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTriggerId(t.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-medium">{t.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {t.method} {t.lastStatus ? `· HTTP ${t.lastStatus}` : ''}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTrigger(t.id)}
                    aria-label={`Xóa trigger ${t.name}`}
                    className="text-[var(--text-muted)] transition-opacity hover:text-red-400 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right Trigger Editor */}
          <div className="space-y-5 p-6 lg:col-span-9 lg:overflow-y-auto">
            {currentTrigger ? (
              <>
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Tên Trigger
                    </label>
                    <input
                      type="text"
                      value={currentTrigger.name}
                      onChange={(e) => updateTrigger({ name: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Phương thức
                    </label>
                    <select
                      aria-label="Phương thức HTTP Trigger"
                      value={currentTrigger.method}
                      onChange={(e) =>
                        updateTrigger({ method: e.target.value as 'GET' | 'POST' })
                      }
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:outline-none"
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Loại đích kết nối
                    </label>
                    <select
                      aria-label="Loại đích kết nối Trigger"
                      value={currentTrigger.targetMode ?? 'auto'}
                      onChange={(e) =>
                        updateTrigger({
                          targetMode: e.target.value as
                            | 'auto'
                            | 'webhook'
                            | 'bridge_action'
                            | 'ollama_chat',
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                    >
                      <option value="auto">Tự động nhận diện (Khuyên dùng)</option>
                      <option value="bridge_action">Bridge PC (Local / LAN)</option>
                      <option value="webhook">Webhook công khai (HTTPS)</option>
                      <option value="ollama_chat">Ollama Local</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs text-[var(--text-muted)]">
                      URL Webhook / Bridge PC
                    </label>
                    {currentTriggerResolution && (
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        Định tuyến:{' '}
                        <strong className="text-[var(--text-primary)]">
                          {currentTriggerResolution.targetKind === 'bridge_action'
                            ? 'Bridge PC'
                            : currentTriggerResolution.targetKind === 'ollama_chat'
                              ? 'Ollama Local'
                              : 'Webhook ngoài'}
                        </strong>
                      </span>
                    )}
                  </div>
                  <input
                    type="url"
                    value={currentTrigger.url}
                    onChange={(e) => updateTrigger({ url: e.target.value })}
                    placeholder="https://… hoặc http://localhost:8080/api/v2/chatbot/health"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Headers (JSON)
                    </label>
                    <textarea
                      rows={5}
                      value={currentTrigger.headersJson}
                      onChange={(e) => updateTrigger({ headersJson: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">
                      Body (JSON — dùng cho POST)
                    </label>
                    <textarea
                      rows={5}
                      disabled={currentTrigger.method === 'GET'}
                      value={currentTrigger.bodyJson}
                      onChange={(e) => updateTrigger({ bodyJson: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] disabled:opacity-45 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Human-in-the-loop Approval Card before external HTTP call */}
                {pendingTriggerApproval && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          Phê duyệt hành động — Gửi yêu cầu HTTP ({currentTriggerResolution?.targetKind === 'bridge_action' ? 'Bridge PC' : currentTriggerResolution?.targetKind === 'ollama_chat' ? 'Ollama Local' : 'Webhook ngoài'})
                        </div>
                        <div className="font-mono text-xs text-[var(--text-secondary)] break-all">
                          {pendingTriggerApproval.method} {pendingTriggerApproval.url}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={approveAndRunTrigger}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--btn-primary-fg)] whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Cho phép</span>
                          </button>
                          <button
                            type="button"
                            onClick={denyTriggerRun}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {currentTrigger.lastRunAt
                        ? `Lần chạy gần nhất: ${formatViDateTime(currentTrigger.lastRunAt)}`
                        : 'Chưa chạy lần nào'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={triggerRunning}
                    onClick={requestTriggerRun}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{triggerRunning ? 'Đang gửi…' : 'Gửi yêu cầu'}</span>
                  </button>
                </div>

                {currentTrigger.lastResponse !== undefined && (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)] p-4">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Phản hồi gần nhất
                      </span>
                      <span className="font-mono tabular-nums text-[var(--text-muted)]">
                        HTTP {currentTrigger.lastStatus ?? 0}
                      </span>
                    </div>
                    <pre className="max-h-64 overflow-auto font-mono text-xs text-[var(--text-primary)] whitespace-pre-wrap">
                      {currentTrigger.lastResponse}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                Chưa có Trigger nào. Nhấn “Tạo mới” để cấu hình Webhook hoặc Bridge PC.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Server Scheduler & Inbound Webhook */}
      {activeTab === 'server' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl space-y-6">
            {/* Create Server Job Form */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Đăng ký tác vụ chạy nền & Đầu nhận Inbound Webhook
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Chạy ngay trên máy chủ Express kể cả khi đóng trình duyệt — nhận kích hoạt từ n8n, Zapier, CRM qua <code className="font-mono">/api/hooks/:id</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadServerJobs()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingServerJobs ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                  <span>Làm mới</span>
                </button>
              </div>

              {/* Honest container persistence notice (GP-07) */}
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.75} />
                <span className="text-[var(--text-secondary)]">
                  Lưu ý lưu trữ: Lịch chạy máy chủ hiện lưu cục bộ tại tệp tạm container (<code className="font-mono text-[11px]">/tmp</code>) và có thể đặt lại khi máy chủ khởi động lại nếu chưa gắn cơ sở dữ liệu bền vững.
                </span>
              </div>

              {/* One-Time Hook Secret Reveal Banner */}
              {createdJobSecret && (
                <div
                  data-testid="one-time-hook-secret-banner"
                  className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-400">
                      Khóa X-RON-HOOK-SECRET của “{createdJobSecret.jobName}” (chỉ hiển thị 1 lần duy nhất)
                    </span>
                    <button
                      type="button"
                      onClick={() => setCreatedJobSecret(null)}
                      className="rounded px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      Đã lưu, ẩn ngay
                    </button>
                  </div>
                  <div className="flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
                    <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-primary)]">
                      {createdJobSecret.hookSecret}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(createdJobSecret.hookSecret, 'khóa bí mật X-RON-HOOK-SECRET')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--btn-primary-fg)] hover:opacity-90"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Sao chép khóa</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Tên tác vụ</label>
                  <input
                    type="text"
                    value={newJobName}
                    onChange={(e) => setNewJobName(e.target.value)}
                    placeholder="VD: Báo cáo sáng 8h / Nhận đơn hàng CRM"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Cách kích hoạt</label>
                  <select
                    value={newJobKind}
                    onChange={(e) => setNewJobKind(e.target.value as 'interval' | 'inbound_webhook')}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="interval">Định kỳ trên máy chủ</option>
                    <option value="inbound_webhook">Inbound Webhook (/api/hooks)</option>
                  </select>
                </div>
                {newJobKind === 'interval' && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs text-[var(--text-muted)]">Chu kỳ (phút)</label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={newJobInterval}
                      onChange={(e) => setNewJobInterval(Number(e.target.value) || 60)}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                )}
                <div className={newJobKind === 'interval' ? 'sm:col-span-3' : 'sm:col-span-5'}>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">Hành động thực thi</label>
                  <select
                    value={newJobAction}
                    onChange={(e) => setNewJobAction(e.target.value as 'gemini_prompt' | 'outbound_webhook')}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="gemini_prompt">Gọi Gemini AI xử lý Prompt</option>
                    <option value="outbound_webhook">Gửi tiếp Webhook ngoài (HTTPS)</option>
                  </select>
                </div>
              </div>

              {newJobAction === 'outbound_webhook' && (
                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">URL Webhook đích (HTTPS)</label>
                  <input
                    type="url"
                    value={newJobWebhookUrl}
                    onChange={(e) => setNewJobWebhookUrl(e.target.value)}
                    placeholder="https://hooks.example.com/..."
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Prompt xử lý / Ghi chú gửi kèm
                </label>
                <textarea
                  rows={2}
                  value={newJobPrompt}
                  onChange={(e) => setNewJobPrompt(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingServerJob}
                  onClick={() => void handleCreateServerJob()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{savingServerJob ? 'Đang lưu…' : 'Tạo tác vụ máy chủ'}</span>
                </button>
              </div>
            </div>

            {/* Active Server Jobs */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Tác vụ máy chủ ({serverJobs.length})
                </h3>
              </div>
              {serverJobs.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                  Chưa có tác vụ chạy nền nào. Tạo một lịch chạy định kỳ hoặc đầu nhận Inbound Webhook ở trên.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {serverJobs.map((job) => {
                    const hookUrl = `${originBase}/api/hooks/${job.id}`;
                    return (
                      <div
                        key={job.id}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Webhook className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} />
                            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                              {job.name}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {job.kind === 'interval'
                                ? `Mỗi ${job.intervalMinutes} phút`
                                : 'Inbound Webhook'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleServerJob(job)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                job.enabled
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                                  : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                              }`}
                            >
                              {job.enabled ? 'Đang bật' : 'Đang tắt'}
                            </button>
                            <button
                              type="button"
                              disabled={runningServerJobId === job.id}
                              onClick={() => void handleRunServerJobNow(job)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                            >
                              <Play className="h-3 w-3" strokeWidth={1.75} />
                              <span>{runningServerJobId === job.id ? 'Đang chạy…' : 'Chạy ngay'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteServerJob(job.id)}
                              aria-label={`Xóa tác vụ ${job.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>

                        <div className="grid gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs sm:grid-cols-2">
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">Endpoint kích hoạt (POST)</div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <code className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                                {hookUrl}
                              </code>
                              <button
                                type="button"
                                onClick={() => copyText(hookUrl, 'URL Inbound Webhook')}
                                className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                title="Sao chép URL"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Header khóa xác thực (X-RON-HOOK-SECRET · Đã che bảo mật)
                            </div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <code className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                                {job.hookSecret}
                              </code>
                              {!job.hookSecret.includes('****') && (
                                <button
                                  type="button"
                                  onClick={() => copyText(job.hookSecret, 'khóa X-RON-HOOK-SECRET')}
                                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  title="Sao chép khóa bí mật"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {job.lastSummary && (
                          <div className="text-xs text-[var(--text-secondary)]">
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              [{job.lastStatus === 'ok' ? 'OK' : 'ERR'} · {job.lastRunAt ? formatViDateTime(job.lastRunAt) : ''}]
                            </span>{' '}
                            {job.lastSummary}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Background Runs */}
            {serverRuns.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Nhật ký chạy nền gần đây ({serverRuns.length})
                </h3>
                <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                  {serverRuns.map((run) => (
                    <div key={run.id} className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)]">
                          {run.jobName}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {run.triggerSource} · {run.status === 'ok' ? 'Thành công' : 'Lỗi'} · {run.durationMs}ms · {formatViDateTime(run.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[var(--text-secondary)]">{run.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
