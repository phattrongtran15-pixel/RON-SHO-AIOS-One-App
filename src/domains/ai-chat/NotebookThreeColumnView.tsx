import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  CheckSquare,
  FilePlus2,
  FileText,
  Lock,
  Network,
  Plus,
  Presentation,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { createId, db } from '../../core/db';
import type { ArtifactItem, ChatMessage, SourceDoc } from '../../core/types';
import {
  resolveInlineCitations,
  searchSourcesDeterministic,
  type CitationJumpMatch,
} from '../../core/v5ConvergenceAuthority';
import { MarkdownRenderer } from './MarkdownRenderer';
import { FeatureExplainerButton } from '../../components/FeatureExplainerModal';

interface NotebookThreeColumnViewProps {
  projectId: string | null;
  projectName: string;
  sources: SourceDoc[];
  messages: ChatMessage[];
  artifacts: ArtifactItem[];
  strictSourcesOnly: boolean;
  isStreaming: boolean;
  streamingContent: string;
  onToggleStrict: (val: boolean) => void;
  onSendGroundedPrompt: (prompt: string) => void;
  onOpenArtifact: (artifactId: string) => void;
  onCloseNotebookMode: () => void;
  onNotify: (msg: string) => void;
}

export const NotebookThreeColumnView: React.FC<NotebookThreeColumnViewProps> = ({
  projectId,
  projectName,
  sources,
  messages,
  artifacts,
  strictSourcesOnly,
  isStreaming,
  streamingContent,
  onToggleStrict,
  onSendGroundedPrompt,
  onOpenArtifact,
  onCloseNotebookMode,
  onNotify,
}) => {
  const [promptInput, setPromptInput] = useState('');
  const [addingSource, setAddingSource] = useState(false);
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceContent, setNewSourceContent] = useState('');
  const [highlightedCitation, setHighlightedCitation] = useState<CitationJumpMatch | null>(null);
  const [localSearchQuery, setLocalSearchQuery] = useState('');

  const enabledSources = useMemo(() => sources.filter((s) => s.enabled), [sources]);
  const allSelected = sources.length > 0 && enabledSources.length === sources.length;
  const localSearchHits = useMemo(
    () => searchSourcesDeterministic(sources, localSearchQuery, 8),
    [sources, localSearchQuery],
  );

  const handleToggleAllSources = async () => {
    const nextVal = !allSelected;
    await Promise.all(sources.map((s) => db.sources.update(s.id, { enabled: nextVal })));
  };

  const handleToggleSource = async (src: SourceDoc) => {
    await db.sources.update(src.id, { enabled: !src.enabled });
  };

  const handleDeleteSource = async (src: SourceDoc) => {
    await db.sources.delete(src.id);
    if (highlightedCitation?.sourceId === src.id) setHighlightedCitation(null);
    onNotify(`Đã gỡ nguồn "${src.name}".`);
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSourceTitle.trim();
    const content = newSourceContent.trim();
    if (!name || !content) return;
    const item: SourceDoc = {
      id: createId('src'),
      projectId,
      name,
      fileType: 'markdown',
      content,
      enabled: true,
      charCount: content.length,
      createdAt: Date.now(),
    };
    await db.sources.put(item);
    setNewSourceTitle('');
    setNewSourceContent('');
    setAddingSource(false);
    onNotify(`Đã thêm nguồn "${name}" vào sổ ghi chú.`);
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const q = promptInput.trim();
    if (!q || isStreaming) return;
    setPromptInput('');
    onSendGroundedPrompt(q);
  };

  return (
    <div
      data-testid="notebook-3col-view"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Top Notebook Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{projectName || 'RON-SHO Notebook'}</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Chế độ Sổ ghi chú 3 cột · Trích dẫn [1] [2] nhảy thẳng tới nguồn gốc
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FeatureExplainerButton featureId="notebook_3col" compact />
          <button
            type="button"
            data-testid="notebook-strict-toggle"
            onClick={() => onToggleStrict(!strictSourcesOnly)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              strictSourcesOnly
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{strictSourcesOnly ? 'Strict Grounding: BẬT (Case 04)' : 'Strict Grounding: TẮT'}</span>
          </button>
          <button
            type="button"
            data-testid="notebook-close-3col-btn"
            onClick={onCloseNotebookMode}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Đóng Sổ 3 cột</span>
          </button>
        </div>
      </header>

      {/* 3-Column Body: Left Sources | Center Grounded Chat | Right Studio */}
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-y-auto lg:grid-cols-[270px_minmax(0,1fr)_280px] lg:divide-x lg:divide-y-0 lg:overflow-hidden">
        {/* COLUMN 1: NGUỒN (SOURCES) */}
        <section
          data-testid="notebook-col-sources"
          className="flex min-h-0 flex-col bg-[var(--bg-elevated)]/30"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Nguồn ({enabledSources.length}/{sources.length})
            </h2>
            <button
              type="button"
              data-testid="notebook-add-source-btn"
              onClick={() => setAddingSource((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Plus className="h-3 w-3" />
              <span>Thêm nguồn</span>
            </button>
          </div>

          {addingSource && (
            <form
              onSubmit={(e) => void handleCreateSource(e)}
              className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
            >
              <input
                type="text"
                data-testid="notebook-new-source-title"
                value={newSourceTitle}
                onChange={(e) => setNewSourceTitle(e.target.value)}
                placeholder="Tên tài liệu nguồn (VD: STD_01_ARCH.md)…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <textarea
                rows={3}
                data-testid="notebook-new-source-content"
                value={newSourceContent}
                onChange={(e) => setNewSourceContent(e.target.value)}
                placeholder="Dán nội dung nguồn cần khóa phạm vi trích dẫn…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-xs focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingSource(false)}
                  className="rounded-md px-2 py-1 text-[11px] text-[var(--text-muted)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  data-testid="notebook-save-source-btn"
                  disabled={!newSourceTitle.trim() || !newSourceContent.trim()}
                  className="rounded-md bg-[var(--btn-primary-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--btn-primary-fg)] disabled:opacity-40"
                >
                  Lưu nguồn
                </button>
              </div>
            </form>
          )}

          {sources.length > 0 && (
            <>
              <div className="border-b border-[var(--border-hairline)] px-3 py-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    data-testid="notebook-local-source-search"
                    value={localSearchQuery}
                    onChange={(e) => setLocalSearchQuery(e.target.value)}
                    placeholder="Tra cứu nguồn offline (Zero-AI)…"
                    className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-2.5 pl-8 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
                {localSearchQuery.trim() && (
                  <div
                    data-testid="notebook-local-search-results"
                    className="mt-1.5 max-h-32 space-y-1 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1.5 text-[11px]"
                  >
                    {localSearchHits.length === 0 ? (
                      <div className="px-1.5 py-1 text-[var(--text-muted)]">
                        Không thấy dòng khớp từ khóa “{localSearchQuery.trim()}”.
                      </div>
                    ) : (
                      localSearchHits.map((hit, idx) => (
                        <button
                          key={`${hit.sourceId}-${hit.lineNumber}-${idx}`}
                          type="button"
                          onClick={() => {
                            const enabledPos = enabledSources.findIndex((s) => s.id === hit.sourceId);
                            setHighlightedCitation({
                              citationIndex: enabledPos >= 0 ? enabledPos + 1 : 0,
                              sourceId: hit.sourceId,
                              sourceName: hit.sourceName,
                              excerpt: hit.excerpt,
                              matchLine: hit.lineNumber,
                            });
                          }}
                          className="w-full rounded-md px-2 py-1 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[var(--accent-primary)]">
                            <span className="truncate font-sans font-medium">{hit.sourceName}</span>
                            <span className="shrink-0">Dòng {hit.lineNumber}</span>
                          </div>
                          <div className="line-clamp-1 text-[10.5px] text-[var(--text-secondary)]">
                            {hit.excerpt}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-2 text-[11px] text-[var(--text-muted)]">
                <span>Chọn tất cả nguồn</span>
                <button
                  type="button"
                  onClick={() => void handleToggleAllSources()}
                  className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {allSelected ? (
                    <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </>
          )}

          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
            {sources.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-hairline)] p-3 text-xs text-[var(--text-muted)]">
                Chưa có nguồn tài liệu nào. Bấm “+ Thêm nguồn” để khóa phạm vi trả lời theo tài liệu thật.
              </p>
            ) : (
              sources.map((src, idx) => {
                const isCited = highlightedCitation?.sourceId === src.id;
                const enabledIdx = enabledSources.findIndex((s) => s.id === src.id);
                return (
                  <div
                    key={src.id}
                    data-testid={`notebook-source-item-${src.id}`}
                    className={`rounded-xl border p-2.5 text-xs transition-colors ${
                      isCited
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleSource(src)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        {src.enabled ? (
                          <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                        ) : (
                          <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {enabledIdx >= 0 && (
                              <span className="rounded bg-[var(--bg-elevated)] px-1 font-mono text-[10px] text-[var(--accent-primary)]">
                                [{enabledIdx + 1}]
                              </span>
                            )}
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {src.name}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                            {src.content.slice(0, 120)}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSource(src)}
                        aria-label={`Xóa nguồn ${src.name}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    {isCited && highlightedCitation && (
                      <div
                        data-testid="notebook-cited-excerpt-box"
                        className="mt-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)] p-2 text-[11px] text-[var(--text-primary)]"
                      >
                        <div className="font-mono text-[10px] text-[var(--accent-primary)]">
                          Trích dẫn [{highlightedCitation.citationIndex}] · Dòng {highlightedCitation.matchLine}
                        </div>
                        <p className="mt-1 leading-relaxed">{highlightedCitation.excerpt}</p>
                      </div>
                    )}
                    <span className="sr-only">Nguồn #{idx + 1}</span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* COLUMN 2: GROUNDED CHAT + CLICKABLE [1] [2] CITATIONS */}
        <section
          data-testid="notebook-col-chat"
          className="flex min-h-0 flex-col bg-[var(--bg-canvas)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-2 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                {strictSourcesOnly
                  ? `Đã cắt ngữ cảnh nền, lịch sử cũ & Web — chỉ trả lời từ ${enabledSources.length} nguồn`
                  : `Đang gắn ${enabledSources.length} nguồn tham chiếu`}
              </span>
            </span>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.length === 0 && !isStreaming ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Sparkles className="h-7 w-7 text-[var(--accent-primary)] opacity-80" />
                <p className="mt-2.5 text-sm font-medium">Đặt câu hỏi dựa trên nguồn đã chọn</p>
                <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
                  Bật Strict Grounding (Case 04) để cắt sạch ngữ cảnh nền; mọi câu trả lời có thẻ [1], [2] để bấm nhảy về đoạn trích gốc.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const citations =
                  msg.role === 'assistant' ? resolveInlineCitations(msg.content, sources) : [];
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={
                        msg.role === 'user'
                          ? 'max-w-[85%] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs'
                          : 'w-full text-xs'
                      }
                    >
                      {msg.role === 'user' ? (
                        msg.content
                      ) : (
                        <div className="ron-markdown">
                          <MarkdownRenderer content={msg.content} />
                        </div>
                      )}
                    </div>
                    {citations.length > 0 && (
                      <div
                        data-testid={`notebook-citations-${msg.id}`}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {citations.map((c) => (
                          <button
                            key={`${msg.id}-${c.citationIndex}`}
                            type="button"
                            data-testid={`notebook-citation-chip-${c.citationIndex}`}
                            onClick={() => setHighlightedCitation(c)}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/10 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20"
                          >
                            <span>[{c.citationIndex}]</span>
                            <span className="max-w-[140px] truncate font-sans">{c.sourceName}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isStreaming && streamingContent && (
              <div className="ron-markdown text-xs">
                <MarkdownRenderer content={streamingContent} />
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmitChat}
            className="flex shrink-0 items-center gap-2 border-t border-[var(--border-hairline)] p-3"
          >
            <input
              type="text"
              data-testid="notebook-chat-input"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder={`Đặt câu hỏi từ ${enabledSources.length} nguồn đã chọn…`}
              className="h-10 min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="notebook-chat-send-btn"
              disabled={!promptInput.trim() || isStreaming}
              aria-label="Gửi câu hỏi sổ ghi chú"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* COLUMN 3: STUDIO & ARTIFACTS */}
        <section
          data-testid="notebook-col-studio"
          className="flex min-h-0 flex-col bg-[var(--bg-elevated)]/30"
        >
          <div className="border-b border-[var(--border-hairline)] px-3.5 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Studio &amp; Artifacts ({artifacts.length})
            </h2>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {/* Quick Studio Generators matching Gemini Notebook */}
            <div className="grid grid-cols-2 gap-1.5">
              {[
                {
                  label: 'Báo cáo tổng hợp',
                  icon: <FilePlus2 className="h-3.5 w-3.5 text-emerald-400" />,
                  prompt: 'Tạo báo cáo tổng hợp đầy đủ kèm trích dẫn [1], [2] từ các nguồn đã chọn.',
                },
                {
                  label: 'Bản đồ tư duy',
                  icon: <Network className="h-3.5 w-3.5 text-sky-400" />,
                  prompt: 'Vẽ sơ đồ Mermaid mindmap tóm tắt cấu trúc các tài liệu nguồn đã chọn.',
                },
                {
                  label: 'Bản trình bày',
                  icon: <Presentation className="h-3.5 w-3.5 text-amber-400" />,
                  prompt: 'Lập dàn ý Slide Deck 5 trang (phân tách bằng ---) dựa trên các nguồn đã chọn.',
                },
                {
                  label: 'Soát rủi ro GP-07',
                  icon: <FileText className="h-3.5 w-3.5 text-rose-400" />,
                  prompt: 'Kiểm tra các điểm mâu thuẫn hoặc lỗ hổng giữa các nguồn đã chọn theo chuẩn GP-07.',
                },
              ].map((card) => {
                const blockedByStrictEmpty = strictSourcesOnly && enabledSources.length === 0;
                const disabled = isStreaming || blockedByStrictEmpty;
                return (
                  <button
                    key={card.label}
                    type="button"
                    data-testid={`notebook-studio-btn-${card.label}`}
                    disabled={disabled}
                    title={
                      blockedByStrictEmpty
                        ? 'Bật ít nhất 1 nguồn ở cột trái trước khi tạo Studio khi Strict Grounding đang BẬT'
                        : card.label
                    }
                    onClick={() => {
                      if (disabled) {
                        if (blockedByStrictEmpty) {
                          onNotify('Strict Grounding đang BẬT: cần chọn ít nhất 1 nguồn ở cột Nguồn.');
                        }
                        return;
                      }
                      onSendGroundedPrompt(card.prompt);
                    }}
                    className="flex flex-col items-start gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {card.icon}
                    <span>{card.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Sản phẩm đầu ra đã tạo
              </div>
              {artifacts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Chưa có Artifact nào. Chọn 1 nút Studio phía trên để sinh báo cáo/sơ đồ.
                </p>
              ) : (
                artifacts.slice(0, 12).map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => onOpenArtifact(art.id)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                        <Box className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                        <span className="truncate">{art.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        v{art.currentVersion}
                      </span>
                    </div>
                    {art.staleNeedsRecheck && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-400">
                        <AlertTriangle className="h-3 w-3" />
                        <span>STALE_NEEDS_RECHECK</span>
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
