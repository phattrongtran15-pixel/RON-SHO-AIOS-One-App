import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Wand2,
  X,
} from 'lucide-react';
import type { ArtifactItem } from '../../core/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactCanvasProps {
  artifact: ArtifactItem;
  widthPercent: number;
  onResizeStart: (e: React.MouseEvent) => void;
  onSelectVersion: (artifactId: string, version: number) => void;
  onRequestAiEdit: (artifact: ArtifactItem, content: string) => void;
  onClose: () => void;
}

export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  artifact,
  widthPercent,
  onResizeStart,
  onSelectVersion,
  onRequestAiEdit,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>(
    artifact.kind === 'code' ? 'code' : 'preview',
  );
  const [copied, setCopied] = useState(false);

  const activeVersionObj = useMemo(() => {
    return (
      artifact.versions.find((v) => v.version === artifact.currentVersion) ??
      artifact.versions[artifact.versions.length - 1]
    );
  }, [artifact]);

  const content = activeVersionObj?.content ?? '';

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
      return `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#ffffff;">${content}</body></html>`;
    }
    return content;
  }, [artifact.language, content]);

  const panelBody = (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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

      {/* Content Viewport */}
      <div className="min-h-0 flex-1 overflow-auto">
        {viewMode === 'preview' && artifact.kind === 'html' ? (
          <iframe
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
      <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2.5">
        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          {artifact.language || artifact.kind} · {content.length.toLocaleString('vi-VN')} ký tự
        </span>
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
