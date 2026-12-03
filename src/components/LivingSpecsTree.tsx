import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  GitBranch,
  Maximize2,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildLivingSpecsGraph,
  type LivingSpecNode,
  type SpecNodeHealth,
} from '../core/architectureConsolidation';
import { dispatchWorkerJob } from '../core/bridgeLiveClient';
import { FeatureExplainerButton } from './FeatureExplainerModal';

interface LivingSpecsTreeProps {
  bridgeConfigured: boolean;
  bridgeConnected: boolean | null;
  bridgeBaseUrl?: string;
  bridgeToken?: string;
  activeWorkerCount: number;
  artifactsCount: number;
  verifiedArtifactsCount: number;
  skillsCount: number;
  sensoryKillSwitch?: boolean;
  compact?: boolean;
  onNotify?: (msg: string) => void;
}

const HEALTH_STYLES: Record<
  SpecNodeHealth,
  { stroke: string; fill: string; text: string; label: string; dot: string }
> = {
  live: {
    stroke: '#10b981',
    fill: 'rgba(16, 185, 129, 0.14)',
    text: 'text-emerald-400',
    label: 'Sống · Live',
    dot: 'bg-emerald-400',
  },
  sandbox: {
    stroke: '#f59e0b',
    fill: 'rgba(245, 158, 11, 0.13)',
    text: 'text-amber-400',
    label: 'Sandbox / Chờ duyệt',
    dot: 'bg-amber-400',
  },
  offline: {
    stroke: '#ef4444',
    fill: 'rgba(239, 68, 68, 0.14)',
    text: 'text-red-400',
    label: 'Offline / Cảnh báo',
    dot: 'bg-red-400',
  },
};

