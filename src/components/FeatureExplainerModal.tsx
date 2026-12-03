import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lightbulb, Play, RotateCcw, Sparkles, X } from 'lucide-react';

export type ExplainerFeatureId =
  | 'artifact_canvas'
  | 'notebook_3col'
  | 'dot_ambient'
  | 'orca_workers'
  | 'live_voice'
  | 'capability_atlas'
  | 'evolution_ledger'
  | 'sensory_hub'
  | 'notes_hub'
  | 'ai_explorer'
  | 'super_modes';

interface ExplainerStep {
  title: string;
  caption: string;
  badge: string;
}

interface ExplainerConfig {
  title: string;
  tagline: string;
  accent: string;
  steps: [ExplainerStep, ExplainerStep, ExplainerStep];
}

const EXPLAINER_CATALOG: Record<ExplainerFeatureId, ExplainerConfig> = {
  artifact_canvas: {
    title: 'Artifact Canvas & Khóa xác minh GP-07',
    tagline: 'Sản phẩm tự tách phiên bản v1 → v2 và chỉ mở ACCEPTED sau khi ký độc lập.',
    accent: '#10b981',
    steps: [
      { title: '1. Sinh & Xem trước Sandbox', caption: 'HTML/Code chạy an toàn trong khung CSP tách biệt.', badge: 'v1 Draft' },
      { title: '2. Verifier độc lập ký SHA-256', caption: 'Máy chủ kiểm tra chữ ký & chống tự duyệt (builder ≠ verifier).', badge: 'SHA-256' },
      { title: '3. Anh Ron duyệt ACCEPTED', caption: 'Sửa nội dung sẽ tự reset về UNKNOWN để tránh dùng bản lỗi.', badge: 'GP-07 Gate' },
    ],
  },
  notebook_3col: {
    title: 'Notebook 3 Cột & Strict Grounding',
    tagline: 'Khóa phạm vi vào đúng tài liệu nguồn và nhảy thẳng dòng trích dẫn [1][2].',
    accent: '#38bdf8',
    steps: [
      { title: '1. Chọn tài liệu nguồn', caption: 'Bật/tắt nguồn cột trái hoặc tra cứu offline Zero-AI.', badge: 'Sources' },
      { title: '2. Cắt nhiễu ngữ cảnh nền', caption: 'Strict Grounding loại sạch lịch sử cũ & Web ngoài.', badge: 'Case 04' },
      { title: '3. Bấm [1][2] nhảy đúng dòng', caption: 'Trích dẫn khớp theo từ khóa, xuất báo cáo sang Studio.', badge: 'Exact Line' },
    ],
  },
  dot_ambient: {
    title: 'Trợ lý Dot (Sherry) & Humantiny 20s',
    tagline: 'Ghi nhớ ngữ cảnh đổi >15% và chủ động đề xuất việc chờ anh duyệt.',
    accent: '#a78bfa',
    steps: [
      { title: '1. Quét biến thiên pHash >15%', caption: 'Bỏ qua khung hình đứng yên để tiết kiệm bộ nhớ.', badge: '20s Loop' },
      { title: '2. Lưu FTS vòng đệm có TTL', caption: 'Tối đa 200 mục có hạn dùng, tìm lại tức thì không cần AI.', badge: 'Ring-TTL' },
      { title: '3. Dot gợi ý không phá hủy', caption: 'Mọi thẻ Issue/Demand đều chờ anh Ron bấm Duyệt.', badge: 'Ron Approval' },
    ],
  },
  orca_workers: {
    title: 'Orca Fleet & Worker Pool Đa Tiến Trình',
    tagline: 'Nhiều AI cùng chia việc trên DAG và chạy code có Terminal + Diff trực tiếp.',
    accent: '#f59e0b',
    steps: [
      { title: '1. Anh giao việc 1 lần', caption: 'Không khóa chat chính; tự chống bấm đúp trùng job.', badge: 'Non-block' },
      { title: '2. Các AI chạy song song', caption: 'Claude, GPT, Grok, Gemini tách luồng & chốt Checkpoint.', badge: 'Multi-AI DAG' },
      { title: '3. Diff, Kill & Chuyển giao', caption: 'Duyệt lệnh nguy hiểm qua PreToolUse Guard, Rewind 1 chạm.', badge: 'Code Guard' },
    ],
  },
  live_voice: {
    title: 'Live Voice & Vision Song Song',
    tagline: 'Vừa đàm thoại tự nhiên, vừa để Worker dựng bản nháp Artifact bên cạnh.',
    accent: '#ec4899',
    steps: [
      { title: '1. Anh nói tự nhiên', caption: 'Âm thanh/hình ảnh truyền trực tiếp qua kênh Live duplex.', badge: 'Voice Duplex' },
      { title: '2. Tự tách lệnh dựng sản phẩm', caption: 'Phát hiện ý định tạo/sửa và đẩy sang Worker Pool ngầm.', badge: 'Auto Dispatch' },
      { title: '3. Bản nháp hiện Live & lưu HOLD', caption: 'Ghi tuần tự v2/v3 không đè và chốt sổ Evolution Ledger.', badge: 'Live Draft' },
    ],
  },
  capability_atlas: {
    title: 'Cây Phả Hệ Sống & Bản đồ Năng lực',
    tagline: 'Nhìn xuyên thấu mọi tầng lõi A–E, trạng thái Bridge thật và dòng dữ liệu sống.',
    accent: '#22c55e',
    steps: [
      { title: '1. Đọc trạng thái thật GP-02', caption: 'Phân biệt rõ LIVE_BRIDGE, SANDBOX và BRIDGE_OFFLINE.', badge: 'Live State' },
      { title: '2. Luồng sáng chạy theo tác vụ', caption: 'Đường dây phát sáng chuyển động khi Worker đang thực thi.', badge: 'Live Pulse' },
      { title: '3. Bấm Node để Chạy thử', caption: 'Mở ngăn chi tiết vai trò, kết nối và chạy test ngay tại chỗ.', badge: 'Interactive' },
    ],
  },
  evolution_ledger: {
    title: 'Sổ tay Gen & Evolution Ledger',
    tagline: 'Ghi vết mọi lần tự động hóa, khóa bằng chứng hash và nuôi Meta-Cognition.',
    accent: '#fb923c',
    steps: [
      { title: '1. Ghi nhận mọi lượt chạy', caption: 'Lưu thời lượng, trạng thái HOLD/PASS/FAIL & evidence hash.', badge: 'Evidence' },
      { title: '2. Soi lỗi lặp & nguồn lệch', caption: 'Phát hiện Artifact bị cũ (STALE) hoặc connector hỏng.', badge: 'Meta-Loop' },
      { title: '3. Sinh phiếu nâng cấp có kiểm soát', caption: 'Trình anh Ron phê duyệt cô lập 7 ngày, không xóa cứng.', badge: 'Safe Evolve' },
    ],
  },
  sensory_hub: {
    title: 'Sensor Hub 24/7 (VAD & Kill Switch)',
    tagline: 'Thu âm thanh thông minh có lọc im lặng và nút ngắt riêng tư tuyệt đối.',
    accent: '#14b8a6',
    steps: [
      { title: '1. Lọc im lặng Audio VAD', caption: 'Âm dưới ngưỡng dB bị loại ngay — không lưu tạp âm.', badge: 'VAD Filter' },
      { title: '2. Hình ảnh qua cổng pHash', caption: 'Hỗ trợ Webcam/WebRTC/Smart Glasses gắn nhãn trung thực.', badge: 'pHash >15%' },
      { title: '3. Privacy Kill Switch 1 chạm', caption: 'Ngắt lập tức toàn bộ thu thập giác quan ngay lập tức.', badge: 'Kill Switch' },
    ],
  },
  notes_hub: {
    title: 'Notes & Tri thức Độc lập',
    tagline: 'Soạn thảo Markdown gọn sạch, lọc theo thư mục/tag và đẩy thẳng sang AI.',
    accent: '#60a5fa',
    steps: [
      { title: '1. Ghi chú theo Thư mục & Tag', caption: 'Tìm tức thì offline, ghim ghi chú quan trọng lên đầu.', badge: 'Zero-AI' },
      { title: '2. Soạn Markdown & Xem trước', caption: 'Tự động lưu vào Dexie cục bộ không lo mất dữ liệu.', badge: 'Auto-Save' },
      { title: '3. Chuyển Nguồn / Gửi Chat 1 chạm', caption: 'Biến ghi chú thành nguồn Notebook 3 cột hoặc gửi Dot.', badge: '1-Click Sync' },
    ],
  },
  ai_explorer: {
    title: 'AI Explorer & Cổng Duyệt Phạm Vi',
    tagline: 'Duyệt chung Local PC, Google Drive và GitHub có khóa xác nhận trước khi quét.',
    accent: '#c084fc',
    steps: [
      { title: '1. Chọn nguồn tài nguyên', caption: 'Chuyển mượt giữa Local PC (Bridge 8001), Drive và GitHub.', badge: '3 Sources' },
      { title: '2. Duyệt trên Approval Gate', caption: 'Bắt buộc anh Ron xác nhận đường dẫn & quyền Read-only.', badge: 'Safe Gate' },
      { title: '3. Lập chỉ mục & Gắn ngữ cảnh', caption: 'Xem trước file và đính trực tiếp vào Chat / Code Runner.', badge: 'Attach Context' },
    ],
  },
  super_modes: {
    title: 'Super Modes Ngay Trong Chat & Live',
    tagline: 'Chuyển nhanh Browser Use, Deep Research và Data Analysis mà không rời hội thoại.',
    accent: '#818cf8',
    steps: [
      { title: '1. Chọn chế độ tác chiến', caption: 'Browser Use · Deep Research · Data Analysis ngay trên ô chat.', badge: '4 Modes' },
      { title: '2. Quan sát luồng trực quan', caption: 'Xem viewport từng bước, tách câu hỏi con hoặc biểu đồ CSV.', badge: 'Visual Flow' },
      { title: '3. Tiếp quản tay hoặc xuất Artifact', caption: 'Anh Ron luôn làm chủ: giành quyền điều khiển hoặc lưu bảng.', badge: 'Human Control' },
    ],
  },
};

