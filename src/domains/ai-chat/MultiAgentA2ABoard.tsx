import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  GitMerge,
  Network,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  buildOpenClawRouteRequest,
  createStarterA2AAgentCards,
  orchestrateMultiAgentGoal,
  SWARM_MODE_METADATA,
  validateA2AAgentCard,
  type A2AAgentCard,
  type A2ATaskEnvelope,
  type SwarmOrchestrationMode,
  type SwarmOrchestrationPlan,
} from '../../core/multiAgentA2A';
import { logAudit } from '../../core/db';

interface MultiAgentA2ABoardProps {
  onNotify: (msg: string) => void;
}

export const MultiAgentA2ABoard: React.FC<MultiAgentA2ABoardProps> = ({ onNotify }) => {
  const [cards, setCards] = useState<A2AAgentCard[]>(() => createStarterA2AAgentCards());
  const [goalInput, setGoalInput] = useState(
    'Phân tích lỗ hổng kiến trúc, đề xuất bản vá và kiểm chứng chéo độc lập GP-07',
  );
  const [mode, setMode] = useState<SwarmOrchestrationMode>('cross_verify_gp07');
  const [activePlan, setActivePlan] = useState<SwarmOrchestrationPlan | null>(null);
  const [envelopes, setEnvelopes] = useState<A2ATaskEnvelope[]>([]);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);

  // Add custom OpenClaw / External A2A node form
  const [showAddCard, setShowAddCard] = useState(false);
  const [newNodeName, setNewNodeName] = useState('');
  const [newNodeEndpoint, setNewNodeEndpoint] = useState('https://openclaw-node.tailnet.ts.net/a2a/v1/tasks');
  const [cardError, setCardError] = useState<string | null>(null);

  const handleLaunchSwarm = async () => {
    setDispatchNotice(null);
    const res = orchestrateMultiAgentGoal({
      goal: goalInput,
      mode,
      cards,
    });
    if (!res.ok) {
      setDispatchNotice(res.error);
      onNotify(res.error);
      return;
    }

    const hydratedPlan: SwarmOrchestrationPlan = {
      ...res.plan,
      lanes: res.plan.lanes.map((lane) => ({
        ...lane,
        envelope: {
          ...lane.envelope,
          status: lane.role === 'verifier' ? 'awaiting_verify' : 'dispatched',
          resultSummary:
            lane.role === 'verifier'
              ? `Sẵn sàng kiểm chứng độc lập (Builder=${res.plan.builderAgentId} ≠ Verifier=${res.plan.verifierAgentId})`
              : `Đã phát gói A2ATaskEnvelope trong ngữ cảnh cô lập "${lane.isolatedContextScope}"`,
        },
      })),
    };

    setActivePlan(hydratedPlan);
    setEnvelopes((prev) => [
      ...hydratedPlan.lanes.map((l) => l.envelope),
      ...prev,
    ].slice(0, 20));

    await logAudit({
      action: 'a2a_swarm_orchestrated',
      target: hydratedPlan.planId,
      decision: 'executed',
      detail: `Mode=${mode} · Builder=${hydratedPlan.builderAgentId} ≠ Verifier=${hydratedPlan.verifierAgentId} · ${hydratedPlan.lanes.length} lanes`,
    });
    onNotify(
      `Đã khởi chạy Swarm (${SWARM_MODE_METADATA[mode].labelVi}) với ${hydratedPlan.lanes.length} Subagent cô lập.`,
    );
  };

  const handleMarkLaneVerified = (laneId: string) => {
    if (!activePlan) return;
    setActivePlan({
      ...activePlan,
      lanes: activePlan.lanes.map((lane) =>
        lane.laneId === laneId
          ? {
              ...lane,
              envelope: {
                ...lane.envelope,
                status: 'verified',
                updatedAt: Date.now(),
                resultSummary: 'Đã xác nhận vượt qua Verification Oracle & luật GP-07.',
              },
            }
          : lane,
      ),
    });
    onNotify('Đã chốt trạng thái VERIFIED cho nhánh Subagent.');
  };

  const handleRouteToOpenClaw = (card: A2AAgentCard) => {
    const sampleEnv =
      envelopes[0] ||
      activePlan?.lanes[0]?.envelope || {
        taskId: `a2a_${Date.now().toString(36)}`,
        fromAgent: 'agent_foreman_ronsho',
        toAgent: card.id,
        intent: goalInput,
        payload: { mode },
        artifactRefs: [],
        verificationOracle: 'gp07_independent_oracle',
        status: 'queued' as const,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    const req = buildOpenClawRouteRequest(card, sampleEnv);
    if (!req.ok) {
      setDispatchNotice(req.error);
      onNotify(req.error);
      return;
    }
    setDispatchNotice(
      `Đã chuẩn bị A2A Envelope an toàn (GP-09 verified, không nhúng token trong URL) tới ${req.targetUrl}. Kết nối Tailscale / Bridge PC để gửi trực tiếp.`,
    );
    onNotify(`Đã định tuyến gói A2A chuẩn bị gửi tới ${card.name}.`);
  };

  const handleAddExternalCard = (e: React.FormEvent) => {
    e.preventDefault();
    setCardError(null);
    const candidate: A2AAgentCard = {
      id: `node_${Date.now().toString(36)}`,
      name: newNodeName.trim() || 'OpenClaw Remote Node',
      role: 'external_router',
      capabilities: ['a2a_remote_routing', 'tailscale_mesh'],
      endpoint: newNodeEndpoint.trim(),
      channel: 'openclaw_tailscale',
      authScope: 'a2a:bearer_session_only',
      status: 'standby',
    };
    const check = validateA2AAgentCard(candidate);
    if (!check.ok) {
      setCardError(check.error || 'Agent Card không hợp lệ.');
      return;
    }
    setCards((prev) => [...prev, candidate]);
    setNewNodeName('');
    setShowAddCard(false);
    onNotify(`Đã thêm nút A2A "${candidate.name}" vào danh bạ định tuyến.`);
  };

  return (
    <div className="space-y-4" data-testid="multi-agent-a2a-board">
      {/* Swarm Control Board Header & 4 Modes */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Swarm Control Board &amp; A2A Protocol (OpenClaw Routing)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Điều phối Subagent song song trong ngữ cảnh cô lập · Bắt buộc tách Builder ≠
                Verifier theo luật GP-07
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
            <ShieldCheck className="h-3 w-3" />
            GP-07 Builder ≠ Verifier
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(SWARM_MODE_METADATA) as SwarmOrchestrationMode[]).map((mId) => {
            const meta = SWARM_MODE_METADATA[mId];
            const active = mode === mId;
            return (
              <button
                key={mId}
                type="button"
                data-testid={`a2a-mode-${mId}`}
                onClick={() => setMode(mId)}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {meta.labelVi}
                </div>
                <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">{meta.summary}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            data-testid="a2a-goal-input"
            placeholder="Nhập mục tiêu lớn để phân rã thành Subagents / A2A Envelopes..."
            className="flex-1 min-w-[220px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <button
            type="button"
            data-testid="a2a-launch-swarm-btn"
            onClick={() => void handleLaunchSwarm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-white hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Khởi chạy Điều phối A2A
          </button>
        </div>

        {dispatchNotice && (
          <div
            data-testid="a2a-dispatch-notice"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)]"
          >
            {dispatchNotice}
          </div>
        )}
      </div>

      {/* Active Swarm Lanes */}
      {activePlan && (
        <div
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
          data-testid="a2a-active-plan"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <GitMerge className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>
                Kế hoạch {activePlan.planId} · {SWARM_MODE_METADATA[activePlan.mode].labelVi}
              </span>
            </div>
            <span className="font-mono text-[10.5px] text-emerald-400">
              Builder: {activePlan.builderAgentId} ≠ Verifier: {activePlan.verifierAgentId}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {activePlan.lanes.map((lane) => (
              <div
                key={lane.laneId}
                data-testid={`a2a-lane-${lane.role}`}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {lane.agentName}
                  </span>
                  <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--accent-primary)]">
                    {lane.role}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {lane.envelope.intent}
                </div>
                <div className="font-mono text-[10px] text-[var(--text-muted)]">
                  Scope: {lane.isolatedContextScope} · Oracle: {lane.envelope.verificationOracle}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
                  <span
                    className={`text-[10.5px] font-medium ${
                      lane.envelope.status === 'verified' ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {lane.envelope.status.toUpperCase()}
                  </span>
                  {lane.envelope.status !== 'verified' && (
                    <button
                      type="button"
                      onClick={() => handleMarkLaneVerified(lane.laneId)}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-2 py-0.5 text-[10.5px] text-emerald-400 hover:bg-emerald-500/10"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Chốt Verified
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* A2A Agent Cards Directory (Internal + Bridge PC + OpenClaw Tailscale) */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold">
            Danh bạ A2A Agent Cards ({cards.length} nút nội bộ, Bridge PC &amp; OpenClaw)
          </div>
          <button
            type="button"
            onClick={() => setShowAddCard((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="h-3 w-3" />
            Thêm nút OpenClaw / A2A
          </button>
        </div>

        {showAddCard && (
          <form
            onSubmit={handleAddExternalCard}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={newNodeName}
                onChange={(e) => setNewNodeName(e.target.value)}
                placeholder="Tên nút A2A (VD: OpenClaw Home Server)"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newNodeEndpoint}
                onChange={(e) => setNewNodeEndpoint(e.target.value)}
                placeholder="https://node.tailnet.ts.net/a2a/v1/tasks"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            {cardError && <div className="text-[11px] text-red-400">{cardError}</div>}
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
            >
              Lưu A2AAgentCard
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {cards.map((card) => (
            <div
              key={card.id}
              data-testid={`a2a-card-${card.id}`}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {card.channel === 'openclaw_tailscale' ? (
                    <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Bot className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  )}
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {card.name}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">{card.channel}</span>
              </div>
              <div className="font-mono text-[10.5px] text-[var(--text-muted)] truncate">
                {card.endpoint} · scope: {card.authScope}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {card.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
                {card.channel !== 'internal' && (
                  <button
                    type="button"
                    onClick={() => handleRouteToOpenClaw(card)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Send className="h-3 w-3" />
                    Định tuyến A2A
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
