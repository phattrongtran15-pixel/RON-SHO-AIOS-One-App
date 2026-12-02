import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FileSearch,
  GitBranch,
  GitCompare,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wand2,
  X,
} from 'lucide-react';
import {
  applyArtifactSectionPatch,
  evolveArtifactVersion,
  grantArtifactVersionConsent,
  requiresPermissionReconsent,
} from '../../core/artifactIntelligence';
import { db, logAudit } from '../../core/db';
import { buildSandboxedArtifactHtml } from '../../core/securityPolicy';
import { computeLineDiff } from '../../core/workspaceV3';
import type { ArtifactItem } from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactCanvasProps {
  artifact: ArtifactItem;
  widthPercent?: number;
  fullWidth?: boolean;
  onResizeStart?: (e: React.MouseEvent) => void;
  onSelectVersion: (artifactId: string, version: number) => void;
  onUpdateArtifact?: (updated: ArtifactItem) => Promise<void> | void;
  onVerifyArtifact?: (artifactId: string) => void;
  onAcceptArtifact?: (artifactId: string) => void;
  onRequestRework?: (artifact: ArtifactItem, content: string, reason: string) => void;
  onSaveAsPage?: (artifact: ArtifactItem, content: string) => void;
  onRequestAiEdit: (artifact: ArtifactItem, content: string) => void;
  onClose?: () => void;
}