export const LivingSpecsTree: React.FC<LivingSpecsTreeProps> = ({
  bridgeConfigured,
  bridgeConnected,
  bridgeBaseUrl = '',
  bridgeToken = '',
  activeWorkerCount,
  artifactsCount,
  verifiedArtifactsCount,
  skillsCount,
  sensoryKillSwitch = false,
  compact = false,
  onNotify,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('dot_orchestrator');
  const [activeDemoNodeId, setActiveDemoNodeId] = useState<string | null>(null);
  const [demoLog, setDemoLog] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const graph = useMemo(
    () =>
      buildLivingSpecsGraph({
        bridgeConnected,
        bridgeConfigured,
        activeWorkerCount,
        artifactsCount,
        verifiedArtifactsCount,
        skillsCount,
        sensoryKillSwitch,
        activeDemoNodeId,
      }),
    [
      bridgeConnected,
      bridgeConfigured,
      activeWorkerCount,
      artifactsCount,
      verifiedArtifactsCount,
      skillsCount,
      sensoryKillSwitch,
      activeDemoNodeId,
    ],
  );

  const selectedNode: LivingSpecNode | null =
    graph.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return graph.edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id);
  }, [graph.edges, selectedNode]);

  const handleRunNodeDemo = async (node: LivingSpecNode) => {
    setActiveDemoNodeId(node.id);
    const stamp = new Date().toLocaleTimeString('vi-VN');
    setDemoLog((prev) => [
      `[${stamp}] Kích hoạt luồng sống trên node "${node.label}" [${node.originLabel}]…`,
      ...prev.slice(0, 5),
    ]);
    if (node.id === 'tier_b_workers' || node.id === 'skills_orca' || node.id === 'dot_orchestrator') {
      try {
        const job = await dispatchWorkerJob(
          {
            title: `Specs Tree Demo · ${node.label}`,
            kind: 'artifact_build',
            stepLabels: ['Plan trên Cây Phả Hệ', `Thực thi ${node.label}`, 'Chốt Checkpoint GP-07'],
          },
          { baseUrl: bridgeBaseUrl, token: bridgeToken, connected: bridgeConnected },
        );
        setDemoLog((prev) => [
          `[${new Date().toLocaleTimeString('vi-VN')}] Worker ${job.jobId} đang chạy (${job.dataOrigin}).`,
          ...prev.slice(0, 5),
        ]);
        onNotify?.(`Đã chạy thử "${node.label}" (${job.jobId} · ${job.dataOrigin}).`);
      } catch {
        onNotify?.(`Đã kích hoạt luồng minh họa cục bộ trên "${node.label}".`);
      }
    } else {
      onNotify?.(`Đang chạy kiểm thử luồng dữ liệu trên "${node.label}" [${node.originLabel}].`);
    }
    window.setTimeout(() => {
      setActiveDemoNodeId((cur) => (cur === node.id ? null : cur));
    }, 4500);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-spec-node="true"]')) return;
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.dragging) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.dragging = false;
  };

  return (
    <section
      data-testid="living-specs-tree"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 overflow-hidden"
    >
      <style>{`
        @keyframes ronSpecDashFlow {
          from { stroke-dashoffset: 36; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes ronSpecBreath {
          0%, 100% { opacity: 0.35; transform: scale(1); }
          50% { opacity: 0.85; transform: scale(1.06); }
        }
        .ron-spec-flow {
          stroke-dasharray: 6 6;
          animation: ronSpecDashFlow 1.1s linear infinite;
        }
        .ron-spec-breath {
          transform-box: fill-box;
          transform-origin: center;
          animation: ronSpecBreath 2.4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .ron-spec-flow, .ron-spec-breath { animation: none !important; }
        }
      `}</style>

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              Living Specs Tree — Cây Phả Hệ Sống
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Sống: {graph.summary.liveCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Sandbox: {graph.summary.sandboxCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              Offline: {graph.summary.offlineCount}
            </span>
            <span aria-hidden="true">·</span>
            <span>Luồng đang chảy: {graph.summary.activeFlowCount}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FeatureExplainerButton featureId="capability_atlas" compact />
          <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
            <button
              type="button"
              data-testid="specs-tree-zoom-out"
              onClick={() => setZoom((z) => Math.max(0.65, Math.round((z - 0.15) * 100) / 100))}
              aria-label="Thu nhỏ cây phả hệ"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              data-testid="specs-tree-zoom-in"
              onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.15) * 100) / 100))}
              aria-label="Phóng to cây phả hệ"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="specs-tree-reset-view"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Đặt lại góc nhìn"
              title="Đặt lại góc nhìn"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Interactive SVG Graph + Right Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div
          className={`relative overflow-hidden bg-[#0c0e12] ${
            compact ? 'h-[360px]' : 'h-[450px]'
          }`}
        >
          <svg
            viewBox="0 0 840 440"
            className="h-full w-full cursor-grab active:cursor-grabbing select-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <defs>
              <pattern id="specsGridDots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="rgba(255,255,255,0.06)" />
              </pattern>
              <filter id="specsGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect width="840" height="440" fill="url(#specsGridDots)" />

            <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {/* Tier Guide Labels */}
              <text x="16" y="48" fill="rgba(255,255,255,0.28)" fontSize="10" fontFamily="monospace">
                SOVEREIGN
              </text>
              <text x="16" y="150" fill="rgba(255,255,255,0.28)" fontSize="10" fontFamily="monospace">
                ORCHESTRATOR
              </text>
              <text x="16" y="270" fill="rgba(255,255,255,0.28)" fontSize="10" fontFamily="monospace">
                CORE A–E
              </text>
              <text x="16" y="390" fill="rgba(255,255,255,0.28)" fontSize="10" fontFamily="monospace">
                FLEET &amp; VAULT
              </text>

              {/* Connecting Edges with Animated Live Pulse */}
              {graph.edges.map((edge) => {
                const src = graph.nodes.find((n) => n.id === edge.from);
                const dst = graph.nodes.find((n) => n.id === edge.to);
                if (!src || !dst) return null;
                const midY = (src.y + dst.y) / 2;
                const pathD = `M ${src.x} ${src.y + 24} C ${src.x} ${midY}, ${dst.x} ${midY}, ${dst.x} ${dst.y - 24}`;
                const st = HEALTH_STYLES[edge.health];
                return (
                  <g key={edge.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth={1.5}
                    />
                    {edge.active && (
                      <>
                        <path
                          d={pathD}
                          fill="none"
                          stroke={st.stroke}
                          strokeWidth={2.2}
                          className="ron-spec-flow"
                          filter="url(#specsGlow)"
                        />
                        <circle r="3.5" fill={st.stroke} filter="url(#specsGlow)">
                          <animateMotion dur="1.8s" repeatCount="indefinite" path={pathD} />
                        </circle>
                      </>
                    )}
                  </g>
                );
              })}

              {/* Interactive Nodes */}
              {graph.nodes.map((node) => {
                const st = HEALTH_STYLES[node.health];
                const isSelected = selectedNodeId === node.id;
                const w = node.tier === 'tier' ? 142 : 176;
                const h = 48;
                return (
                  <g
                    key={node.id}
                    data-spec-node="true"
                    data-testid={`specs-node-${node.id}`}
                    transform={`translate(${node.x - w / 2} ${node.y - h / 2})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label} - ${st.label}`}
                  >
                    {node.activePulse && (
                      <rect
                        x={-4}
                        y={-4}
                        width={w + 8}
                        height={h + 8}
                        rx={14}
                        fill="none"
                        stroke={st.stroke}
                        strokeWidth={1.6}
                        className="ron-spec-breath"
                      />
                    )}
                    <rect
                      x={0}
                      y={0}
                      width={w}
                      height={h}
                      rx={11}
                      fill="#151820"
                      stroke={isSelected ? '#ffffff' : st.stroke}
                      strokeWidth={isSelected ? 2 : 1.3}
                    />
                    <rect x={0} y={0} width={w} height={h} rx={11} fill={st.fill} />
                    <circle cx={14} cy={17} r={3.5} fill={st.stroke} />
                    <text
                      x={24}
                      y={20}
                      fill="#f5f5f5"
                      fontSize="11.5"
                      fontWeight="600"
                    >
                      {node.label}
                    </text>
                    <text
                      x={14}
                      y={36}
                      fill="rgba(229,231,235,0.72)"
                      fontSize="9.5"
                      fontFamily="monospace"
                    >
                      {node.subtitle}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-1.5 rounded-md bg-black/55 px-2.5 py-1 text-[10.5px] text-neutral-300 backdrop-blur-xs">
            <Maximize2 className="h-3 w-3 opacity-70" />
            <span>Kéo để di chuyển · Bấm từng Node để xem chi tiết &amp; chạy thử</span>
          </div>
        </div>

        {/* Right Node Inspector */}
        <div
          data-testid="specs-tree-inspector"
          className="flex flex-col border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 lg:border-t-0 lg:border-l"
        >
          {selectedNode ? (
            <div className="flex flex-1 flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    Chi tiết Node · {selectedNode.originLabel}
                  </div>
                  <h3 className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                    {selectedNode.label}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  aria-label="Đóng chi tiết Node"
                  className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`h-2 w-2 rounded-full ${HEALTH_STYLES[selectedNode.health].dot}`}
                />
                <span className={`font-medium ${HEALTH_STYLES[selectedNode.health].text}`}>
                  {HEALTH_STYLES[selectedNode.health].label}
                </span>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {selectedNode.subtitle}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {selectedNode.roleDescription}
              </p>

              <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-2.5">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Kết nối luồng dữ liệu ({connectedEdges.length})
                </div>
                <div className="space-y-1">
                  {connectedEdges.map((edge) => (
                    <div
                      key={edge.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-[var(--text-primary)]">{edge.label}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {edge.active ? 'FLOWING' : 'IDLE'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-testid="specs-tree-run-demo-btn"
                onClick={() => void handleRunNodeDemo(selectedNode)}
                className="mt-1 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-medium text-[var(--btn-primary-fg)] transition-opacity hover:opacity-92"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Chạy thử ({selectedNode.demoActionLabel})</span>
              </button>

              {demoLog.length > 0 && (
                <div
                  data-testid="specs-tree-demo-log"
                  className="mt-auto space-y-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 font-mono text-[10.5px] text-[var(--text-secondary)]"
                >
                  <div className="flex items-center gap-1.5 text-[var(--text-primary)]">
                    <Activity className="h-3 w-3 text-emerald-400" />
                    <span>Nhật ký chạy thử Live Pulse</span>
                  </div>
                  {demoLog.slice(0, 3).map((line, i) => (
                    <div key={i} className="truncate">
                      {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-[var(--text-muted)]">
              <ShieldCheck className="h-7 w-7 opacity-60" />
              <p className="mt-2">Bấm vào một Node trên Cây Phả Hệ để xem vai trò, kết nối và chạy thử trực tiếp.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
