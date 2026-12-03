import React, { useEffect, useState } from 'react';
import {
  Camera,
  Eye,
  Mic,
  MicOff,
  Power,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Video,
} from 'lucide-react';
import {
  AMBIENT_CONFIG_STORAGE_KEY,
  createDefaultSensoryHubState,
  evaluateSensoryAudioFrame,
  getDefaultAmbientMemoryConfig,
  searchLocalAmbientIndex,
  shouldTriggerAmbientExtraction,
  upsertBoundedAmbientEntry,
  type AmbientMemoryConfig,
  type LocalAmbientFtsEntry,
  type SensoryHubState,
  type VisualChannelMode,
} from '../../core/v5ConvergenceRuntime';
import { logAudit } from '../../core/db';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';

const LOCAL_FTS_STORAGE_KEY = 'ronsho_ambient_fts_index_v1';

interface SensoryHubPanelProps {
  onNotify?: (msg: string) => void;
}

export const SensoryHubPanel: React.FC<SensoryHubPanelProps> = ({ onNotify }) => {
  const [hub, setHub] = useState<SensoryHubState>(() => createDefaultSensoryHubState());
  const [ambient, setAmbient] = useState<AmbientMemoryConfig>(() => {
    try {
      const raw = localStorage.getItem(AMBIENT_CONFIG_STORAGE_KEY);
      if (raw) return { ...getDefaultAmbientMemoryConfig(), ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return getDefaultAmbientMemoryConfig();
  });
  const [sampleDb, setSampleDb] = useState(-24);
  const [ftsEntries, setFtsEntries] = useState<LocalAmbientFtsEntry[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_FTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalAmbientFtsEntry[];
        if (Array.isArray(parsed)) return parsed.filter((e) => e.expiresAt > Date.now());
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [ftsQuery, setFtsQuery] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(AMBIENT_CONFIG_STORAGE_KEY, JSON.stringify(ambient));
    } catch {
      // ignore
    }
  }, [ambient]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_FTS_STORAGE_KEY, JSON.stringify(ftsEntries.slice(0, 200)));
    } catch {
      // ignore
    }
  }, [ftsEntries]);

  useEffect(() => {
    fetch('/api/v2/sensory/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && data.state) {
          setHub((prev) => ({ ...prev, ...data.state }));
        }
      })
      .catch(() => {
        // local/static fallback
      });
  }, []);

  const handleToggleKillSwitch = async () => {
    const nextKilled = !hub.killSwitchActive;
    setHub((prev) => ({
      ...prev,
      killSwitchActive: nextKilled,
      audioVadEnabled: nextKilled ? false : prev.audioVadEnabled,
      visualChannelMode: nextKilled ? 'off' : prev.visualChannelMode,
    }));
    if (nextKilled) {
      setAmbient((prev) => ({ ...prev, enabled: false }));
    }
    try {
      await fetch('/api/v2/sensory/kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: nextKilled }),
      });
    } catch {
      // offline mode ok
    }
    await logAudit({
      action: 'sensory_kill_switch',
      target: 'Sensor Hub 24/7',
      decision: nextKilled ? 'denied' : 'approved',
      detail: nextKilled ? 'Bật Kill Switch ngắt toàn bộ Tai & Mắt & Ambient' : 'Mở lại quyền Sensor Hub',
    });
    onNotify?.(
      nextKilled
        ? 'KILL SWITCH ĐÃ KÍCH HOẠT — Ngắt tức thì toàn bộ âm thanh, hình ảnh và Ambient Capture.'
        : 'Đã tắt Kill Switch. Bạn có thể bật lại từng kênh giác quan theo nhu cầu.',
    );
  };

  const handleTestVadFrame = async () => {
    const verdict = evaluateSensoryAudioFrame({
      rmsDb: sampleDb,
      vadThresholdDb: hub.vadThresholdDb,
      killSwitchActive: hub.killSwitchActive,
    });
    const ev = {
      id: `sev_${Date.now().toString(36)}`,
      channel: 'audio_vad' as const,
      summary: `Kiểm thử khung âm thanh ${sampleDb} dB`,
      accepted: verdict.accepted,
      reason: verdict.reason,
      createdAt: Date.now(),
    };
    setHub((prev) => ({ ...prev, events: [ev, ...prev.events].slice(0, 12) }));
    try {
      await fetch('/api/v2/sensory/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rmsDb: sampleDb, transcriptHint: 'Kiểm thử VAD' }),
      });
    } catch {
      // ignore offline
    }
    onNotify?.(verdict.reason);
  };

  const handleTestVisualIngest = async (mode: VisualChannelMode) => {
    if (mode === 'off') {
      setHub((prev) => ({
        ...prev,
        visualChannelMode: 'off',
        events: [
          {
            id: `vis_off_${Date.now().toString(36)}`,
            channel: 'visual_stream' as const,
            summary: 'Đã tắt kênh Visual Stream',
            accepted: false,
            reason: 'Kênh hình ảnh đã ngắt chủ động — không trích xuất OCR hay tăng FTS.',
            createdAt: Date.now(),
          },
          ...prev.events,
        ].slice(0, 12),
      }));
      onNotify?.('Đã tắt kênh Visual Stream.');
      return;
    }
    if (hub.killSwitchActive) {
      onNotify?.('Kill Switch đang bật — không thể nhận khung hình.');
      return;
    }
    const prevHash = ftsEntries[0]?.phashHex ?? null;
    const nextHash = ((Date.now() >>> 0).toString(16).padStart(8, '0')).slice(0, 8);
    const diff = shouldTriggerAmbientExtraction(prevHash, nextHash, ambient.phashThresholdPct);
    const now = Date.now();
    const ev = {
      id: `vis_${now.toString(36)}`,
      channel: 'visual_stream' as const,
      summary: `[SANDBOX_MOCK] Kênh ${mode} · pHash diff ${diff.diffPct}%`,
      accepted: diff.trigger,
      reason: diff.trigger
        ? `SANDBOX_MOCK: Vượt ngưỡng >${ambient.phashThresholdPct}% — đã ghi chỉ mục FTS cục bộ (ring cap 200 · TTL ${ambient.rawImageTtlMinutes} phút).`
        : 'Màn hình ít thay đổi — bỏ qua OCR.',
      createdAt: now,
    };
    setHub((prev) => ({ ...prev, visualChannelMode: mode, events: [ev, ...prev.events].slice(0, 12) }));
    if (diff.trigger) {
      const nextFts = upsertBoundedAmbientEntry(
        ftsEntries,
        {
          id: ev.id,
          channel: mode,
          phashHex: nextHash,
          diffPct: diff.diffPct,
          text: `Khung hình kiểm thử ${mode} (pHash ${nextHash}, diff ${diff.diffPct}%)`,
          origin: 'SANDBOX_MOCK',
          createdAt: now,
          expiresAt: now + Math.max(1, ambient.rawImageTtlMinutes) * 60_000,
        },
        { maxEntries: 200, now },
      );
      setFtsEntries(nextFts);
      setAmbient((prev) => ({
        ...prev,
        fts5EntriesCount: nextFts.length,
        lastScanAt: now,
      }));
    }
    onNotify?.(ev.reason);
  };

  const filteredFts = searchLocalAmbientIndex(ftsEntries, ftsQuery);

  return (
    <div data-testid="sensory-hub-panel" className="space-y-6">
      {/* Privacy Kill Switch Banner */}
      <div
        className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center ${
          hub.killSwitchActive
            ? 'border-red-500/50 bg-red-500/12'
            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            {hub.killSwitchActive ? (
              <ShieldAlert className="h-4.5 w-4.5 text-red-400" />
            ) : (
              <ShieldCheck className="h-4.5 w-4.5 text-emerald-400" />
            )}
            <span>
              Sensor Hub 24/7 (Tai · Mắt · Ký ức Toàn tri) —{' '}
              {hub.killSwitchActive ? 'ĐANG NGẮT QUYỀN RIÊNG TƯ' : 'Sẵn sàng phần cứng'}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Chuẩn API thống nhất cho Audio VAD, Mobile WebRTC, Smart Glasses RTSP và Ambient pHash (&gt;15% diff · TTL ảnh thô).
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <FeatureExplainerButton featureId="sensory_hub" compact />
          <button
            type="button"
            data-testid="sensory-kill-switch-btn"
            onClick={() => void handleToggleKillSwitch()}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              hub.killSwitchActive
                ? 'bg-emerald-600 text-white hover:opacity-95'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>{hub.killSwitchActive ? 'Mở lại Sensor Hub' : 'KILL SWITCH · Ngắt tức thì'}</span>
          </button>
        </div>
      </div>

      {/* 3 Hardware-Ready Channels */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Audio 24/7 (VAD) */}
        <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              {hub.audioVadEnabled && !hub.killSwitchActive ? (
                <Mic className="h-4 w-4 text-emerald-400" />
              ) : (
                <MicOff className="h-4 w-4 text-[var(--text-muted)]" />
              )}
              <span>Tai · Audio 24/7 (VAD)</span>
            </span>
            <button
              type="button"
              disabled={hub.killSwitchActive}
              onClick={() =>
                setHub((prev) => ({ ...prev, audioVadEnabled: !prev.audioVadEnabled }))
              }
              className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] font-medium disabled:opacity-40"
            >
              {hub.audioVadEnabled ? 'Đang bật' : 'Đang tắt'}
            </button>
          </div>
          <p className="text-[11.5px] text-[var(--text-secondary)]">
            Lọc tiếng người VAD: chỉ ghi nhận &amp; bóc băng khi vượt ngưỡng {hub.vadThresholdDb} dB.
          </p>
          <div className="space-y-1.5">
            <label className="flex justify-between font-mono text-[10.5px] text-[var(--text-muted)]">
              <span>Thử mức âm lượng:</span>
              <span>{sampleDb} dB</span>
            </label>
            <input
              type="range"
              min={-65}
              max={-5}
              value={sampleDb}
              onChange={(e) => setSampleDb(Number(e.target.value))}
              className="w-full"
            />
            <button
              type="button"
              data-testid="sensory-test-vad-btn"
              onClick={() => void handleTestVadFrame()}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)]"
            >
              Kiểm thử cổng lọc VAD
            </button>
          </div>
        </div>

        {/* Visual Stream (Mobile / Smart Glasses) */}
        <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Eye className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>Mắt · Visual Stream</span>
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              {hub.visualChannelMode}
            </span>
          </div>
          <p className="text-[11.5px] text-[var(--text-secondary)]">
            Endpoint chuẩn <code className="font-mono">{hub.visualWebhookEndpoint}</code> sẵn sàng cho Điện thoại &amp; Kính thông minh.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'webcam', label: 'Webcam PC', icon: Camera },
                { id: 'mobile_webrtc', label: 'Mobile WebRTC', icon: Smartphone },
                { id: 'smart_glasses_rtsp', label: 'Smart Glasses', icon: Video },
                { id: 'off', label: 'Tắt kênh', icon: Radio },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = hub.visualChannelMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={hub.killSwitchActive && opt.id !== 'off'}
                  onClick={() => void handleTestVisualIngest(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition disabled:opacity-40 ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ambient Memory Daemon (Humantiny pHash > 15% + FTS5 + TTL) */}
        <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Ambient Memory (Humantiny)
            </span>
            <button
              type="button"
              data-testid="ambient-capture-toggle-btn"
              disabled={hub.killSwitchActive}
              onClick={() => setAmbient((prev) => ({ ...prev, enabled: !prev.enabled }))}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium disabled:opacity-40 ${
                ambient.enabled
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'border border-[var(--border-hairline)] text-[var(--text-muted)]'
              }`}
            >
              {ambient.enabled ? 'Đang chạy (20s)' : 'Đang tắt'}
            </button>
          </div>
          <ul className="space-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
            <li>• Chu kỳ quét: mỗi {ambient.intervalSec} giây</li>
            <li>• Cổng pHash Diff: &gt;{ambient.phashThresholdPct}% mới chạy OCR</li>
            <li>• TTL dọn ảnh thô: {ambient.rawImageTtlMinutes} phút (giới hạn 200 mục)</li>
            <li>• Chỉ mục FTS cục bộ (Zero-AI): {ftsEntries.length} đoạn ngữ cảnh</li>
          </ul>
          <input
            type="text"
            data-testid="sensory-fts-search-input"
            value={ftsQuery}
            onChange={(e) => setFtsQuery(e.target.value)}
            placeholder="Tra cứu FTS cục bộ không cần AI…"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          {ftsQuery.trim() && (
            <div className="max-h-24 space-y-1 overflow-y-auto text-[10.5px] text-[var(--text-secondary)]">
              {filteredFts.length === 0 ? (
                <div className="text-[var(--text-muted)]">Không khớp mục FTS cục bộ nào.</div>
              ) : (
                filteredFts.slice(0, 5).map((item) => (
                  <div key={item.id} className="truncate rounded bg-[var(--bg-canvas)] px-2 py-1 font-mono">
                    [{item.origin}] {item.text}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sensory Event Log */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Nhật ký phiên nghe / nhìn gần đây
        </div>
        <div className="space-y-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 p-3">
          {hub.events.length === 0 ? (
            <p className="py-3 text-center text-xs text-[var(--text-muted)]">
              Chưa có sự kiện giác quan nào. Bấm kiểm thử VAD hoặc chọn kênh Visual để xác minh cổng lọc.
            </p>
          ) : (
            hub.events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--text-primary)]">{ev.summary}</span>
                  <p className="text-[11px] text-[var(--text-secondary)]">{ev.reason}</p>
                </div>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    ev.accepted
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {ev.accepted ? 'ACCEPTED' : 'FILTERED'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
