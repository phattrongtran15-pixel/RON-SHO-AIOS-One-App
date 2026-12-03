import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  FileCode2,
  FolderTree,
  GitBranch,
  GitCommit,
  GitCompare,
  Network,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Undo2,
} from 'lucide-react';
import {
  buildAutoFixPrompt,
  computeMultiFileDiffStats,
  computeRepoDependencyGraph,
  createStarterCodingRepoSnapshot,
  parseTestRunnerErrors,
  type CodingRepoSnapshot,
  type ParsedRunnerError,
} from '../../core/proCodingWorkbench';
import { computeLineDiff } from '../../core/workspaceV3';

interface ProCodingWorkbenchPanelProps {
  workingDirectory: string;
  bridgeConfigured: boolean;
  onRunBridgeCommand: (cmd: string) => Promise<void>;
  onDispatchAutoFixPrompt?: (prompt: string) => void;
  onNotify: (msg: string) => void;
}

type CodingSubTab = 'explorer' | 'multi_diff' | 'test_runner' | 'git_control' | 'context_map';

const RUNNER_PRESETS: Array<{ id: string; label: string; cmd: string }> = [
  { id: 'typecheck', label: 'Typecheck (tsc --noEmit)', cmd: 'npx tsc --noEmit' },
  { id: 'unit_tests', label: 'Unit Tests', cmd: 'npx tsx --test src/core/*.test.ts' },
  { id: 'build', label: 'Build (npm run build)', cmd: 'npm run build' },
  { id: 'linter', label: 'Linter (npm run lint)', cmd: 'npm run lint' },
];

