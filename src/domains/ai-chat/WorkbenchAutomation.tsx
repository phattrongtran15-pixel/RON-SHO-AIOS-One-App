import React, { useState } from 'react';
import {
  Check,
  Clock,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  executeHttpViaProxy,
  issueServerApprovalReceipt,
  streamAiResponse,
} from '../../core/aiGateway';
import { createId, db, logAudit } from '../../core/db';
import { formatViDateTime, resolvePipelineTemplate } from '../../core/logic';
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
  onNotify: (msg: string) => void;
}

export const WorkbenchAutomation: React.FC<WorkbenchAutomationProps> = ({
  pipelines,
  pipelineRuns,
  triggers,
  roles,
  settings,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'pipeline' | 'triggers'>('pipeline');

  // Pipeline state
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(
    pipelines[0]?.id ?? '',
  );
  const [pipelineInput, setPipelineInput] = useState('');
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [liveOutputs, setLiveOutputs] = useState<PipelineRunStepOutput[]>([]);

  // Trigger state
  const [selectedTriggerId, setSelectedTriggerId] = useState<string>(
    triggers[0]?.id ?? '',
  );
  const [pendingTriggerApproval, setPendingTriggerApproval] = useState<TriggerItem | null>(
    null,
  );
  const [triggerRunning, setTriggerRunning] = useState(false);

  const currentPipeline =
    pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0] ?? null;

  const currentTrigger =
    triggers.find((t) => t.id === selectedTriggerId) ?? triggers[0] ?? null;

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
        },
        {
          id: createId('step'),
          name: 'Bước 2',
          roleId: roles[0]?.id ?? null,
          promptTemplate: 'Dựa trên kết quả bước trước:\n{{prev}}\n\nHãy đề xuất hành động cụ thể.',
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await db.pipelines.put(newPipe);
    setSelectedPipelineId(newPipe.id);
    onNotify('Đã tạo Pipeline mới.');
  };

  const updatePipeline = async (patch: Partial<Pipeline>) => {
    if (!currentPipeline) return;
    await db.pipelines.update(currentPipeline.id, {
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const handleAddStep = async () => {
    if (!currentPipeline) return;
    const nextStep: PipelineStep = {
      id: createId('step'),
      name: `Bước ${currentPipeline.steps.length + 1}`,
      roleId: roles[0]?.id ?? null,
      promptTemplate: 'Tiếp tục xử lý kết quả trước:\n\n{{prev}}',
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
    const remaining = pipelines.filter((p) => p.id !== id);
    setSelectedPipelineId(remaining[0]?.id ?? '');
    onNotify('Đã xóa Pipeline.');
  };

  const handleRunPipeline = async () => {
    if (!currentPipeline) return;
    if (!pipelineInput.trim()) {
      onNotify('Vui lòng nhập dữ liệu đầu vào ({{input}}) trước khi chạy Pipeline.');
      return;
    }

    setRunningPipeline(true);
    setLiveOutputs([]);
    const stepOutputs: PipelineRunStepOutput[] = [];
    let prev = '';
    let failed = false;

    for (const step of currentPipeline.steps) {
      const started = Date.now();
      const role = roles.find((r) => r.id === step.roleId) ?? null;
      const prompt = resolvePipelineTemplate(step.promptTemplate, pipelineInput.trim(), prev);

      try {
        let output = '';
        await streamAiResponse({
          settings,
          model: settings.defaultModel,
          messages: [{ id: createId('m'), role: 'user', content: prompt, createdAt: Date.now() }],
          systemInstruction: role?.systemPrompt || '',
          enableWebSearch: false,
          enableTools: false,
          onChunk: (delta) => {
            output += delta;
          },
        });
        const item: PipelineRunStepOutput = {
          stepId: step.id,
          stepName: step.name,
          output,
          durationMs: Date.now() - started,
        };
        stepOutputs.push(item);
        prev = output;
        setLiveOutputs([...stepOutputs]);
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : 'Lỗi chạy bước Pipeline.';
        stepOutputs.push({
          stepId: step.id,
          stepName: step.name,
          output: '',
          durationMs: Date.now() - started,
          error: errMsg,
        });
        setLiveOutputs([...stepOutputs]);
        failed = true;
        break;
      }
    }

    await db.pipeline_runs.put({
      id: createId('prun'),
      pipelineId: currentPipeline.id,
      pipelineName: currentPipeline.name,
      input: pipelineInput.trim(),
      outputs: stepOutputs,
      status: failed ? 'failed' : 'completed',
      createdAt: Date.now(),
    });

    setRunningPipeline(false);
    onNotify(failed ? 'Pipeline dừng do lỗi API.' : 'Đã hoàn thành chạy Pipeline.');
  };

  // Trigger handlers
  const handleCreateTrigger = async () => {
    const trig: TriggerItem = {
      id: createId('trig'),
      name: 'Webhook mới',
      method: 'POST',
      url: '',
      headersJson: '{\n  "Content-Type": "application/json"\n}',
      bodyJson: '{\n  "source": "ron-sho"\n}',
      createdAt: Date.now(),
    };
    await db.triggers.put(trig);
    setSelectedTriggerId(trig.id);
    onNotify('Đã tạo Trigger mới.');
  };

  const updateTrigger = async (patch: Partial<TriggerItem>) => {
    if (!currentTrigger) return;
    await db.triggers.update(currentTrigger.id, patch);
  };

  const handleDeleteTrigger = async (id: string) => {
    await db.triggers.delete(id);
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

    const approval = await issueServerApprovalReceipt({
      url: trig.url.trim(),
      method: trig.method,
      targetKind: 'webhook',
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

    const res = await executeHttpViaProxy({
      url: trig.url.trim(),
      method: trig.method,
      headers: parsedHeaders,
      body: trig.method === 'POST' ? trig.bodyJson : undefined,
      targetKind: 'webhook',
      approvalReceipt: approval.receipt,
    });

    await db.triggers.update(trig.id, {
      lastStatus: res.status,
      lastRunAt: Date.now(),
      lastResponse: res.error ? `Lỗi: ${res.error}` : res.body || `(HTTP ${res.status} ${res.statusText})`,
    });

    await logAudit({
      action: `Trigger ${trig.method} (${trig.name})`,
      target: trig.url.trim(),
      decision: res.ok ? 'approved' : 'error',
      detail: res.error
        ? res.error
        : `HTTP ${res.status} ${res.statusText} (${res.durationMs}ms)`,
    });

    setTriggerRunning(false);
    onNotify(res.ok ? `Trigger chạy thành công (HTTP ${res.status}).` : `Trigger lỗi: ${res.error || `HTTP ${res.status}`}`);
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

  const currentPipeRuns = pipelineRuns
    .filter((r) => !currentPipeline || r.pipelineId === currentPipeline.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 8);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Tự động hóa
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Xây dựng chuỗi xử lý AI nhiều bước và kích hoạt HTTP / Webhook / Bridge PC có kiểm duyệt.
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
                    className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 text-[var(--text-muted)] hover:text-red-400"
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
                      className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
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
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={runningPipeline}
                      onClick={handleRunPipeline}
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--btn-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{runningPipeline ? 'Đang chạy chuỗi…' : 'Chạy Pipeline'}</span>
                    </button>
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
                    className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 text-[var(--text-muted)] hover:text-red-400"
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
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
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
                  <div>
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
                </div>

                <div>
                  <label className="mb-1 block text-xs text-[var(--text-muted)]">
                    URL Webhook / Bridge PC
                  </label>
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
                          Phê duyệt hành động — Gửi yêu cầu HTTP bên ngoài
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
    </div>
  );
};
