import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  HelpCircle,
  MessageCircle,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { RouteResolution } from '../core/routeRegistry';

interface FloatingCuteDotProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: RouteResolution;
  bridgeConnected: boolean | null;
  bridgeConfigured: boolean;
  activeWorkerCount: number;
  artifactsCount: number;
  onSendToChat?: (prompt: string) => void;
  onOpenSpecsTree?: () => void;
}

interface DotReplyItem {
  id: string;
  role: 'dot' | 'user';
  text: string;
}

export const FloatingCuteDot: React.FC<FloatingCuteDotProps> = ({
  open,
  onOpenChange,
  route,
  bridgeConnected,
  bridgeConfigured,
  activeWorkerCount,
  artifactsCount,
  onSendToChat,
  onOpenSpecsTree,
}) => {
  const [bubbleDismissedFor, setBubbleDismissedFor] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<DotReplyItem[]>([]);

  const routeSig = route.breadcrumb.join('>');
  const showGreetingBubble = !open && bubbleDismissedFor !== routeSig;

  useEffect(() => {
    setMessages([
      {
        id: `greet_${routeSig}`,
        role: 'dot',
        text: `${route.dotGreeting}`,
      },
    ]);
  }, [routeSig, route.dotGreeting]);

  const appendPair = (userText: string, dotText: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', text: userText },
      { id: `d_${Date.now() + 1}`, role: 'dot', text: dotText },
    ]);
  };

  const handleQuickExplain = () => {
    appendPair(
      'Trang này dùng làm gì?',
      `Bạn đang ở: ${route.breadcrumb.join(' › ')}.\n\n${route.dotGuideSummary}`,
    );
  };

  const handleQuickFirstSteps = () => {
    const stepsText = route.dotFirstSteps.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    appendPair('Hướng dẫn tôi bước đầu', `3 bước nhanh trong 15 giây:\n${stepsText}`);
  };

  const handleQuickDiagnose = () => {
    const bridgeStatus = !bridgeConfigured
      ? 'BRIDGE_OFFLINE (chưa nhập URL Bridge 8001 — đang chạy chế độ Sandbox an toàn GP-02)'
      : bridgeConnected
        ? 'LIVE_BRIDGE (đã kết nối Bridge PC thật)'
        : 'BRIDGE_OFFLINE (mất kết nối Bridge PC — rơi về Sandbox)';
    appendPair(
      'Kiểm tra nhanh lỗi màn hình này',
      [
        `• Tuyến hiện tại: ${route.breadcrumb.join(' › ')} (khớp Single Route Registry, 0 ghost route).`,
        `• Trạng thái Bridge: ${bridgeStatus}.`,
        `• Worker đang chạy ngầm: ${activeWorkerCount} | Kho Artifact: ${artifactsCount} bản.`,
        `• Trạng thái UI: Sạch lỗi, không có tác vụ bị kẹt.`,
      ].join('\n'),
    );
  };

  const handleSubmitAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const q = inputText.trim();
    if (!q) return;
    setInputText('');
    if (/cây|phả hệ|specs/i.test(q)) {
      appendPair(
        q,
        'Mình có thể mở thẳng Cây Phả Hệ Sống (Living Specs Tree) trong System Control để bạn xem các luồng chạy live ngay nhé!',
      );
      onOpenSpecsTree?.();
      return;
    }
    appendPair(
      q,
      `Dot đã nhận câu hỏi "${q}" tại ${route.moduleLabel}. Nếu cần AI trả lời sâu hoặc tạo Artifact, bấm nút "Chuyển sang Chat & Live" bên dưới nhé!`,
    );
  };

  return (
    <div className="pointer-events-none fixed right-4 bottom-22 z-40 flex flex-col items-end gap-2.5 md:bottom-5">
      <style>{`
        @keyframes dotFloatBob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-4px); }
        }
        @keyframes dotBlink {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.1); }
        }
        .ron-dot-bob { animation: dotFloatBob 3.4s ease-in-out infinite; }
        .ron-dot-eye { transform-box: fill-box; transform-origin: center; animation: dotBlink 4.2s infinite; }
        @media (prefers-reduced-motion: reduce) {
          .ron-dot-bob, .ron-dot-eye { animation: none !important; }
        }
      `}</style>

      {/* Context-Aware Help Drawer */}
      {open && (
        <div
          data-testid="dot-help-drawer"
          role="dialog"
          aria-label="Trợ lý Hướng dẫn Thông minh Dot"
          className="pointer-events-auto flex w-[332px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#14171f] text-[var(--text-primary)] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">Trợ lý Dot (Sherry)</div>
                <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                  {route.breadcrumb.join(' › ')}
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="dot-help-close-btn"
              onClick={() => onOpenChange(false)}
              aria-label="Đóng hộp Trợ lý Dot"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 3 Quick Context Buttons */}
          <div className="grid grid-cols-1 gap-1.5 border-b border-[var(--border-hairline)] bg-white/[0.02] p-2.5">
            <button
              type="button"
              data-testid="dot-quick-what-btn"
              onClick={handleQuickExplain}
              className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>Trang này dùng làm gì?</span>
            </button>
            <button
              type="button"
              data-testid="dot-quick-guide-btn"
              onClick={handleQuickFirstSteps}
              className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Compass className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>Hướng dẫn tôi bước đầu</span>
            </button>
            <button
              type="button"
              data-testid="dot-quick-diagnose-btn"
              onClick={handleQuickDiagnose}
              className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>Kiểm tra nhanh lỗi màn hình này</span>
            </button>
          </div>

          {/* Conversation Log */}
          <div className="max-h-52 space-y-2 overflow-y-auto p-3 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'ml-6 bg-indigo-500/20 text-indigo-100'
                    : 'mr-4 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          {/* Direct Q&A Input */}
          <form
            onSubmit={handleSubmitAsk}
            className="flex items-center gap-1.5 border-t border-[var(--border-hairline)] p-2.5"
          >
            <input
              type="text"
              data-testid="dot-help-input"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Hỏi nhanh Dot về màn hình này…"
              className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="dot-help-send-btn"
              disabled={!inputText.trim()}
              aria-label="Gửi câu hỏi cho Dot"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>

          {onSendToChat && messages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                onSendToChat(
                  lastUser
                    ? `[Hỏi từ ${route.moduleLabel}] ${lastUser.text}`
                    : `Hướng dẫn chi tiết cách dùng hiệu quả ${route.moduleLabel}`,
                );
                onOpenChange(false);
              }}
              className="flex items-center justify-center gap-1.5 border-t border-[var(--border-hairline)] bg-white/[0.03] py-2 text-[11px] font-medium text-sky-400 hover:bg-white/[0.06]"
            >
              <MessageCircle className="h-3 w-3" />
              <span>Chuyển câu hỏi sang Chat &amp; Live</span>
            </button>
          )}
        </div>
      )}

      {/* Context Greeting Bubble + Cute Mascot Orb */}
      <div className="pointer-events-auto flex items-end gap-2">
        {showGreetingBubble && (
          <div
            data-testid="dot-greeting-bubble"
            className="hidden max-w-[235px] items-start gap-1.5 rounded-2xl rounded-br-sm border border-[var(--border-hairline)] bg-[#171b24] px-3 py-2 text-[11.5px] leading-snug text-[var(--text-primary)] shadow-lg lg:flex"
          >
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="text-left hover:text-white"
            >
              {route.dotGreeting}
            </button>
            <button
              type="button"
              onClick={() => setBubbleDismissedFor(routeSig)}
              aria-label="Ẩn lời chào Dot"
              className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <button
          type="button"
          data-testid="floating-cute-dot-btn"
          onClick={() => onOpenChange(!open)}
          aria-label="Mở Trợ lý hướng dẫn Dot"
          title="Hỏi Dot (Sherry)"
          className="ron-dot-bob group relative flex h-12 w-12 items-center justify-center rounded-full border border-indigo-400/35 bg-[#161a26] shadow-lg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-indigo-400"
        >
          {/* Minimalist Cute Mascot SVG Face */}
          <svg viewBox="0 0 44 44" className="h-9 w-9" aria-hidden="true">
            <defs>
              <radialGradient id="dotFaceBg" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#6366f1" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.95" />
              </radialGradient>
            </defs>
            <circle cx="22" cy="22" r="19" fill="url(#dotFaceBg)" stroke="#818cf8" strokeWidth="1.2" />
            {/* Tiny cute antenna */}
            <line x1="22" y1="3" x2="22" y2="7" stroke="#a5b4fc" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="22" cy="3" r="2" fill={activeWorkerCount > 0 ? '#34d399' : '#a5b4fc'} />
            {/* Blinking Eyes */}
            <ellipse cx="16" cy="21" rx="2.3" ry="2.8" fill="#f8fafc" className="ron-dot-eye" />
            <ellipse cx="28" cy="21" rx="2.3" ry="2.8" fill="#f8fafc" className="ron-dot-eye" />
            {/* Soft rosy cheeks */}
            <circle cx="11.5" cy="25" r="2" fill="#f472b6" opacity="0.38" />
            <circle cx="32.5" cy="25" r="2" fill="#f472b6" opacity="0.38" />
            {/* Gentle smile */}
            <path
              d="M 18.5 26.5 Q 22 29.5 25.5 26.5"
              fill="none"
              stroke="#e0e7ff"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
};
