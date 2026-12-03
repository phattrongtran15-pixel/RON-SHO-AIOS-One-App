import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, Mic, MicOff, PhoneOff } from 'lucide-react';
import { formatCallDuration } from '../core/dotOperations';
import { repairVoiceTranscriptWithMemory } from '../core/smartOperations';

interface DotFloatingVoiceCallPillProps {
  active: boolean;
  assistantName: string;
  onHangup: () => void;
  onSendVoiceTranscript: (repairedText: string) => void;
  onNotify: (msg: string) => void;
}

export const DotFloatingVoiceCallPill: React.FC<DotFloatingVoiceCallPillProps> = ({
  active,
  assistantName,
  onHangup,
  onSendVoiceTranscript,
  onNotify,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [anchorPos, setAnchorPos] = useState<'top' | 'bottom'>('top');
  const [liveSpokenText, setLiveSpokenText] = useState('');
  const [repairedNote, setRepairedNote] = useState<string | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!active) {
      setElapsedSec(0);
      setMuted(false);
      setLiveSpokenText('');
      setRepairedNote(null);
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        recRef.current = null;
      }
      return;
    }

    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => window.clearInterval(interval);
  }, [active]);

  // Tier 1 Streaming STT + Tier 2 RON-SHO Context Repair during active unmuted call
  useEffect(() => {
    if (!active || muted) {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        recRef.current = null;
      }
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: {
          results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
        }) => void) | null;
        onerror: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    try {
      const rec = new SpeechCtor();
      rec.lang = 'vi-VN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        let combined = '';
        let finalized = false;
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0].transcript;
          if (event.results[i].isFinal) finalized = true;
        }
        setLiveSpokenText(combined.trim());
        if (finalized && combined.trim()) {
          const repaired = repairVoiceTranscriptWithMemory(combined.trim());
          setLiveSpokenText(repaired.repairedText);
          setRepairedNote(
            repaired.changed ? 'Đã hiệu đính thuật ngữ RON-SHO' : 'Đã nhận diện giọng nói',
          );
        }
      };
      rec.onerror = () => {
        // Silent fallback in headless / permission-denied environments
      };
      recRef.current = rec;
      rec.start();
    } catch {
      recRef.current = null;
    }

    return () => {
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        recRef.current = null;
      }
    };
  }, [active, muted]);

  if (!active) return null;

  const positionClass = anchorPos === 'top' ? 'top-3 right-3' : 'bottom-24 right-3';

  return (
    <div
      data-testid="dot-floating-call-pill"
      role="region"
      aria-label={`Cuộc gọi thoại song song với ${assistantName}`}
      className={`absolute ${positionClass} z-[60] w-[264px] rounded-2xl border border-white/15 bg-[#171920] p-3 text-white shadow-2xl`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${muted ? 'bg-neutral-500' : 'bg-emerald-400'}`}
            />
            <span className="truncate text-xs font-semibold text-white">{assistantName}</span>
          </div>
          <div
            data-testid="dot-call-timer"
            className="mt-0.5 font-mono text-[11px] text-neutral-400 tabular-nums"
          >
            {formatCallDuration(elapsedSec)} · {muted ? 'Mic đang tắt' : 'Đang nghe song song'}
          </div>
        </div>

        {/* Compact Audio Bars + Anchor Position Switch */}
        <div className="flex items-center gap-2">
          <div className="flex h-4 items-end gap-0.5" aria-hidden="true">
            <span className={`w-0.5 rounded-full ${muted ? 'h-1 bg-neutral-600' : 'h-2.5 bg-emerald-400'}`} />
            <span className={`w-0.5 rounded-full ${muted ? 'h-1 bg-neutral-600' : 'h-4 bg-emerald-300'}`} />
            <span className={`w-0.5 rounded-full ${muted ? 'h-1 bg-neutral-600' : 'h-2 bg-emerald-400'}`} />
          </div>
          <button
            type="button"
            data-testid="dot-call-anchor-btn"
            onClick={() => setAnchorPos((p) => (p === 'top' ? 'bottom' : 'top'))}
            title="Đổi vị trí thanh gọi nổi (trên phải / dưới phải)"
            aria-label="Đổi vị trí thanh gọi nổi"
            className="flex h-6 w-6 items-center justify-center rounded-md text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <ArrowDownUp className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Live 2-Tier Transcript Preview */}
      {liveSpokenText && (
        <div className="mt-2 rounded-lg border border-white/10 bg-[#0f1117] px-2.5 py-1.5 text-[11px]">
          <div className="line-clamp-2 text-neutral-200">{liveSpokenText}</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[10px] text-emerald-400">{repairedNote || 'Tầng 1 STT live'}</span>
            <button
              type="button"
              onClick={() => {
                onSendVoiceTranscript(liveSpokenText);
                setLiveSpokenText('');
                setRepairedNote(null);
              }}
              className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-white/25"
            >
              Gửi vào chat
            </button>
          </div>
        </div>
      )}

      {/* Mute & Hangup Controls */}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="dot-call-mute-btn"
          aria-pressed={muted}
          onClick={() => {
            setMuted((m) => !m);
            onNotify(muted ? 'Đã bật lại micro cuộc gọi thoại.' : 'Đã tắt micro cuộc gọi thoại.');
          }}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-full border text-xs font-medium transition-colors ${
            muted
              ? 'border-amber-500/45 bg-amber-950/60 text-amber-200'
              : 'border-white/15 bg-[#2a2d37] text-white hover:bg-[#353946]'
          }`}
        >
          {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          <span>{muted ? 'Mở mic' : 'Tắt mic'}</span>
        </button>

        <button
          type="button"
          data-testid="dot-call-hangup-btn"
          onClick={onHangup}
          aria-label="Kết thúc cuộc gọi thoại"
          className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-red-600 text-xs font-semibold text-white transition-colors hover:bg-red-500"
        >
          <PhoneOff className="h-3.5 w-3.5" />
          <span>Kết thúc</span>
        </button>
      </div>
    </div>
  );
};
