import React, { useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BarChart3,
  Globe,
  Hand,
  MessageSquare,
  Play,
  Save,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { parseStructuredDataset } from '../../core/architectureConsolidation';
import { createId, db } from '../../core/db';
import type { ArtifactItem } from '../../core/types';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';

export type ChatSuperMode = 'standard' | 'browser_use' | 'deep_research' | 'data_analysis';

interface SuperModesBarProps {
  activeMode: ChatSuperMode;
  onChangeMode: (mode: ChatSuperMode) => void;
  bridgeConnected: boolean | null;
  activeSessionId?: string | null;
  onDispatchPrompt: (prompt: string) => void;
  onOpenLiveVoice: () => void;
  onOpenArtifact?: (artifactId: string) => void;
  onNotify?: (msg: string) => void;
}

const SAMPLE_CSV = `Thang,DoanhThu_Trieu,ChiPhi_Trieu,LoiNhuan_Trieu
Thang 01,420,260,160
Thang 02,510,295,215
Thang 03,485,280,205
Thang 04,630,340,290
Thang 05,710,365,345
Thang 06,825,405,420`;

export const SuperModesBar: React.FC<SuperModesBarProps> = ({
  activeMode,
  onChangeMode,
  bridgeConnected,
  activeSessionId,
  onDispatchPrompt,
  onOpenLiveVoice,
  onOpenArtifact,
  onNotify,
}) => {
  // Browser Use state
  const [browserUrl, setBrowserUrl] = useState('https://docs.ron-sho.local/dashboard');
  const [humanTakeover, setHumanTakeover] = useState(false);
  const [browserActions, setBrowserActions] = useState<Array<{ step: number; action: string; ts: string }>>([
    { step: 1, action: 'Mở phiên duyệt an toàn (Viewport sẵn sàng)', ts: '00:01' },
  ]);

  // Deep Research state
  const [researchTopic, setResearchTopic] = useState('');
  const [subQuestions, setSubQuestions] = useState<Array<{ q: string; status: 'done' | 'running' }>>([]);

  // Data Analysis state
  const [datasetText, setDatasetText] = useState('');
  const [datasetName, setDatasetName] = useState('du_lieu_phan_tich.csv');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsedData = useMemo(
    () => (datasetText.trim() ? parseStructuredDataset(datasetText, datasetName) : null),
    [datasetText, datasetName],
  );

  const handleRunBrowserStep = (cmd: string) => {
    if (humanTakeover) {
      onNotify?.('Đang ở chế độ Tiếp quản tay (Human Takeover) — tự động hóa đang tạm dừng.');
      return;
    }
    const nextStep = browserActions.length + 1;
    setBrowserActions((prev) => [
      ...prev.slice(-5),
      { step: nextStep, action: cmd, ts: new Date().toLocaleTimeString('vi-VN') },
    ]);
  };

  const handleLaunchDeepResearch = (e: React.FormEvent) => {
    e.preventDefault();
    const topic = researchTopic.trim();
    if (!topic) return;
    const generated = [
      { q: `1. Tổng quan thực trạng & dữ kiện gốc về "${topic}"`, status: 'done' as const },
      { q: `2. So sánh các phương án kiến trúc / đối thủ liên quan đến "${topic}"`, status: 'done' as const },
      { q: `3. Rủi ro, lỗ hổng GP-07 và lộ trình hành động cho "${topic}"`, status: 'running' as const },
    ];
    setSubQuestions(generated);
    onDispatchPrompt(
      `[DEEP RESEARCH MODE]\nHãy nghiên cứu đa luồng về: "${topic}".\nTách theo 3 nhánh con:\n${generated
        .map((g) => `- ${g.q}`)
        .join('\n')}\nYêu cầu tổng hợp thành báo cáo có trích dẫn chặt [1], [2], phân tách rõ dữ kiện đã kiểm chứng và điểm còn UNKNOWN.`,
    );
  };

  const handleUploadDataFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDatasetName(file.name);
    setDatasetText(text);
    e.target.value = '';
  };

  const handleSaveDataArtifact = async () => {
    if (!parsedData || parsedData.error || parsedData.rowCount === 0) return;
    const now = Date.now();
    const id = createId('art_data');
    const summaryRows = parsedData.numericColumns
      .map((c) => `| ${c.column} | ${c.min} | ${c.avg} | ${c.max} | ${c.sum} |`)
      .join('\n');
    const maxVal = Math.max(1, ...parsedData.chartSeries.map((s) => Math.abs(s.value)));
    const barsHtml = parsedData.chartSeries
      .map((s) => {
        const pct = Math.max(4, Math.round((Math.abs(s.value) / maxVal) * 100));
        return `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px"><span>${s.label}</span><strong>${s.value}</strong></div><div style="height:10px;background:#e5e7eb;border-radius:999px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#4f46e5"></div></div></div>`;
      })
      .join('');

    const htmlDoc = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phân tích ${datasetName}</title></head><body style="font-family:system-ui,sans-serif;padding:20px;background:#0f172a;color:#f8fafc"><h2>Phân tích dữ liệu: ${datasetName}</h2><p style="color:#94a3b8;font-size:13px">${parsedData.rowCount} dòng · ${parsedData.columns.length} cột · Chỉ số chính: ${parsedData.chartMetricName || 'N/A'}</p><div style="background:#1e293b;padding:16px;border-radius:12px;margin:16px 0">${barsHtml}</div><pre style="background:#1e293b;padding:12px;border-radius:10px;overflow:auto;font-size:12px">| Cột số | Min | Trung bình | Max | Tổng |\n|---|---:|---:|---:|---:|\n${summaryRows}</pre></body></html>`;

    const item: ArtifactItem = {
      id,
      sessionId: activeSessionId || 'super_mode_data',
      messageId: id,
      title: `Data Analysis · ${datasetName}`,
      kind: 'html',
      artifactCategory: 'dashboard',
      language: 'html',
      versions: [
        {
          version: 1,
          content: htmlDoc,
          createdAt: now,
          note: `Sinh xác định (Zero-AI) từ ${datasetName} (${parsedData.rowCount} dòng)`,
        },
      ],
      currentVersion: 1,
      verificationState: 'UNKNOWN',
      acceptedByHuman: false,
      authorityReceipt: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.artifacts.put(item);
    onNotify?.(`Đã lưu bảng & biểu đồ "${item.title}" vào Kho Artifact.`);
    onOpenArtifact?.(item.id);
  };

  return (
    <div data-testid="super-modes-bar" className="mx-auto mb-2.5 w-full max-w-3xl space-y-2">
      {/* Compact Mode Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div
          role="tablist"
          aria-label="Chế độ tác chiến Super Modes"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/85 p-1"
        >
          {[
            { id: 'standard' as const, label: 'Chat chuẩn', icon: <MessageSquare className="h-3.5 w-3.5" /> },
            { id: 'browser_use' as const, label: 'Browser Use', icon: <Globe className="h-3.5 w-3.5 text-sky-400" /> },
            { id: 'deep_research' as const, label: 'Deep Research', icon: <Search className="h-3.5 w-3.5 text-violet-400" /> },
            { id: 'data_analysis' as const, label: 'Data Analysis', icon: <BarChart3 className="h-3.5 w-3.5 text-emerald-400" /> },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              data-testid={`super-mode-${m.id}`}
              aria-selected={activeMode === m.id}
              onClick={() => onChangeMode(m.id)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                activeMode === m.id
                  ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="super-mode-live-voice-btn"
            onClick={onOpenLiveVoice}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <AudioLines className="h-3.5 w-3.5 text-pink-400" />
            <span>Live Voice &amp; Vision</span>
          </button>
          <FeatureExplainerButton featureId="super_modes" compact />
        </div>
      </div>

      {/* PANEL 1: BROWSER USE */}
      {activeMode === 'browser_use' && (
        <div
          data-testid="super-mode-panel-browser_use"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-sky-400" />
              <span className="font-semibold text-[var(--text-primary)]">Browser Use — Điều khiển Trình duyệt</span>
              <span className="font-mono text-[10px] text-amber-400">
                {bridgeConnected ? 'LIVE_BRIDGE' : 'BRIDGE_OFFLINE · SANDBOX_MOCK'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="browser-use-takeover-btn"
                onClick={() => setHumanTakeover((v) => !v)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium ${
                  humanTakeover
                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Hand className="h-3 w-3" />
                <span>{humanTakeover ? 'Đang tiếp quản tay' : 'Tiếp quản tay'}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('standard')}
                aria-label="Đóng Browser Use"
                className="rounded p-1 text-[var(--text-muted)] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <input
              type="url"
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 font-mono text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleRunBrowserStep(`Điều hướng tới ${browserUrl}`)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-[11.5px] font-medium text-[var(--btn-primary-fg)]"
            >
              <Play className="h-3 w-3" />
              <span>Chạy bước</span>
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[#0c0f15] p-3">
              <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                <span className="truncate font-mono">{browserUrl}</span>
                <span>{humanTakeover ? 'MANUAL' : 'AUTO'}</span>
              </div>
              <div className="my-3 rounded-lg border border-dashed border-white/10 bg-white/[0.02] p-3 text-center text-[11px] text-[var(--text-secondary)]">
                Khung Viewport Trình duyệt ({bridgeConnected ? 'Bridge Driver' : 'Sandbox Preview'})
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRunBrowserStep('Click nút Đăng nhập / Kiểm tra DOM')}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[10.5px] hover:bg-[var(--bg-hover)]"
                  >
                    + Click phần tử
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunBrowserStep('Chụp ảnh màn hình bước hiện tại')}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[10.5px] hover:bg-[var(--bg-hover)]"
                  >
                    + Chụp bước
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Lịch sử thao tác ({browserActions.length})</div>
              <div className="mt-1.5 max-h-28 space-y-1 overflow-y-auto font-mono text-[10.5px]">
                {browserActions.map((a) => (
                  <div key={a.step} className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                    <span className="truncate">#{a.step} {a.action}</span>
                    <span className="shrink-0 text-[var(--text-muted)]">{a.ts}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 2: DEEP RESEARCH */}
      {activeMode === 'deep_research' && (
        <form
          data-testid="super-mode-panel-deep_research"
          onSubmit={handleLaunchDeepResearch}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 p-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-400" />
              <span className="font-semibold text-[var(--text-primary)]">Deep Research — Nghiên cứu Đa luồng</span>
            </div>
            <button
              type="button"
              onClick={() => onChangeMode('standard')}
              aria-label="Đóng Deep Research"
              className="rounded p-1 text-[var(--text-muted)] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              data-testid="deep-research-topic-input"
              value={researchTopic}
              onChange={(e) => setResearchTopic(e.target.value)}
              placeholder="Nhập chủ đề nghiên cứu sâu (tự tách 3 câu hỏi con + trích dẫn [1][2])…"
              className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!researchTopic.trim()}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-3 text-[11.5px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-45"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Chạy nghiên cứu</span>
            </button>
          </div>
          {subQuestions.length > 0 && (
            <div className="mt-2 space-y-1 rounded-lg bg-[var(--bg-canvas)] p-2">
              {subQuestions.map((sq) => (
                <div key={sq.q} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-[var(--text-secondary)]">{sq.q}</span>
                  <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                    {sq.status === 'done' ? 'SẴN SÀNG' : 'ĐANG TỔNG HỢP'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* PANEL 3: DATA ANALYSIS (ZERO-AI DETERMINISTIC PARSER + INTERACTIVE CHART + ARTIFACT SAVE) */}
      {activeMode === 'data_analysis' && (
        <div
          data-testid="super-mode-panel-data_analysis"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              <span className="font-semibold text-[var(--text-primary)]">Data Analysis (CSV / JSON · Zero-AI)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.json,.txt"
                className="hidden"
                onChange={(e) => void handleUploadDataFile(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Upload className="h-3 w-3" />
                <span>Nạp tệp CSV/JSON</span>
              </button>
              <button
                type="button"
                data-testid="data-analysis-load-sample-btn"
                onClick={() => {
                  setDatasetName('bao_cao_kpi_mau_sandbox.csv');
                  setDatasetText(SAMPLE_CSV);
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-medium text-amber-300 hover:bg-[var(--bg-hover)]"
              >
                <span>Dữ liệu mẫu [SANDBOX]</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('standard')}
                aria-label="Đóng Data Analysis"
                className="rounded p-1 text-[var(--text-muted)] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!parsedData ? (
            <textarea
              rows={3}
              value={datasetText}
              onChange={(e) => setDatasetText(e.target.value)}
              placeholder="Dán dữ liệu CSV/JSON vào đây hoặc bấm “Nạp tệp CSV/JSON” để dựng bảng & biểu đồ tức thì…"
              className="mt-2 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          ) : parsedData.error ? (
            <div className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300">
              {parsedData.error}
            </div>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                <span>
                  {datasetName} · <strong className="tabular-nums">{parsedData.rowCount}</strong> dòng ·{' '}
                  <strong className="tabular-nums">{parsedData.columns.length}</strong> cột
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDatasetText('')}
                    className="rounded px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-white"
                  >
                    Đổi dữ liệu
                  </button>
                  <button
                    type="button"
                    data-testid="data-analysis-save-artifact-btn"
                    onClick={() => void handleSaveDataArtifact()}
                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--btn-primary-bg)] px-2.5 text-[11px] font-medium text-[var(--btn-primary-fg)]"
                  >
                    <Save className="h-3 w-3" />
                    <span>Lưu Artifact Canvas</span>
                  </button>
                </div>
              </div>

              {parsedData.chartSeries.length > 0 && (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                    Biểu đồ nhanh · {parsedData.chartMetricName}
                  </div>
                  <div className="space-y-1.5">
                    {parsedData.chartSeries.slice(0, 6).map((pt) => {
                      const maxV = Math.max(1, ...parsedData.chartSeries.map((s) => Math.abs(s.value)));
                      const wPct = Math.max(5, Math.round((Math.abs(pt.value) / maxV) * 100));
                      return (
                        <div key={pt.label} className="flex items-center gap-2 text-[11px]">
                          <span className="w-20 truncate text-[var(--text-secondary)]">{pt.label}</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${wPct}%` }} />
                          </div>
                          <span className="w-12 text-right font-mono tabular-nums text-[var(--text-primary)]">
                            {pt.value}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
