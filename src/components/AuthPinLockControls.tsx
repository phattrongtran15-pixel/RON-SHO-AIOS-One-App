import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  emailPasswordReset,
  emailPasswordSignIn,
  emailPasswordSignUp,
} from '../lib/firebase';
import {
  createPinLockRecord,
  saveLocalPinLockRecord,
  verifyPinSha256,
  type LocalPinLockRecord,
} from '../core/pinAuthSecurity';
import { getModalTransitionConfig, type MotionPreference } from '../core/motionConfig';

interface EmailPasswordAuthPanelProps {
  currentUser: User | null;
  onSuccessMessage?: (msg: string) => void;
}

export const EmailPasswordAuthPanel: React.FC<EmailPasswordAuthPanelProps> = ({
  currentUser,
  onSuccessMessage,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const user = await emailPasswordSignIn(email, password);
        const msg = `Đã đăng nhập thành công (${user.email || 'Tài khoản Email'}).`;
        setNotice(msg);
        onSuccessMessage?.(msg);
        setPassword('');
      } else if (mode === 'signup') {
        const { user, verificationSent } = await emailPasswordSignUp(email, password, displayName);
        const msg = verificationSent
          ? `Đã tạo tài khoản ${user.email} và gửi email xác minh.`
          : `Đã tạo và đăng nhập tài khoản ${user.email}.`;
        setNotice(msg);
        onSuccessMessage?.(msg);
        setPassword('');
      } else {
        await emailPasswordReset(email);
        const msg = 'Đã gửi liên kết đặt lại mật khẩu tới email của bạn (kiểm tra cả hộp thư Spam).';
        setNotice(msg);
        onSuccessMessage?.(msg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác thực thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4 space-y-3"
      data-testid="email-password-auth-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-[var(--accent)]" />
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Cổng Đăng nhập Email &amp; Mật khẩu (Firebase Auth)
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Hoạt động song song với Đăng nhập Google · Đồng bộ bảo mật theo tài khoản cá nhân
            </div>
          </div>
        </div>
        {currentUser && (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-400">
            <CheckCircle2 className="w-3 h-3" />
            {currentUser.email || currentUser.displayName || 'Đã đăng nhập'}
          </span>
        )}
      </div>

      <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
        {(
          [
            { id: 'signin', label: 'Đăng nhập' },
            { id: 'signup', label: 'Đăng ký' },
            { id: 'reset', label: 'Quên mật khẩu' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setMode(tab.id);
              setError(null);
              setNotice(null);
            }}
            data-testid={`auth-tab-${tab.id}`}
            className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
              mode === tab.id
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        {mode === 'signup' && (
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
              Tên hiển thị (tùy chọn)
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="VD: Ron · Chủ nhân AIOS"
              data-testid="auth-displayname-input"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
        )}

        <div>
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Địa chỉ Email</label>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            data-testid="auth-email-input"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
              Mật khẩu {mode === 'signup' ? '(tối thiểu 6 ký tự)' : ''}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                data-testid="auth-password-input"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-3 pr-10 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                data-testid="auth-toggle-password-btn"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-400"
            data-testid="auth-error-msg"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-400"
            data-testid="auth-notice-msg"
          >
            {notice}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="submit"
            disabled={busy}
            data-testid="auth-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-95 disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {busy
              ? 'Đang xử lý...'
              : mode === 'signin'
                ? 'Đăng nhập bằng Email'
                : mode === 'signup'
                  ? 'Tạo tài khoản mới'
                  : 'Gửi email đặt lại mật khẩu'}
          </button>
          <span className="text-[11px] text-[var(--text-muted)]">
            Mã hóa phiên bởi Firebase Auth
          </span>
        </div>
      </form>
    </div>
  );
};

interface PinLockSettingsCardProps {
  pinRecord: LocalPinLockRecord | null;
  onPinRecordChange: (record: LocalPinLockRecord | null) => void;
  onLockNow: () => void;
  onNotify?: (msg: string) => void;
}

export const PinLockSettingsCard: React.FC<PinLockSettingsCardProps> = ({
  pinRecord,
  onPinRecordChange,
  onLockNow,
  onNotify,
}) => {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pinRecord?.enabled) {
      const okOld = await verifyPinSha256(currentPin, pinRecord);
      if (!okOld) {
        setError('Mã PIN hiện tại chưa chính xác.');
        return;
      }
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setError('Mã PIN xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const res = await createPinLockRecord(newPin);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      saveLocalPinLockRecord(res.record);
      onPinRecordChange(res.record);
      setNewPin('');
      setConfirmPin('');
      setCurrentPin('');
      onNotify?.('Đã lưu mã PIN khóa ứng dụng (băm SHA-256 cục bộ, không lưu văn bản thô).');
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setError(null);
    if (pinRecord?.enabled) {
      const okOld = await verifyPinSha256(currentPin, pinRecord);
      if (!okOld) {
        setError('Vui lòng nhập đúng mã PIN hiện tại vào ô trên trước khi tắt khóa PIN.');
        return;
      }
    }
    saveLocalPinLockRecord(null);
    onPinRecordChange(null);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    onNotify?.('Đã gỡ bỏ khóa mã PIN cục bộ.');
  };

  return (
    <div
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4 space-y-3"
      data-testid="pin-lock-settings-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[var(--accent)]" />
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Khóa ứng dụng bằng Mã PIN cục bộ (SHA-256)
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Bảo vệ màn hình làm việc và Credentials Vault bằng mã PIN 4–6 chữ số (Web Crypto API)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
              pinRecord?.enabled
                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
            }`}
            data-testid="pin-lock-status-badge"
          >
            <ShieldCheck className="w-3 h-3" />
            {pinRecord?.enabled ? `Đang bật (${pinRecord.pinLength} số)` : 'Chưa bật'}
          </span>
          {pinRecord?.enabled && (
            <button
              type="button"
              onClick={onLockNow}
              data-testid="pin-lock-now-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Lock className="w-3.5 h-3.5" />
              Khóa màn hình ngay
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSavePin} className="space-y-2.5">
        {pinRecord?.enabled && (
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
              Mã PIN hiện tại (bắt buộc để đổi hoặc tắt)
            </label>
            <input
              type={showDigits ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={6}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập mã PIN đang dùng"
              data-testid="pin-current-input"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
              {pinRecord?.enabled ? 'Mã PIN mới (4–6 số)' : 'Đặt mã PIN (4–6 chữ số)'}
            </label>
            <input
              type={showDigits ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="VD: 2468"
              data-testid="pin-new-input"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
              Xác nhận mã PIN
            </label>
            <input
              type={showDigits ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập lại mã PIN"
              data-testid="pin-confirm-input"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
        </div>

        {error && (
          <div
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[12px] text-red-400"
            data-testid="pin-error-msg"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy || newPin.length < 4}
              data-testid="pin-save-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:opacity-95 disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" />
              {pinRecord?.enabled ? 'Cập nhật mã PIN' : 'Bật khóa PIN'}
            </button>
            <button
              type="button"
              onClick={() => setShowDigits((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              {showDigits ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showDigits ? 'Ẩn số' : 'Hiện số'}
            </button>
          </div>
          {pinRecord?.enabled && (
            <button
              type="button"
              onClick={handleDisablePin}
              data-testid="pin-disable-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-[12px] text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Tắt khóa PIN
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

interface PinLockOverlayProps {
  open: boolean;
  pinRecord: LocalPinLockRecord | null;
  motionPreference?: MotionPreference;
  onUnlock: () => void;
}

export const PinLockOverlay: React.FC<PinLockOverlayProps> = ({
  open,
  pinRecord,
  motionPreference,
  onUnlock,
}) => {
  const prefersReduced = useReducedMotion();
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (open) {
      setPinInput('');
      setError(null);
    }
  }, [open]);

  if (!open || !pinRecord?.enabled) return null;

  const verifyCurrent = async (candidate: string) => {
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyPinSha256(candidate, pinRecord);
      if (ok) {
        setPinInput('');
        onUnlock();
      } else {
        setError('Mã PIN không chính xác. Vui lòng thử lại.');
        setPinInput('');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (checking) return;
    setError(null);
    const next = (pinInput + digit).slice(0, 6);
    setPinInput(next);
    if (next.length === pinRecord.pinLength) {
      void verifyCurrent(next);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.length < 4) {
      setError('Vui lòng nhập đủ mã PIN (4–6 số).');
      return;
    }
    void verifyCurrent(pinInput);
  };

  const anim = getModalTransitionConfig(motionPreference, Boolean(prefersReduced));

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      data-testid="pin-lock-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Màn hình khóa PIN RON-SHO AIOS"
    >
      <motion.div
        initial={anim.initial}
        animate={anim.animate}
        exit={anim.exit}
        transition={anim.transition}
        className="w-full max-w-sm rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 shadow-2xl space-y-5"
      >
        <div className="text-center space-y-1.5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            RON-SHO AIOS đang khóa
          </h2>
          <p className="text-[12px] text-[var(--text-muted)]">
            Nhập mã PIN {pinRecord.pinLength} chữ số để mở khóa không gian làm việc
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex justify-center gap-2.5" aria-hidden="true">
            {Array.from({ length: pinRecord.pinLength }).map((_, idx) => (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition-all ${
                  idx < pinInput.length
                    ? 'border-[var(--accent)] bg-[var(--accent)] scale-110'
                    : 'border-[var(--border-strong)] bg-transparent'
                }`}
              />
            ))}
          </div>

          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={pinInput}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '').slice(0, 6);
              setPinInput(cleaned);
              setError(null);
            }}
            placeholder="Nhập mã PIN..."
            data-testid="pin-unlock-input"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-center text-[15px] tracking-[0.35em] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="h-11 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 text-[15px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] active:scale-95 transition"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPinInput('')}
              className="h-11 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              Xóa
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="h-11 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 text-[15px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] active:scale-95 transition"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPinInput((prev) => prev.slice(0, -1))}
              className="h-11 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/30 text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              ⌫
            </button>
          </div>

          {error && (
            <div
              className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-center text-[12px] text-red-400"
              data-testid="pin-unlock-error"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={checking || pinInput.length < 4}
            data-testid="pin-unlock-submit-btn"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:opacity-95 disabled:opacity-50"
          >
            <Unlock className="w-4 h-4" />
            {checking ? 'Đang kiểm tra...' : 'Mở khóa ứng dụng'}
          </button>
        </form>
      </motion.div>
    </div>
  );
};