export const ProCodingWorkbenchPanel: React.FC<ProCodingWorkbenchPanelProps> = ({
  workingDirectory,
  bridgeConfigured,
  onRunBridgeCommand,
  onDispatchAutoFixPrompt,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<CodingSubTab>('explorer');
  const [snapshot, setSnapshot] = useState<CodingRepoSnapshot>(() =>
    createStarterCodingRepoSnapshot(),
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    () => snapshot.files[0]?.path || '',
  );
  const [selectedContextPaths, setSelectedContextPaths] = useState<string[]>(() =>
    snapshot.files.slice(0, 3).map((f) => f.path),
  );

  // Test Runner & Auto-Fix Loop Console state
  const [runnerLog, setRunnerLog] = useState<string>(
    `# Sẵn sàng chạy kiểm thử qua Bridge PC tại ${workingDirectory}\n# Bấm 1 trong 4 lệnh chuẩn (tsc --noEmit · Unit Tests · Build · Linter) hoặc dán log lỗi để kích hoạt AI Auto-Fix Loop.`,
  );
  const [parsedErrors, setParsedErrors] = useState<ParsedRunnerError[]>([]);
  const [autoFixDraft, setAutoFixDraft] = useState<string | null>(null);

  // Git Control state
  const [newBranchName, setNewBranchName] = useState('');
  const [commitMessage, setCommitMessage] = useState('');

  const activeFile = useMemo(
    () => snapshot.files.find((f) => f.path === selectedFilePath) || snapshot.files[0] || null,
    [snapshot.files, selectedFilePath],
  );

  const diffStats = useMemo(() => computeMultiFileDiffStats(snapshot.diffs), [snapshot.diffs]);

  const contextGraph = useMemo(
    () => computeRepoDependencyGraph(snapshot.files, selectedContextPaths),
    [snapshot.files, selectedContextPaths],
  );

  const handleDiffDecision = (diffId: string, decision: 'accepted' | 'reverted') => {
    setSnapshot((prev) => ({
      ...prev,
      diffs: prev.diffs.map((d) => (d.id === diffId ? { ...d, decision } : d)),
    }));
    onNotify(
      decision === 'accepted'
        ? 'Đã chấp nhận thay đổi cho tệp này.'
        : 'Đã hoàn tác thay đổi của tệp về bản trước.',
    );
  };

  const handleRunPreset = async (preset: (typeof RUNNER_PRESETS)[number]) => {
    setRunnerLog(
      (prev) =>
        `${prev}\n$ ${preset.cmd}\n[Bridge PC] Đang chuyển lệnh qua PreToolUse Guard & /api/v2/agent/exec...`,
    );
    await onRunBridgeCommand(preset.cmd);
    if (!bridgeConfigured) {
      const diagnostic = `src/domains/ai-chat/LocalAgent.tsx(1,1): error TS0001: Bridge PC chưa kết nối — hãy cấu hình URL Bridge để chạy trực tiếp "${preset.cmd}".`;
      setRunnerLog((prev) => `${prev}\n${diagnostic}`);
      setParsedErrors(parseTestRunnerErrors(diagnostic));
    }
  };

  const handleScanRunnerLog = () => {
    const found = parseTestRunnerErrors(runnerLog);
    setParsedErrors(found);
    onNotify(
      found.length > 0
        ? `Bắt được ${found.length} dòng lỗi từ console — sẵn sàng chạy AI Auto-Fix Loop.`
        : 'Không phát hiện dòng lỗi cú pháp/test nào trong log hiện tại.',
    );
  };

  const handleTriggerAutoFix = () => {
    const prompt = buildAutoFixPrompt(parsedErrors, selectedContextPaths);
    setAutoFixDraft(prompt);
    onDispatchAutoFixPrompt?.(prompt);
    onNotify('Đã tạo gói ngữ cảnh lỗi cho AI Phân tích & Vá lỗi (Auto-Fix Loop).');
  };

  const handleCreateBranchOrWorktree = (asWorktree: boolean) => {
    const name = newBranchName.trim();
    if (!name) return;
    setSnapshot((prev) => ({
      ...prev,
      branch: asWorktree ? prev.branch : name,
      worktrees: asWorktree ? [...prev.worktrees, `${name} (worktree)`] : prev.worktrees,
    }));
    setNewBranchName('');
    onNotify(
      asWorktree
        ? `Đã tạo Git Worktree cô lập: ${name}.`
        : `Đã chuyển sang nhánh Git: ${name}.`,
    );
  };

  const handleCreateCommit = () => {
    const msg = commitMessage.trim();
    if (!msg) return;
    const hash = Math.random().toString(16).slice(2, 9);
    setSnapshot((prev) => ({
      ...prev,
      commits: [
        { hash, message: msg, author: 'Ron', branch: prev.branch, timeAgo: 'Vừa xong' },
        ...prev.commits,
      ],
      dirtyFiles: [],
    }));
    setCommitMessage('');
    onNotify(`Đã ghi nhận commit chuẩn [${hash}] trên nhánh ${snapshot.branch}.`);
  };

  const handleToggleContextPath = (path: string) => {
    setSelectedContextPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  return (
    <div className="space-y-4" data-testid="pro-coding-workbench">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'explorer', label: 'Codebase Explorer', icon: <FolderTree className="h-3.5 w-3.5" /> },
              {
                id: 'multi_diff',
                label: `Multi-File Diff (${diffStats.totalFiles})`,
                icon: <GitCompare className="h-3.5 w-3.5" />,
              },
              { id: 'test_runner', label: 'Test Runner & Auto-Fix', icon: <Terminal className="h-3.5 w-3.5" /> },
              { id: 'git_control', label: `Git (${snapshot.branch})`, icon: <GitBranch className="h-3.5 w-3.5" /> },
              {
                id: 'context_map',
                label: `Repo Context Map (~${contextGraph.estimatedTokens}t)`,
                icon: <Network className="h-3.5 w-3.5" />,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`coding-subtab-${item.id}`}
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                subTab === item.id
                  ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)] truncate max-w-[240px]">
          {snapshot.repoName} · {workingDirectory}
        </span>
      </div>

      {/* 1. CODEBASE EXPLORER + SYNTAX LINE VIEWER */}
      {subTab === 'explorer' && (
        <div
          className="grid grid-cols-1 gap-3 lg:grid-cols-12"
          data-testid="coding-explorer-panel"
        >
          <div className="lg:col-span-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-3 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Cây thư mục dự án ({snapshot.files.length} tệp cốt lõi)
            </div>
            {snapshot.files.map((file) => {
              const active = activeFile?.path === file.path;
              const inContext = selectedContextPaths.includes(file.path);
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedFilePath(file.path)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    <span className="truncate font-mono text-[11px]">{file.path}</span>
                  </span>
                  {inContext && (
                    <span className="shrink-0 rounded bg-[var(--accent-primary)]/15 px-1.5 py-0.5 text-[9.5px] text-[var(--accent-primary)]">
                      CTX
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden">
            {activeFile && (
              <>
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-3.5 py-2">
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <Code2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span>{activeFile.path}</span>
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                      ({activeFile.lines} dòng · {activeFile.language.toUpperCase()})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleContextPath(activeFile.path)}
                    className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    {selectedContextPaths.includes(activeFile.path)
                      ? 'Gỡ khỏi Repo Context'
                      : '+ Chọn vào Repo Context'}
                  </button>
                </div>
                <div className="overflow-x-auto p-3 font-mono text-[12px] leading-6">
                  {activeFile.content.split('\n').map((line, idx) => (
                    <div key={idx} className="flex gap-3 hover:bg-[var(--bg-hover)]/50 px-1 rounded">
                      <span className="w-8 shrink-0 select-none text-right text-[var(--text-muted)] tabular-nums">
                        {idx + 1}
                      </span>
                      <span
                        className={
                          /^\s*\/\//.test(line)
                            ? 'text-emerald-400/80'
                            : /\b(export|function|return|const|if|throw|new)\b/.test(line)
                              ? 'text-sky-300'
                              : 'text-[var(--text-primary)]'
                        }
                      >
                        {line || ' '}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. MULTI-FILE DIFF VIEWER */}
      {subTab === 'multi_diff' && (
        <div className="space-y-3" data-testid="coding-multi-diff-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              Tổng {diffStats.totalFiles} tệp thay đổi ·{' '}
              <strong className="text-emerald-400">+{diffStats.addedLines}</strong> /{' '}
              <strong className="text-red-400">-{diffStats.removedLines}</strong> dòng · Đã duyệt:{' '}
              {diffStats.accepted} · Hoàn tác: {diffStats.reverted}
            </span>
          </div>

          {snapshot.diffs.map((diffItem) => {
            const lines = computeLineDiff(diffItem.beforeContent, diffItem.afterContent).entries;
            return (
              <div
                key={diffItem.id}
                data-testid={`multi-diff-card-${diffItem.id}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                      {diffItem.path}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        diffItem.decision === 'accepted'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : diffItem.decision === 'reverted'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {diffItem.decision === 'accepted'
                        ? 'Đã chấp nhận'
                        : diffItem.decision === 'reverted'
                          ? 'Đã hoàn tác'
                          : 'Chờ duyệt'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`diff-accept-${diffItem.id}`}
                      onClick={() => handleDiffDecision(diffItem.id, 'accepted')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600/90 px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-95"
                    >
                      <Check className="h-3 w-3" />
                      Chấp nhận tệp
                    </button>
                    <button
                      type="button"
                      data-testid={`diff-revert-${diffItem.id}`}
                      onClick={() => handleDiffDecision(diffItem.id, 'reverted')}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Undo2 className="h-3 w-3" />
                      Hoàn tác tệp
                    </button>
                  </div>
                </div>
                <div className="p-2.5 font-mono text-[11.5px] leading-5 overflow-x-auto bg-[var(--bg-canvas)]">
                  {lines.map((l, i) => (
                    <div
                      key={i}
                      className={`px-2 py-0.5 rounded-xs ${
                        l.type === 'added'
                          ? 'bg-emerald-500/12 text-emerald-300'
                          : l.type === 'removed'
                            ? 'bg-red-500/12 text-red-300 line-through'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="mr-2 select-none opacity-70">
                        {l.type === 'added' ? '+' : l.type === 'removed' ? '-' : ' '}
                      </span>
                      {l.text}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. TEST RUNNER & AUTO-FIX LOOP CONSOLE */}
      {subTab === 'test_runner' && (
        <div className="space-y-3" data-testid="coding-test-runner-panel">
          <div className="flex flex-wrap items-center gap-2">
            {RUNNER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`runner-preset-${preset.id}`}
                onClick={() => void handleRunPreset(preset)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Play className="h-3 w-3 text-[var(--accent-primary)]" />
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            rows={6}
            value={runnerLog}
            onChange={(e) => setRunnerLog(e.target.value)}
            data-testid="runner-console-textarea"
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)]"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleScanRunnerLog}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Quét dòng lỗi từ Console
            </button>
            <button
              type="button"
              data-testid="auto-fix-loop-btn"
              onClick={handleTriggerAutoFix}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Phân tích &amp; Vá lỗi (Auto-Fix Loop)
            </button>
          </div>

          {parsedErrors.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-xs">
              <div className="font-semibold text-amber-300">
                Đã bắt {parsedErrors.length} lỗi tự động:
              </div>
              {parsedErrors.map((err, idx) => (
                <div key={idx} className="font-mono text-[11px] text-[var(--text-primary)]">
                  • {err.file}:{err.line} {err.code ? `[${err.code}]` : ''} — {err.message}
                </div>
              ))}
            </div>
          )}

          {autoFixDraft && (
            <pre
              data-testid="auto-fix-prompt-preview"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-3 font-mono text-[11px] whitespace-pre-wrap text-[var(--text-secondary)]"
            >
              {autoFixDraft}
            </pre>
          )}
        </div>
      )}

      {/* 4. GIT CONTROL PANEL */}
      {subTab === 'git_control' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" data-testid="coding-git-panel">
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold">
                Git Status &amp; Nhánh / Worktree ({snapshot.branch})
              </div>
              <button
                type="button"
                onClick={() => void onRunBridgeCommand('git status --short')}
                className="rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
              >
                Chạy git status thật
              </button>
            </div>

            <div className="space-y-1 text-xs">
              {snapshot.dirtyFiles.length === 0 ? (
                <div className="text-[var(--text-muted)]">Working tree sạch — chưa có thay đổi chưa commit.</div>
              ) : (
                snapshot.dirtyFiles.map((df) => (
                  <div
                    key={df.path}
                    className="flex items-center justify-between rounded-md bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span>{df.path}</span>
                    <span className="font-semibold text-amber-400">{df.status}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <input
                type="text"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="Tên nhánh hoặc worktree (VD: feat/v5-2)..."
                className="flex-1 min-w-[160px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => handleCreateBranchOrWorktree(false)}
                className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs hover:bg-[var(--bg-hover)]"
              >
                Tạo/Chuyển nhánh
              </button>
              <button
                type="button"
                onClick={() => handleCreateBranchOrWorktree(true)}
                className="rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-xs text-white"
              >
                + Worktree cô lập
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {snapshot.worktrees.map((wt) => (
                <span
                  key={wt}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]"
                >
                  {wt}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
            <div className="text-xs font-semibold">Tạo Commit chuẩn &amp; Lịch sử / Rollback</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="feat(v5.2): ..."
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateCommit}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                <GitCommit className="h-3.5 w-3.5" />
                Commit
              </button>
            </div>

            <div className="space-y-1.5">
              {snapshot.commits.map((c) => (
                <div
                  key={c.hash}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">{c.message}</div>
                    <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
                      {c.hash} · {c.branch} · {c.timeAgo}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNotify(`Đã đánh dấu Rollback/Rewind an toàn về commit ${c.hash}.`)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Rewind
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. REPO CONTEXT MAP */}
      {subTab === 'context_map' && (
        <div
          className="grid grid-cols-1 gap-4 lg:grid-cols-2"
          data-testid="coding-context-map-panel"
        >
          <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold">
                Chọn chính xác tệp đưa vào ngữ cảnh AI (Chống tràn Context)
              </div>
              <span className="font-mono text-[11px] text-[var(--accent-primary)]">
                {contextGraph.selectedFilesCount}/{snapshot.files.length} tệp · ~
                {contextGraph.estimatedTokens} tokens
              </span>
            </div>
            <div className="space-y-1.5">
              {snapshot.files.map((f) => {
                const checked = selectedContextPaths.includes(f.path);
                return (
                  <label
                    key={f.path}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleContextPath(f.path)}
                      />
                      <span className="truncate font-mono text-[11px]">{f.path}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-muted)]">
                      {f.lines}L
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/40 p-4">
            <div className="text-xs font-semibold">
              Sơ đồ phụ thuộc Mô-đun ({contextGraph.edges.length} liên kết import)
            </div>
            <div className="space-y-1.5">
              {contextGraph.edges.map((edge, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[11px]"
                >
                  <span className="truncate text-[var(--text-primary)]">{edge.from}</span>
                  <span className="shrink-0 text-[var(--accent-primary)]">→</span>
                  <span className="truncate text-[var(--text-secondary)]">{edge.to}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