export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  artifact,
  widthPercent = 50,
  fullWidth = false,
  onResizeStart,
  onSelectVersion,
  onUpdateArtifact,
  onVerifyArtifact,
  onAcceptArtifact,
  onRequestRework,
  onSaveAsPage,
  onRequestAiEdit,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code' | 'compare' | 'evidence' | 'patch'>(
    artifact.kind === 'code' ? 'code' : 'preview',
  );
  const [copied, setCopied] = useState(false);
  const [showReworkBox, setShowReworkBox] = useState(false);
  const [reworkNote, setReworkNote] = useState('');

  // Section-level patch state (B08 + B09)
  const [patchTarget, setPatchTarget] = useState('');
  const [patchReplacement, setPatchReplacement] = useState('');
  const [patchNote, setPatchNote] = useState('');
  const [patchFeedback, setPatchFeedback] = useState('');

  const activeVersionObj = useMemo(() => {
    return (
      artifact.versions.find((v) => v.version === artifact.currentVersion) ??
      artifact.versions[artifact.versions.length - 1]
    );
  }, [artifact]);

  const previousVersionObj = useMemo(() => {
    if (artifact.versions.length < 2) return null;
    const idx = artifact.versions.findIndex((v) => v.version === activeVersionObj?.version);
    if (idx > 0) return artifact.versions[idx - 1];
    return artifact.versions[0];
  }, [artifact.versions, activeVersionObj]);

  const content = activeVersionObj?.content ?? '';
  const verificationState = artifact.verificationState ?? 'UNKNOWN';
  const needsReconsent = requiresPermissionReconsent(artifact);

  const lineDiff = useMemo(() => {
    if (!previousVersionObj) return null;
    return computeLineDiff(previousVersionObj.content, content);
  }, [previousVersionObj, content]);

  const persistUpdatedArtifact = async (updated: ArtifactItem) => {
    await db.artifacts.put(updated);
    await onUpdateArtifact?.(updated);
  };

  const handleGrantConsent = async () => {
    const consented = grantArtifactVersionConsent(artifact);
    await persistUpdatedArtifact(consented);
    await logAudit({
      action: 'artifact_reconsent',
      target: `${artifact.title} (v${artifact.currentVersion})`,
      decision: 'approved',
      detail: `Cấp quyền cho v${artifact.currentVersion}: ${(artifact.requiredPermissions ?? []).join(', ')}`,
    });
  };

  const handleApplySectionPatch = async () => {
    setPatchFeedback('');
    let nextContent = content;
    let noteText = patchNote.trim();

    if (patchTarget.trim()) {
      const patched = applyArtifactSectionPatch(content, patchTarget, patchReplacement);
      if (!patched.matched) {
        setPatchFeedback('Không tìm thấy tiêu đề mục hoặc đoạn mã khớp chính xác trong phiên bản hiện tại.');
        return;
      }
      nextContent = patched.updatedContent;
      if (!noteText) {
        noteText = `Sửa mục "${patched.replacedHeading}"`;
      }
    } else if (patchReplacement.trim()) {
      nextContent = `${content.trimEnd()}\n\n${patchReplacement.trim()}`;
      if (!noteText) noteText = 'Bổ sung phần mới';
    } else {
      setPatchFeedback('Nhập tên mục cần sửa (hoặc nội dung bổ sung) để tạo phiên bản mới.');
      return;
    }

    const evolved = evolveArtifactVersion(artifact, nextContent, noteText);
    await persistUpdatedArtifact(evolved);
    await logAudit({
      action: 'artifact_evolve_version',
      target: `${artifact.title} (v${artifact.currentVersion} → v${evolved.currentVersion})`,
      decision: 'executed',
      detail: noteText,
    });
    setPatchTarget('');
    setPatchReplacement('');
    setPatchNote('');
    setViewMode(requiresPermissionReconsent(evolved) ? 'preview' : 'compare');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const ext =
      artifact.kind === 'html'
        ? artifact.language === 'svg'
          ? 'svg'
          : 'html'
        : artifact.kind === 'markdown'
          ? 'md'
          : artifact.language || 'txt';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'artifact'}-v${artifact.currentVersion}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wrappedHtml = useMemo(() => {
    if (artifact.language === 'svg' && !/<html/i.test(content)) {
      return buildSandboxedArtifactHtml(
        `<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#ffffff;">${content}</div>`,
      );
    }
    return buildSandboxedArtifactHtml(content);
  }, [artifact.language, content]);

  const submitRework = () => {
    const reason = reworkNote.trim() || 'Cần chỉnh sửa lại nội dung cho chính xác và đầy đủ hơn.';
    if (onRequestRework) {
      onRequestRework(artifact, content, reason);
    } else {
      onRequestAiEdit(artifact, content);
    }
    setReworkNote('');
    setShowReworkBox(false);
  };

  return (
    <div
      style={fullWidth ? undefined : { width: `${widthPercent}%` }}
      className={`relative flex h-full flex-col bg-[var(--bg-canvas)] ${
        fullWidth ? 'w-full' : 'shrink-0 border-l border-[var(--border-hairline)]'
      }`}
    >
      {/* Left Resize Handle (when docked) */}
      {!fullWidth && onResizeStart && (
        <div
          onMouseDown={onResizeStart}
          title="Kéo để thay đổi kích thước khung Artifact"
          className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize hover:bg-[var(--accent-primary)]/40"
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {artifact.title}
            </h3>
            <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
              v{artifact.currentVersion}
            </span>
            {needsReconsent && (
              <span
                data-testid="artifact-reconsent-indicator"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-500"
              >
                <Lock className="h-3 w-3" />
                <span>Chờ cấp phép v{artifact.currentVersion}</span>
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span className="uppercase">{artifact.artifactCategory || artifact.kind}</span>
            <span>·</span>
            <span>
              {artifact.acceptedByHuman
                ? 'Đã nghiệm thu'
                : verificationState === 'VERIFIED'
                  ? 'Đã kiểm chứng'
                  : 'Đang phát triển'}
            </span>
            {artifact.versions.length > 1 && (
              <>
                <span>·</span>
                <div className="flex items-center gap-1">
                  {artifact.versions.map((v) => (
                    <button
                      key={v.version}
                      type="button"
                      onClick={() => onSelectVersion(artifact.id, v.version)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                        v.version === artifact.currentVersion
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      v{v.version}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
            {artifact.kind !== 'code' && (
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === 'preview'
                    ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>Xem</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                viewMode === 'code'
                  ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>Mã</span>
            </button>
            <button
              type="button"
              data-testid="artifact-tab-patch"
              onClick={() => setViewMode('patch')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                viewMode === 'patch'
                  ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GitBranch className="h-3 w-3" />
              <span>Sửa phần</span>
            </button>
            {artifact.versions.length >= 2 && (
              <button
                type="button"
                data-testid="artifact-tab-compare"
                onClick={() => setViewMode('compare')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  viewMode === 'compare'
                    ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GitCompare className="h-3 w-3" />
                <span>Diff</span>
              </button>
            )}
            <button
              type="button"
              data-testid="artifact-tab-evidence"
              onClick={() => setViewMode('evidence')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                viewMode === 'evidence'
                  ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileSearch className="h-3 w-3" />
              <span>Bằng chứng</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Sao chép mã nguồn"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            title="Tải xuống"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng Artifact"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 px-4 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          {onVerifyArtifact && verificationState !== 'VERIFIED' && (
            <button
              type="button"
              onClick={() => onVerifyArtifact(artifact.id)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ShieldCheck className="h-3 w-3 text-[var(--accent-primary)]" />
              <span>Đánh dấu Đã kiểm chứng</span>
            </button>
          )}
          {onAcceptArtifact && !artifact.acceptedByHuman && (
            <button
              type="button"
              onClick={() => onAcceptArtifact(artifact.id)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
              <span>Nghiệm thu</span>
            </button>
          )}
          {onSaveAsPage && (
            <button
              type="button"
              onClick={() => onSaveAsPage(artifact, content)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <FilePlus2 className="h-3 w-3" />
              <span>Lưu thành Trang</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowReworkBox((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Yêu cầu sửa</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestAiEdit(artifact, content)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-forest-soft)]"
          >
            <Wand2 className="h-3 w-3" />
            <span>Gửi AI sửa</span>
          </button>
        </div>
      </div>

      {showReworkBox && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={reworkNote}
              onChange={(e) => setReworkNote(e.target.value)}
              placeholder="Mô tả điểm cần sửa trong phiên bản tiếp theo…"
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={submitRework}
              className="rounded-lg bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-fg)]"
            >
              Gửi yêu cầu
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-auto">
        {/* PREVIEW MODE (Protected by Version-Scoped Re-consent Gate B03/B09) */}
        {viewMode === 'preview' && (
          needsReconsent ? (
            <div
              data-testid="artifact-reconsent-gate"
              className="flex h-full flex-col items-center justify-center p-6 text-center"
            >
              <div className="max-w-md rounded-2xl border border-amber-500/35 bg-[var(--bg-elevated)] p-6 text-left">
                <div className="flex items-center gap-2.5 text-amber-500">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    Yêu cầu cấp phép lại cho phiên bản v{artifact.currentVersion}
                  </h4>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Theo nguyên tắc <strong>Artifact Authority (Version-Scoped Re-consent)</strong>, quyền đã cấp ở{' '}
                  {artifact.consentedVersion ? `v${artifact.consentedVersion}` : 'phiên bản trước'} không tự động kế thừa sang{' '}
                  <strong>v{artifact.currentVersion}</strong>. Vui lòng kiểm tra mã nguồn/Diff và xác nhận lại các quyền sau trước khi chạy:
                </p>
                <ul className="mt-3 space-y-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[11px] text-[var(--text-primary)]">
                  {(artifact.requiredPermissions ?? []).map((perm) => (
                    <li key={perm}>• {perm}</li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="artifact-reconsent-approve-btn"
                    onClick={() => void handleGrantConsent()}
                    className="rounded-lg bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
                  >
                    Cấp phép &amp; Chạy v{artifact.currentVersion}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode(artifact.versions.length >= 2 ? 'compare' : 'code')}
                    className="rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    Xem Diff / Mã nguồn trước
                  </button>
                </div>
              </div>
            </div>
          ) : artifact.kind === 'html' ? (
            <iframe
              title={artifact.title}
              sandbox="allow-scripts"
              srcDoc={wrappedHtml}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="mx-auto max-w-3xl p-6">
              <MarkdownRenderer content={content} />
            </div>
          )
        )}

        {/* CODE MODE */}
        {viewMode === 'code' && (
          <pre className="h-full overflow-auto bg-[var(--code-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
            <code>{content}</code>
          </pre>
        )}

        {/* SECTION PATCH & VERSION EVOLUTION MODE (B08 + B09) */}
        {viewMode === 'patch' && (
          <div className="mx-auto max-w-2xl space-y-4 p-5">
            <div>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                Chỉnh sửa theo từng phần &amp; Tạo nhánh v{artifact.currentVersion + 1}
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Nhập tên tiêu đề mục (Markdown) hoặc đoạn mã cần thay thế. Hệ thống sẽ giữ nguyên các phần còn lại, tạo phiên bản mới để so sánh Diff và tự động yêu cầu Re-consent nếu Artifact có quyền kết nối ngoài.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Tên mục hoặc đoạn gốc cần thay (để trống nếu muốn nối thêm vào cuối)
                </label>
                <input
                  type="text"
                  data-testid="artifact-patch-target"
                  value={patchTarget}
                  onChange={(e) => setPatchTarget(e.target.value)}
                  placeholder="VD: 1. Mục tiêu vận hành hoặc <div class='label'>..."
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Nội dung thay thế / bổ sung
                </label>
                <textarea
                  rows={6}
                  data-testid="artifact-patch-replacement"
                  value={patchReplacement}
                  onChange={(e) => setPatchReplacement(e.target.value)}
                  placeholder="Nhập nội dung mới cho phần này…"
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Ghi chú phiên bản (Changelog)
                </label>
                <input
                  type="text"
                  value={patchNote}
                  onChange={(e) => setPatchNote(e.target.value)}
                  placeholder={`VD: Nâng cấp phần KPI cho v${artifact.currentVersion + 1}`}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              {patchFeedback && (
                <p className="text-xs text-amber-500">{patchFeedback}</p>
              )}

              <button
                type="button"
                data-testid="artifact-patch-submit-btn"
                onClick={() => void handleApplySectionPatch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-[var(--btn-primary-fg)] hover:opacity-92"
              >
                <GitBranch className="h-3.5 w-3.5" />
                <span>Lưu thành phiên bản v{artifact.currentVersion + 1}</span>
              </button>
            </div>
          </div>
        )}

        {/* DIFF COMPARE MODE */}
        {viewMode === 'compare' && lineDiff && previousVersionObj && (
          <div className="p-4">
            <div className="mb-3 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>
                So sánh <strong>v{previousVersionObj.version}</strong> →{' '}
                <strong>v{artifact.currentVersion}</strong>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                +{lineDiff.addedCount} / -{lineDiff.removedCount} dòng
              </span>
            </div>
            <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--code-bg)] font-mono text-xs">
              {lineDiff.entries.map((line, i) => (
                <div
                  key={i}
                  className={`flex gap-3 px-3 py-0.5 whitespace-pre-wrap break-all ${
                    line.type === 'added'
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                      : line.type === 'removed'
                        ? 'bg-red-500/12 text-red-600 dark:text-red-300'
                        : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="w-4 shrink-0 select-none opacity-65">
                    {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                  </span>
                  <span className="flex-1">{line.text || ' '}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* EVIDENCE & SOURCES DRAWER TAB */}
        {viewMode === 'evidence' && (
          <div data-testid="artifact-evidence-panel" className="mx-auto max-w-2xl space-y-5 p-5">
            <div>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                Bằng chứng, Prompt &amp; Nguồn gốc đầu ra
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Truy vết chính xác yêu cầu gốc, truy vấn tham chiếu, mô hình AI và ranh giới quyền của Artifact này.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-xs">
              <div>
                <div className="text-[11px] font-medium text-[var(--text-muted)]">Prompt / Yêu cầu khởi tạo</div>
                <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
                  {artifact.evidence?.prompt || 'Tạo trực tiếp từ phiên làm việc AI Co-Pilot.'}
                </p>
              </div>

              {artifact.evidence?.queries && artifact.evidence.queries.length > 0 && (
                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">Truy vấn tìm kiếm / Grounding</div>
                  <ul className="mt-1 space-y-1 text-[var(--text-primary)]">
                    {artifact.evidence.queries.map((q) => (
                      <li key={q}>• {q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {artifact.evidence?.sources && artifact.evidence.sources.length > 0 && (
                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">Nguồn trích dẫn</div>
                  <ul className="mt-1.5 space-y-1.5">
                    {artifact.evidence.sources.map((src, idx) => (
                      <li key={`${src.uri}-${idx}`} className="flex items-center gap-1.5 text-[var(--text-primary)]">
                        <ExternalLink className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
                        <span className="truncate">{src.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 border-t border-[var(--border-hairline)] pt-3">
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Mô hình sinh</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                    {artifact.evidence?.model || artifact.sourceModel || 'gemini-4-hydrogen'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Quyền phiên bản</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-primary)]">
                    {(artifact.requiredPermissions?.length ?? 0) === 0
                      ? 'Chỉ hiển thị cục bộ (Không yêu cầu quyền ngoài)'
                      : `Đã cấp phép tới v${artifact.consentedVersion ?? '—'} · Hiện tại v${artifact.currentVersion}`}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
