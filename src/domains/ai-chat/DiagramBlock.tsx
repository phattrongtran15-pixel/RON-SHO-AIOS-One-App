import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Eye, WrapText } from 'lucide-react';
import {
  parseSimpleMermaidFlowchart,
  type ParsedMermaidFlowchart,
} from '../../core/logic';

interface DiagramBlockProps {
  language: string;
  code: string;
}

const FlowchartSvg: React.FC<{ chart: ParsedMermaidFlowchart }> = ({ chart }) => {
  const isHorizontal = chart.direction === 'LR';

  // Compute topological depth (layers) for clean layout
  const layout = useMemo(() => {
    const incoming = new Map<string, number>();
    const adj = new Map<string, string[]>();
    for (const n of chart.nodes) {
      incoming.set(n.id, 0);
      adj.set(n.id, []);
    }
    for (const e of chart.edges) {
      adj.get(e.from)?.push(e.to);
      incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
    }

    const levelMap = new Map<string, number>();
    const queue: string[] = [];
    for (const n of chart.nodes) {
      if ((incoming.get(n.id) ?? 0) === 0) {
        levelMap.set(n.id, 0);
        queue.push(n.id);
      }
    }
    if (queue.length === 0 && chart.nodes.length > 0) {
      levelMap.set(chart.nodes[0].id, 0);
      queue.push(chart.nodes[0].id);
    }

    let safety = 0;
    while (queue.length > 0 && safety < 200) {
      safety++;
      const curr = queue.shift()!;
      const currLvl = levelMap.get(curr) ?? 0;
      for (const nxt of adj.get(curr) ?? []) {
        const nextLvl = currLvl + 1;
        if ((levelMap.get(nxt) ?? -1) < nextLvl && nextLvl < chart.nodes.length + 2) {
          levelMap.set(nxt, nextLvl);
          queue.push(nxt);
        }
      }
    }

    for (const n of chart.nodes) {
      if (!levelMap.has(n.id)) levelMap.set(n.id, 0);
    }

    const layers = new Map<number, typeof chart.nodes>();
    for (const n of chart.nodes) {
      const lvl = levelMap.get(n.id) ?? 0;
      const arr = layers.get(lvl) ?? [];
      arr.push(n);
      layers.set(lvl, arr);
    }

    const nodeW = 168;
    const nodeH = 52;
    const gapX = isHorizontal ? 48 : 32;
    const gapY = isHorizontal ? 28 : 50;
    const pad = 22;

    const sortedLevels = Array.from(layers.keys()).sort((a, b) => a - b);
    const maxPerLayer = Math.max(
      ...sortedLevels.map((l) => (layers.get(l)?.length ?? 1)),
      1,
    );

    const coords = new Map<string, { x: number; y: number; w: number; h: number }>();

    if (isHorizontal) {
      const totalH = maxPerLayer * nodeH + (maxPerLayer - 1) * gapY;
      sortedLevels.forEach((lvl, colIdx) => {
        const group = layers.get(lvl) ?? [];
        const groupH = group.length * nodeH + (group.length - 1) * gapY;
        const startY = pad + (totalH - groupH) / 2;
        group.forEach((node, rowIdx) => {
          coords.set(node.id, {
            x: pad + colIdx * (nodeW + gapX),
            y: startY + rowIdx * (nodeH + gapY),
            w: nodeW,
            h: nodeH,
          });
        });
      });
      const width =
        pad * 2 + sortedLevels.length * nodeW + Math.max(0, sortedLevels.length - 1) * gapX;
      const height = pad * 2 + totalH;
      return { coords, width, height };
    } else {
      const totalW = maxPerLayer * nodeW + (maxPerLayer - 1) * gapX;
      sortedLevels.forEach((lvl, rowIdx) => {
        const group = layers.get(lvl) ?? [];
        const groupW = group.length * nodeW + (group.length - 1) * gapX;
        const startX = pad + (totalW - groupW) / 2;
        group.forEach((node, colIdx) => {
          coords.set(node.id, {
            x: startX + colIdx * (nodeW + gapX),
            y: pad + rowIdx * (nodeH + gapY),
            w: nodeW,
            h: nodeH,
          });
        });
      });
      const width = pad * 2 + totalW;
      const height =
        pad * 2 + sortedLevels.length * nodeH + Math.max(0, sortedLevels.length - 1) * gapY;
      return { coords, width, height };
    }
  }, [chart, isHorizontal]);

  return (
    <div className="overflow-x-auto px-4 py-5">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{ maxWidth: `${layout.width}px` }}
        className="mx-auto block h-auto w-full"
        role="img"
        aria-label="Sơ đồ luồng Mermaid"
      >
        <defs>
          <marker
            id="ron-mermaid-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" fill="var(--text-muted)" />
          </marker>
        </defs>

        {chart.edges.map((edge, idx) => {
          const from = layout.coords.get(edge.from);
          const to = layout.coords.get(edge.to);
          if (!from || !to) return null;

          let x1: number;
          let y1: number;
          let x2: number;
          let y2: number;

          if (isHorizontal) {
            x1 = from.x + from.w;
            y1 = from.y + from.h / 2;
            x2 = to.x;
            y2 = to.y + to.h / 2;
          } else {
            x1 = from.x + from.w / 2;
            y1 = from.y + from.h;
            x2 = to.x + to.w / 2;
            y2 = to.y;
          }

          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2;
          const pathD = isHorizontal
            ? `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`
            : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

          return (
            <g key={`${edge.from}-${edge.to}-${idx}`}>
              <path
                d={pathD}
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth={1.4}
                markerEnd="url(#ron-mermaid-arrow)"
              />
              {edge.label && (
                <g>
                  <rect
                    x={midX - Math.min(72, edge.label.length * 3.6 + 10)}
                    y={midY - 10}
                    width={Math.min(144, edge.label.length * 7.2 + 20)}
                    height={20}
                    rx={6}
                    fill="var(--bg-elevated)"
                    stroke="var(--border-hairline)"
                  />
                  <text
                    x={midX}
                    y={midY + 4}
                    textAnchor="middle"
                    fill="var(--text-secondary)"
                    fontSize={11}
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {edge.label.length > 20 ? `${edge.label.slice(0, 19)}…` : edge.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {chart.nodes.map((node) => {
          const box = layout.coords.get(node.id);
          if (!box) return null;
          const radius = node.shape === 'round' ? 24 : node.shape === 'diamond' ? 14 : 8;
          const displayLabel =
            node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label;

          return (
            <g key={node.id}>
              <rect
                x={box.x}
                y={box.y}
                width={box.w}
                height={box.h}
                rx={radius}
                fill="var(--bg-elevated)"
                stroke="var(--border-strong)"
                strokeWidth={1.25}
              />
              <text
                x={box.x + box.w / 2}
                y={box.y + box.h / 2 + 4}
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize={12.5}
                fontWeight={500}
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {displayLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const DiagramBlock: React.FC<DiagramBlockProps> = ({ language, code }) => {
  const parsedChart = useMemo(() => parseSimpleMermaidFlowchart(code), [code]);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>(
    parsedChart ? 'preview' : 'code',
  );
  const [wrapLines, setWrapLines] = useState(false);
  const [copied, setCopied] = useState(false);

  const label =
    language.toLowerCase() === 'mermaid'
      ? 'Mermaid'
      : language.toLowerCase() === 'ascii'
        ? 'Sơ đồ ASCII'
        : 'Sơ đồ kiến trúc';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      data-testid="diagram-block"
      className="my-5 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <div className="flex items-center gap-1">
          {parsedChart && (
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'preview' ? 'code' : 'preview'))}
              className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {viewMode === 'preview' ? (
                <>
                  <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Mã nguồn</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Xem sơ đồ</span>
                </>
              )}
            </button>
          )}
          {(!parsedChart || viewMode === 'code') && (
            <button
              type="button"
              onClick={() => setWrapLines((v) => !v)}
              title="Bật hoặc tắt xuống dòng tự động"
              className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] transition-colors hover:bg-[var(--bg-hover)] ${
                wrapLines
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <WrapText className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Chép</span>
              </>
            )}
          </button>
        </div>
      </div>

      {parsedChart && viewMode === 'preview' ? (
        <FlowchartSvg chart={parsedChart} />
      ) : (
        <pre
          className={`overflow-x-auto px-5 py-5 font-mono text-[13px] leading-[1.6] text-[var(--text-primary)] ${
            wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
          }`}
        >
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
};
