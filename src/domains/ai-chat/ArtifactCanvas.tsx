import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  GitCompare,
  RotateCcw,
  ShieldCheck,
  Wand2,
  X,
} from 'lucide-react';
import { buildSandboxedArtifactHtml } from '../../core/securityPolicy';
import { computeLineDiff } from '../../core/workspaceV3';
import type { ArtifactItem } from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactCanvasProps {
  artifact: ArtifactItem;
  widthPercent: number;
  onResizeStart: (e: React.MouseEvent) => void;
  onSelectVersion: (artifactId: string, version: number) => void;
  onVerifyArtifact?: (artifactId: string) => void;
  onAcceptArtifact?: (artifactId: string) => void;
  onRequestRework?: (artifact: ArtifactItem, content: string, reason: string) => void;
  onSaveAsPage?: (artifact: ArtifactItem, content: string) => void;
  onRequestAiEdit: (artifact: ArtifactItem, content: string) => void;
  onClose: () => void;
}

export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  artifact,
  widthPercent,
  onResizeStart,
  onSelectVersion,
  onVerifyArtifact,
  onAcceptArtifact,
  onRequestRework,
  onSaveAsPage,
  onRequestAiEdit,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code' | 'compare'>(
    artifact.kind === 'code' ? 'code' : 'preview',
  );
  const [copied, setCopied] = useState(false);
  const [showReworkBox, setShowReworkBox] = useState(false);
  const [reworkNote, setReworkNote] = useState('');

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

  const lineDiff = useMemo(() => {
    if (!previousVersionObj) return null;
    return computeLineDiff(previousVersionObj.content, content);
  }, [previousVersionObj, content]);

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

  const panelBody = (
    <div
      data-testid="artifact-canvas-panel"
      className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {artifact.title}
          </h3>
          {artifact.versions.length > 0 && (
            <select
              aria-label="Chọn phiên bản Canvas"
              value={artifact.currentVersion}
              onChange={(e) => onSelectVersion(artifact.id, Number(e.target.value))}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)] focus:outline-none"
            >
              {artifact.versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {artifact.kind !== 'code' && (
            <div className="mr-1 flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Xem trước</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'code'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Mã nguồn</span>
              </button>
            </div>
          )}

          {artifact.versions.length >= 2 && (
            <button
              type="button"
              data-testid="artifact-compare-btn"
              onClick={() =>
                setViewMode((m) =>
                  m === 'compare' ? (artifact.kind === 'code' ? 'code' : 'preview') : 'compare',
                )
              }
              title="So sánh thay đổi từng dòng với phiên bản trước"
              className={`mr-1 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'compare'
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>So sánh</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            title="Chép nội dung"
            aria-label="Chép nội dung Canvas"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Đã chép</span>
              </>
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Tải xuống"
            aria-label="Tải xuống tệp Canvas"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Canvas"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Provenance & Governance Strip (DONE != VERIFIED != ACCEPTED + Request Rework) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/40 px-4 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[var(--text-muted)]">
          {artifact.workId && <span className="text-[var(--accent-rust)]">{artifact.workId}</span>}
          {artifact.sourceModel && <span>{artifact.sourceModel}</span>}
          <span>
            Trạng thái:{' '}
            <strong
              className={
                verificationState === 'VERIFIED'
                  ? 'text-[var(--accent-primary)]'
                  : verificationState === 'HOLD'
                    ? 'text-[var(--accent-rust)]'
                    : 'text-[var(--text-primary)]'
              }
            >
              {verificationState}
            </strong>
          </span>
          {artifact.acceptedByHuman && (
            <span className="font-semibold text-[var(--accent-primary)]">· ACCEPTED</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="artifact-rework-toggle"
            onClick={() => setShowReworkBox((v) => !v)}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3 text-[var(--accent-rust)]" strokeWidth={1.75} />
            <span>Yêu cầu làm lại</span>
          </button>
          {onVerifyArtifact && verificationState !== 'VERIFIED' && (
            <button
              type="button"
              data-testid="artifact-verify-btn"
              onClick={() => onVerifyArtifact(artifact.id)}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ShieldCheck className="h-3 w-3 text-[var(--accent-primary)]" strokeWidth={1.75} />
              <span>Xác minh</span>
            </button>
          )}
          {onAcceptArtifact && !artifact.acceptedByHuman && (
            <button
              type="button"
              data-testid="artifact-accept-btn"
              onClick={() => onAcceptArtifact(artifact.id)}
              className="inline-flex items-center gap-1 rounded bg-[var(--btn-primary-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--btn-primary-fg)] hover:opacity-90"
            >
              <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
              <span>Chấp nhận</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Rework Feedback Box */}
      {showReworkBox && (
        <div
          data-testid="artifact-rework-box"
          className="flex items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2"
        >
          <input
            type="text"
            value={reworkNote}
            onChange={(e) => setReworkNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitRework();
            }}
            placeholder="Nhập điểm cần làm lại để chuyển thẳng sang AI Co-Pilot…"
            aria-label="Ghi chú yêu cầu làm lại"
            className="min-w-0 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          <button
            type="button"
            data-testid="artifact-rework-submit"
            onClick={submitRework}
            className="shrink-0 rounded-md bg-[var(--accent-rust)] px-2.5 py-1 text-xs font-medium text-white hover:opacity-90 whitespace-nowrap"
          >
            Gửi yêu cầu
          </button>
        </div>
      )}

      {artifact.reworkRequestedNote && !showReworkBox && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--accent-rust)]/10 px-4 py-1.5 text-[11px] text-[var(--text-secondary)]">
          <span className="font-medium text-[var(--accent-rust)]">Yêu cầu làm lại:</span>{' '}
          {artifact.reworkRequestedNote}
        </div>
      )}

      {/* Content Viewport */}
      <div className="min-h-0 flex-1 overflow-auto">
        {viewMode === 'compare' && previousVersionObj && lineDiff ? (
          <div data-testid="artifact-line-diff" className="flex h-full flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/40 px-4 py-2 font-mono text-[11px]">
              <span className="text-[var(--text-secondary)]">
                So sánh v{previousVersionObj.version} → v{artifact.currentVersion}
              </span>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  +{lineDiff.addedCount} dòng thêm
                </span>
                <span className="font-semibold text-red-600 dark:text-red-400">
                  -{lineDiff.removedCount} dòng xóa
                </span>
                <span className="text-[var(--text-muted)]">
                  {lineDiff.unchangedCount} dòng giữ nguyên
                </span>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-[var(--code-bg)] font-mono text-[12px] leading-relaxed">
              {lineDiff.entries.map((entry, idx) => (
                <div
                  key={`${entry.type}-${idx}`}
                  className={`flex gap-3 px-3 py-0.5 ${
                    entry.type === 'added'
                      ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                      : entry.type === 'removed'
                        ? 'bg-red-500/12 text-red-800 dark:text-red-200'
                        : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="w-8 shrink-0 select-none text-right text-[10px] text-[var(--text-muted)] tabular-nums">
                    {entry.oldLineNo ?? ''}
                  </span>
                  <span className="w-8 shrink-0 select-none text-right text-[10px] text-[var(--text-muted)] tabular-nums">
                    {entry.newLineNo ?? ''}
                  </span>
                  <span className="w-3 shrink-0 select-none font-bold">
                    {entry.type === 'added' ? '+' : entry.type === 'removed' ? '-' : ' '}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    {entry.text || ' '}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : viewMode === 'preview' && artifact.kind === 'html' ? (
          <iframe
            data-testid="artifact-html-preview"
            title={`Xem trước ${artifact.title}`}
            srcDoc={wrappedHtml}
            sandbox="allow-scripts"
            className="h-full w-full border-0 bg-white"
          />
        ) : viewMode === 'preview' && artifact.kind === 'markdown' ? (
          <div className="mx-auto max-w-2xl px-6 py-5">
            <MarkdownRenderer content={content} />
          </div>
        ) : (
          <pre className="h-full overflow-auto bg-[var(--code-bg)] p-4 font-mono text-[13px] leading-relaxed text-[var(--text-primary)]">
            <code>{content}</code>
          </pre>
        )}
      </div>

      {/* Footer action */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-4 py-2.5">
        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          {artifact.language || artifact.kind} · {content.length.toLocaleString('vi-VN')} ký tự
          {artifact.kind === 'html' ? ' · CSP cô lập' : ''}
        </span>
        <div className="flex items-center gap-1.5">
          {onSaveAsPage && (
            <button
              type="button"
              onClick={() => onSaveAsPage(artifact, content)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Lưu thành trang</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onRequestAiEdit(artifact, content)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] whitespace-nowrap"
          >
            <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Yêu cầu AI sửa bản này</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Split Pane */}
      <div
        className="relative hidden h-full shrink-0 border-l border-[var(--border-hairline)] md:flex"
        style={{ width: `${widthPercent}%` }}
      >
        <div
          onMouseDown={onResizeStart}
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo để thay đổi kích thước Canvas"
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize transition-colors hover:bg-[var(--border-strong)]"
        />
        <div className="h-full w-full overflow-hidden">{panelBody}</div>
      </div>

      {/* Mobile Slide-Over Sheet */}
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/55 md:hidden"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="h-full w-[94vw] max-w-lg overflow-hidden border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          {panelBody}
        </div>
      </div>
    </>
  );
};
