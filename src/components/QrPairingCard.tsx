import React, { useMemo, useState } from 'react';
import { Check, Copy, QrCode, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import {
  buildSafeQrPairingPayload,
  generateQrMatrix,
  validateQrPairingPayloadSafe,
} from '../core/pinAuthSecurity';

interface QrPairingCardProps {
  bridgeBaseUrl?: string;
  label?: string;
  compact?: boolean;
  onOpenBridgeSettings?: () => void;
}

export const QrPairingCard: React.FC<QrPairingCardProps> = ({
  bridgeBaseUrl,
  label = 'RON-SHO Bridge PC',
  compact = false,
  onOpenBridgeSettings,
}) => {
  const [copied, setCopied] = useState(false);

  const effectiveUrl = useMemo(() => {
    const clean = (bridgeBaseUrl || '').trim();
    if (clean) return clean;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'http://localhost:3000';
  }, [bridgeBaseUrl]);

  const built = useMemo(
    () => buildSafeQrPairingPayload(effectiveUrl, label),
    [effectiveUrl, label],
  );

  const safetyCheck = useMemo(
    () => (built.ok ? validateQrPairingPayloadSafe(built.encodedUrl) : { safe: false }),
    [built],
  );

  const qrMatrix = useMemo(() => {
    if (!built.ok || !safetyCheck.safe) return null;
    return generateQrMatrix(built.encodedUrl);
  }, [built, safetyCheck]);

  const handleCopy = async () => {
    if (!built.ok) return;
    try {
      await navigator.clipboard.writeText(built.encodedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 ${
        compact ? 'p-3.5' : 'p-4'
      } space-y-3`}
      data-testid="qr-pairing-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-[var(--accent)]" />
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Ghép nối Điện thoại Điều khiển Từ xa (QR Pairing)
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Quét mã trên điện thoại để mở Mobile Remote Companion kết nối Bridge PC / Tailscale
            </div>
          </div>
        </div>
        <span
          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400"
          data-testid="qr-safety-badge"
        >
          <ShieldCheck className="w-3 h-3" />
          Chỉ chứa Origin — không nhúng Token bí mật
        </span>
      </div>

      {built.ok && qrMatrix ? (
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
          <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-sm border border-neutral-200">
            <svg
              width={compact ? 132 : 156}
              height={compact ? 132 : 156}
              viewBox={`-2 -2 ${qrMatrix.length + 4} ${qrMatrix.length + 4}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={`Mã QR ghép nối an toàn cho ${built.payload.origin}`}
              data-testid="qr-pairing-svg"
            >
              <rect
                x={-2}
                y={-2}
                width={qrMatrix.length + 4}
                height={qrMatrix.length + 4}
                fill="#ffffff"
              />
              {qrMatrix.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#111111" />
                  ) : null,
                ),
              )}
            </svg>
          </div>

          <div className="flex-1 min-w-0 space-y-2.5 w-full">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Wifi className="w-3 h-3" />
                  {built.payload.mode === 'tailscale_origin'
                    ? 'Tailscale Private Origin'
                    : bridgeBaseUrl?.trim()
                      ? 'Bridge PC Origin'
                      : 'Origin hiện tại (chưa cấu hình Bridge PC)'}
                </span>
                <span className="font-mono text-[10px] text-emerald-400">tokenEmbedded: false</span>
              </div>
              <div
                className="font-mono text-[12px] text-[var(--text-primary)] break-all"
                data-testid="qr-origin-text"
              >
                {built.payload.origin}
              </div>
            </div>

            <div className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              <strong className="text-[var(--text-secondary)]">Quy trình an toàn:</strong> Mã QR chỉ
              truyền đúng địa chỉ Origin. Khi mở trên điện thoại, bạn đăng nhập bằng phiên Firebase
              Auth + mã PIN cá nhân (không bao giờ lưu Bridge Token trong QR).
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                data-testid="qr-copy-uri-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Đã sao chép URI ghép nối
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Sao chép URI ghép nối
                  </>
                )}
              </button>
              {onOpenBridgeSettings && (
                <button
                  type="button"
                  onClick={onOpenBridgeSettings}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Cấu hình Bridge / Tailscale
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300">
          {!built.ok ? built.error : 'Chuỗi ghép nối không vượt qua kiểm định an toàn QR.'}
        </div>
      )}
    </div>
  );
};