export const FeatureExplainerModal: React.FC<{
  featureId: ExplainerFeatureId;
  open: boolean;
  onClose: () => void;
}> = ({ featureId, open, onClose }) => {
  const cfg = EXPLAINER_CATALOG[featureId];
  const [activeStep, setActiveStep] = useState(0);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    if (!open) {
      setSimulating(false);
      setActiveStep(0);
    }
  }, [open, featureId]);

  useEffect(() => {
    if (!simulating) return;
    const t1 = window.setTimeout(() => setActiveStep(1), 1100);
    const t2 = window.setTimeout(() => setActiveStep(2), 2300);
    const t3 = window.setTimeout(() => setSimulating(false), 3600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [simulating]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const startSimulation = () => {
    setActiveStep(0);
    setSimulating(true);
  };

  return createPortal(
    <div
      data-testid={`feature-explainer-modal-${featureId}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Minh họa nhanh ${cfg.title}`}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[#13161e] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <style>{`
          @keyframes explainerDash {
            from { stroke-dashoffset: 28; }
            to { stroke-dashoffset: 0; }
          }
          .ron-exp-dash { stroke-dasharray: 5 5; animation: explainerDash 0.9s linear infinite; }
          @media (prefers-reduced-motion: reduce) {
            .ron-exp-dash { animation: none !important; }
          }
        `}</style>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Hiểu nhanh trong 15 giây</span>
            </div>
            <h3 className="mt-1 text-base font-semibold text-white">{cfg.title}</h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{cfg.tagline}</p>
          </div>
          <button
            type="button"
            data-testid="feature-explainer-close-btn"
            onClick={onClose}
            aria-label="Đóng thẻ minh họa"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cute Animated 3-Step Visual SVG Flow */}
        <div className="bg-[#0d1017] px-5 py-5">
          <svg viewBox="0 0 600 165" className="h-auto w-full" aria-hidden="true">
            {/* Connector 1 -> 2 */}
            <path
              d="M 164 78 L 236 78"
              stroke={activeStep >= 1 ? cfg.accent : 'rgba(255,255,255,0.16)'}
              strokeWidth={activeStep >= 1 ? 3 : 2}
              className={activeStep >= 1 ? 'ron-exp-dash' : ''}
            />
            {activeStep >= 1 && (
              <circle r="4" fill={cfg.accent}>
                <animateMotion dur="0.9s" repeatCount="indefinite" path="M 164 78 L 236 78" />
              </circle>
            )}

            {/* Connector 2 -> 3 */}
            <path
              d="M 364 78 L 436 78"
              stroke={activeStep >= 2 ? cfg.accent : 'rgba(255,255,255,0.16)'}
              strokeWidth={activeStep >= 2 ? 3 : 2}
              className={activeStep >= 2 ? 'ron-exp-dash' : ''}
            />
            {activeStep >= 2 && (
              <circle r="4" fill={cfg.accent}>
                <animateMotion dur="0.9s" repeatCount="indefinite" path="M 364 78 L 436 78" />
              </circle>
            )}

            {/* Step 1 Cute Input Orb */}
            <g
              transform="translate(36 24)"
              className="cursor-pointer"
              onClick={() => setActiveStep(0)}
            >
              <rect
                width="128"
                height="108"
                rx="18"
                fill={activeStep === 0 ? 'rgba(99,102,241,0.16)' : '#151923'}
                stroke={activeStep === 0 ? cfg.accent : 'rgba(255,255,255,0.12)'}
                strokeWidth={activeStep === 0 ? 2 : 1.2}
              />
              <circle cx="64" cy="44" r="19" fill="#1f2536" stroke={cfg.accent} strokeWidth="1.5" />
              <circle cx="58" cy="42" r="2.2" fill="#fff" />
              <circle cx="70" cy="42" r="2.2" fill="#fff" />
              <path d="M 59 49 Q 64 53 69 49" fill="none" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" />
              <text x="64" y="83" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="600">
                Bước 1
              </text>
              <text x="64" y="98" textAnchor="middle" fill="rgba(226,232,240,0.7)" fontSize="9.5" fontFamily="monospace">
                {cfg.steps[0].badge}
              </text>
            </g>

            {/* Step 2 Cute Worker/Engine Hub */}
            <g
              transform="translate(236 24)"
              className="cursor-pointer"
              onClick={() => setActiveStep(1)}
            >
              <rect
                width="128"
                height="108"
                rx="18"
                fill={activeStep === 1 ? 'rgba(99,102,241,0.16)' : '#151923'}
                stroke={activeStep === 1 ? cfg.accent : 'rgba(255,255,255,0.12)'}
                strokeWidth={activeStep === 1 ? 2 : 1.2}
              />
              <rect x="40" y="25" width="48" height="36" rx="11" fill="#1f2536" stroke={cfg.accent} strokeWidth="1.5" />
              <circle cx="55" cy="42" r="2.5" fill={cfg.accent} />
              <circle cx="73" cy="42" r="2.5" fill={cfg.accent} />
              <line x1="64" y1="17" x2="64" y2="25" stroke={cfg.accent} strokeWidth="1.5" />
              <circle cx="64" cy="16" r="2.5" fill={cfg.accent} />
              <text x="64" y="83" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="600">
                Bước 2
              </text>
              <text x="64" y="98" textAnchor="middle" fill="rgba(226,232,240,0.7)" fontSize="9.5" fontFamily="monospace">
                {cfg.steps[1].badge}
              </text>
            </g>

            {/* Step 3 Verified Outcome Card */}
            <g
              transform="translate(436 24)"
              className="cursor-pointer"
              onClick={() => setActiveStep(2)}
            >
              <rect
                width="128"
                height="108"
                rx="18"
                fill={activeStep === 2 ? 'rgba(16,185,129,0.16)' : '#151923'}
                stroke={activeStep === 2 ? '#10b981' : 'rgba(255,255,255,0.12)'}
                strokeWidth={activeStep === 2 ? 2 : 1.2}
              />
              <circle cx="64" cy="43" r="19" fill="#132a23" stroke="#10b981" strokeWidth="1.6" />
              <path
                d="M 55 43 L 61 49 L 74 36"
                fill="none"
                stroke="#34d399"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text x="64" y="83" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="600">
                Bước 3
              </text>
              <text x="64" y="98" textAnchor="middle" fill="rgba(226,232,240,0.7)" fontSize="9.5" fontFamily="monospace">
                {cfg.steps[2].badge}
              </text>
            </g>
          </svg>
        </div>

        {/* Interactive 3-Step Stepper Cards */}
        <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
          {cfg.steps.map((st, idx) => {
            const active = activeStep === idx;
            return (
              <button
                key={st.title}
                type="button"
                data-testid={`feature-explainer-step-${idx + 1}`}
                onClick={() => {
                  setSimulating(false);
                  setActiveStep(idx);
                }}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-indigo-400/60 bg-indigo-500/12 text-white'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">{st.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {st.caption}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-white/[0.02] px-4 py-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {simulating ? 'Đang mô phỏng dòng chảy 3 bước…' : 'Bấm vào từng bước hoặc chạy mô phỏng live'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="feature-explainer-simulate-btn"
              onClick={startSimulation}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
            >
              {simulating ? <RotateCcw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>Mô phỏng chạy thử ngay</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const FeatureExplainerButton: React.FC<{
  featureId: ExplainerFeatureId;
  compact?: boolean;
  label?: string;
}> = ({ featureId, compact = false, label = 'Hiểu nhanh (Minh họa)' }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid={`feature-explainer-btn-${featureId}`}
        onClick={() => setOpen(true)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)] transition-colors hover:border-indigo-400/50 hover:text-[var(--text-primary)] whitespace-nowrap ${
          compact ? 'h-7 px-2 text-[11px]' : 'min-h-[34px] px-2.5 py-1 text-xs'
        }`}
      >
        <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
        <span>{compact ? 'Hiểu nhanh' : label}</span>
      </button>
      <FeatureExplainerModal featureId={featureId} open={open} onClose={() => setOpen(false)} />
    </>
  );
};
