import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  RefreshCw,
  Send,
  Volume2,
} from 'lucide-react';
import { db } from '../../core/db';
import type { AppSettings } from '../../core/types';

interface TranscriptTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface LiveVoiceOverlayProps {
  open: boolean;
  settings: AppSettings;
  systemInstruction: string;
  onCloseAndSave: (turns: TranscriptTurn[]) => void;
}

const LIVE_VOICES = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const;

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer((bytes.byteLength / 2) * 4));
  for (let i = 0; i < float32.length; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export const LiveVoiceOverlay: React.FC<LiveVoiceOverlayProps> = ({
  open,
  settings,
  systemInstruction,
  onCloseAndSave,
}) => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [statusText, setStatusText] = useState('Đang kết nối Gemini Live…');
  const [selectedVoice, setSelectedVoice] = useState<string>(settings.liveVoiceName || 'Zephyr');
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [muted, setMuted] = useState(false);
  const [videoMode, setVideoMode] = useState<'off' | 'camera' | 'screen'>('off');
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [liveUserCaption, setLiveUserCaption] = useState('');
  const [liveAiCaption, setLiveAiCaption] = useState('');
  const [textTurnInput, setTextTurnInput] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef(false);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const userBufRef = useRef('');
  const aiBufRef = useRef('');

  useEffect(() => {
    setSelectedVoice(settings.liveVoiceName || 'Zephyr');
  }, [settings.liveVoiceName]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setStatus('connecting');
    setStatusText(`Đang kết nối Gemini Live (${selectedVoice})…`);
    if (reconnectNonce === 0) {
      setTurns([]);
      turnsRef.current = [];
    }
    userBufRef.current = '';
    aiBufRef.current = '';
    setLiveUserCaption('');
    setLiveAiCaption('');
    setMuted(false);
    setVideoMode('off');

    const stopPlaybackQueue = () => {
      for (const src of activeSourcesRef.current) {
        try {
          src.stop();
        } catch {
          // already stopped
        }
      }
      activeSourcesRef.current = [];
      if (outputCtxRef.current) {
        nextStartTimeRef.current = outputCtxRef.current.currentTime;
      }
    };

    const scheduleAudioChunk = (base64Pcm: string) => {
      const ctx = outputCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const samples = base64Pcm16ToFloat32(base64Pcm);
      const buffer = ctx.createBuffer(1, samples.length, 24000);
      buffer.copyToChannel(samples, 0);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now, nextStartTimeRef.current);
      source.start(startAt);
      nextStartTimeRef.current = startAt + buffer.duration;
      activeSourcesRef.current.push(source);
      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      };
    };

    const startLive = async () => {
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'init',
              voiceName: selectedVoice || 'Zephyr',
              systemInstruction,
            }),
          );
        };

        ws.onmessage = async (event) => {
          if (cancelled) return;
          let msg: {
            type: string;
            data?: string;
            text?: string;
            message?: string;
          };
          try {
            msg = JSON.parse(event.data);
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            setStatus('connected');
            setStatusText('Đang nghe — nói tự nhiên hoặc gõ câu hỏi bên dưới');

            outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
            if (outputCtxRef.current.state === 'suspended') {
              void outputCtxRef.current.resume().catch(() => {});
            }
            nextStartTimeRef.current = outputCtxRef.current.currentTime;

            try {
              const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                  channelCount: 1,
                  echoCancellation: true,
                  noiseSuppression: true,
                },
              });
              if (cancelled) {
                stream.getTracks().forEach((t) => t.stop());
                return;
              }
              micStreamRef.current = stream;
              const inputCtx = new AudioContext({ sampleRate: 16000 });
              inputCtxRef.current = inputCtx;
              const source = inputCtx.createMediaStreamSource(stream);
              const processor = inputCtx.createScriptProcessor(4096, 1, 1);

              processor.onaudioprocess = (ev) => {
                if (mutedRef.current || ws.readyState !== WebSocket.OPEN) {
                  setAudioLevel(0);
                  return;
                }
                const ch = ev.inputBuffer.getChannelData(0);
                let sum = 0;
                for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
                const rms = Math.sqrt(sum / ch.length);
                setAudioLevel(Math.min(1, rms * 6));

                const base64 = float32ToBase64Pcm16(ch);
                ws.send(JSON.stringify({ type: 'audio', data: base64 }));
              };

              source.connect(processor);
              processor.connect(inputCtx.destination);
            } catch (micErr: unknown) {
              setStatusText(
                micErr instanceof Error
                  ? `Không thể truy cập micro (${micErr.message}) — vẫn có thể gửi văn bản để nghe AI trả lời.`
                  : 'Không có quyền micro — bạn vẫn có thể nhập câu hỏi để nghe AI trả lời bằng giọng nói.',
              );
            }
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopPlaybackQueue();
          } else if (msg.type === 'inputTranscript' && msg.text) {
            userBufRef.current += msg.text;
            setLiveUserCaption(userBufRef.current);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            aiBufRef.current += msg.text;
            setLiveAiCaption(aiBufRef.current);
          } else if (msg.type === 'turnComplete') {
            const appended: TranscriptTurn[] = [];
            if (userBufRef.current.trim()) {
              appended.push({ role: 'user', text: userBufRef.current.trim() });
              userBufRef.current = '';
              setLiveUserCaption('');
            }
            if (aiBufRef.current.trim()) {
              appended.push({ role: 'assistant', text: aiBufRef.current.trim() });
              aiBufRef.current = '';
              setLiveAiCaption('');
            }
            if (appended.length > 0) {
              turnsRef.current = [...turnsRef.current, ...appended];
              setTurns([...turnsRef.current]);
            }
          } else if (msg.type === 'error') {
            setStatus('error');
            setStatusText(msg.message || 'Không thể kết nối Gemini Live API.');
          } else if (msg.type === 'closed') {
            setStatus('error');
            setStatusText('Phiên Live đã ngắt kết nối.');
          }
        };

        ws.onerror = () => {
          if (!cancelled) {
            setStatus('error');
            setStatusText('Không thể thiết lập WebSocket tới Gemini Live API.');
          }
        };
      } catch (err: unknown) {
        if (!cancelled) {
          setStatus('error');
          setStatusText(
            err instanceof Error ? err.message : 'Lỗi khởi tạo Gemini Live API.',
          );
        }
      }
    };

    void startLive();

    return () => {
      cancelled = true;
      cleanupMediaAndSocket();
    };
  }, [open, selectedVoice, reconnectNonce]);

  const stopVideoStream = () => {
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((t) => t.stop());
      videoStreamRef.current = null;
    }
    setVideoMode('off');
  };

  const cleanupMediaAndSocket = () => {
    stopVideoStream();
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  };

  const startVideoCapture = async (mode: 'camera' | 'screen') => {
    if (videoMode === mode) {
      stopVideoStream();
      return;
    }
    stopVideoStream();
    try {
      const stream =
        mode === 'camera'
          ? await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } })
          : await navigator.mediaDevices.getDisplayMedia({ video: true });
      videoStreamRef.current = stream;
      setVideoMode(mode);

      requestAnimationFrame(() => {
        if (videoElRef.current) {
          videoElRef.current.srcObject = stream;
          videoElRef.current.play().catch(() => {});
        }
      });

      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');

      // 1 FPS video frame transmission per Gemini Live API guidelines
      frameIntervalRef.current = window.setInterval(() => {
        const video = videoElRef.current;
        const ws = wsRef.current;
        if (!video || !ctx || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (video.readyState < 2) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          ws.send(JSON.stringify({ type: 'video', data: base64 }));
        }
      }, 1000);

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopVideoStream();
      });
    } catch (err: unknown) {
      setStatusText(
        err instanceof Error
          ? `Không thể bật hình ảnh: ${err.message}`
          : 'Không thể bật camera hoặc chia sẻ màn hình.',
      );
    }
  };

  const handleVoiceChange = (nextVoice: string) => {
    setSelectedVoice(nextVoice);
    void db.settings.update('primary', { liveVoiceName: nextVoice });
    setReconnectNonce((n) => n + 1);
  };

  const handleSendTextTurn = (e: React.FormEvent) => {
    e.preventDefault();
    const text = textTurnInput.trim();
    const ws = wsRef.current;
    if (!text || !ws || ws.readyState !== WebSocket.OPEN) return;

    if (outputCtxRef.current?.state === 'suspended') {
      void outputCtxRef.current.resume().catch(() => {});
    }
    ws.send(JSON.stringify({ type: 'text', text }));
    turnsRef.current = [...turnsRef.current, { role: 'user', text }];
    setTurns([...turnsRef.current]);
    setTextTurnInput('');
  };

  const handleHangup = () => {
    const finalTurns = [...turnsRef.current];
    if (userBufRef.current.trim()) {
      finalTurns.push({ role: 'user', text: userBufRef.current.trim() });
    }
    if (aiBufRef.current.trim()) {
      finalTurns.push({ role: 'assistant', text: aiBufRef.current.trim() });
    }
    cleanupMediaAndSocket();
    onCloseAndSave(finalTurns);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleHangup();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div
      data-testid="live-voice-overlay"
      className="fixed inset-0 z-50 flex flex-col bg-[#111111] text-[#f4f4f4]"
      role="dialog"
      aria-modal="true"
      aria-label="Phiên thoại trực tiếp Gemini Live"
    >
      {/* Top minimal bar with Voice Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs font-semibold tracking-tight text-white">RS</span>
          <span className="text-xs text-neutral-400">Live Voice & Vision · Gemini 3.8 Live</span>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-neutral-400">
            <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="sr-only">Chọn giọng nói Gemini Live</span>
            <select
              aria-label="Chọn giọng nói Gemini Live"
              value={selectedVoice}
              onChange={(e) => handleVoiceChange(e.target.value)}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-white focus:outline-none"
            >
              {LIVE_VOICES.map((voice) => (
                <option key={voice} value={voice} className="bg-[#181818] text-white">
                  {voice}
                </option>
              ))}
            </select>
          </label>

          <span className="text-xs text-neutral-400">
            {status === 'connected'
              ? 'Đã kết nối'
              : status === 'connecting'
                ? 'Đang kết nối…'
                : 'Chưa kết nối'}
          </span>
        </div>
      </div>

      {/* Center visualizer + optional video preview + live Vietnamese captions */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6">
        {videoMode !== 'off' ? (
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-black">
            <video
              ref={videoElRef}
              muted
              playsInline
              className="aspect-video w-full object-cover"
            />
          </div>
        ) : (
          <div className="relative flex h-36 w-36 items-center justify-center">
            <div
              className="absolute inset-0 rounded-full border border-white/15 transition-transform duration-150"
              style={{ transform: `scale(${1 + audioLevel * 0.35})` }}
            />
            <div
              className="flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-white/5 transition-transform duration-150"
              style={{ transform: `scale(${1 + audioLevel * 0.15})` }}
            >
              <span className="text-xl font-semibold tracking-tight text-white">RS</span>
            </div>
          </div>
        )}

        <div className="w-full max-w-xl text-center">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <p
              className={`text-sm ${
                status === 'error' ? 'text-amber-400' : 'text-neutral-300'
              }`}
            >
              {statusText}
            </p>
            {status === 'error' && (
              <button
                type="button"
                onClick={() => setReconnectNonce((n) => n + 1)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Thử lại</span>
              </button>
            )}
          </div>

          {(liveUserCaption || liveAiCaption || turns.length > 0) && (
            <div className="mt-5 max-h-44 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left text-xs">
              {turns.slice(-6).map((t, i) => (
                <div key={i} className="leading-relaxed">
                  <span className="mr-2 font-medium text-neutral-400">
                    {t.role === 'user' ? 'Bạn:' : 'AI:'}
                  </span>
                  <span className="text-neutral-200">{t.text}</span>
                </div>
              ))}
              {liveUserCaption && (
                <div className="leading-relaxed text-neutral-300">
                  <span className="mr-2 font-medium text-neutral-400">Bạn:</span>
                  {liveUserCaption}
                </div>
              )}
              {liveAiCaption && (
                <div className="leading-relaxed text-white">
                  <span className="mr-2 font-medium text-neutral-400">AI:</span>
                  {liveAiCaption}
                </div>
              )}
            </div>
          )}

          {/* Optional live text input so users without mic can still converse in voice */}
          {status === 'connected' && (
            <form onSubmit={handleSendTextTurn} className="mx-auto mt-4 flex max-w-md items-center gap-2">
              <input
                type="text"
                value={textTurnInput}
                onChange={(e) => setTextTurnInput(e.target.value)}
                placeholder="Hoặc gõ câu hỏi để AI trả lời bằng giọng nói…"
                className="h-10 flex-1 rounded-full border border-white/15 bg-white/5 px-4 text-xs text-white placeholder:text-neutral-500 focus:border-white/30 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!textTurnInput.trim()}
                aria-label="Gửi tin nhắn vào phiên Live"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Bottom controls */}
      <div className="safe-pb flex items-center justify-center gap-3 px-6 py-6">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Bật micro' : 'Tắt tiếng micro'}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
            muted
              ? 'border-white/25 bg-white text-black'
              : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
          }`}
        >
          {muted ? (
            <MicOff className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Mic className="h-5 w-5" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={() => startVideoCapture('camera')}
          aria-label={videoMode === 'camera' ? 'Tắt camera' : 'Bật camera'}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
            videoMode === 'camera'
              ? 'border-white/25 bg-white text-black'
              : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
          }`}
        >
          {videoMode === 'camera' ? (
            <CameraOff className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Camera className="h-5 w-5" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={() => startVideoCapture('screen')}
          aria-label={videoMode === 'screen' ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}
          className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
            videoMode === 'screen'
              ? 'border-white/25 bg-white text-black'
              : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
          }`}
        >
          {videoMode === 'screen' ? (
            <MonitorOff className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Monitor className="h-5 w-5" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={handleHangup}
          aria-label="Kết thúc phiên Live"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-red-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-red-500 whitespace-nowrap"
        >
          <PhoneOff className="h-4 w-4" strokeWidth={1.75} />
          <span>Kết thúc</span>
        </button>
      </div>
    </div>
  );
};
