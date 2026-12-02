export interface RepoFileNode {
  path: string;
  folder: string;
  language: 'ts' | 'tsx' | 'json' | 'md' | 'css';
  lines: number;
  imports: string[];
  content: string;
}

export interface MultiFileDiffItem {
  id: string;
  path: string;
  beforeContent: string;
  afterContent: string;
  decision: 'pending' | 'accepted' | 'reverted';
}

export interface ParsedRunnerError {
  file: string;
  line: number;
  col?: number;
  code?: string;
  message: string;
}

export interface GitCommitSummary {
  hash: string;
  message: string;
  author: string;
  branch: string;
  timeAgo: string;
}

export interface CodingRepoSnapshot {
  repoName: string;
  branch: string;
  worktrees: string[];
  dirtyFiles: Array<{ path: string; status: 'M' | 'A' | 'D' | '??' }>;
  commits: GitCommitSummary[];
  files: RepoFileNode[];
  diffs: MultiFileDiffItem[];
}

export function parseTestRunnerErrors(outputText: string): ParsedRunnerError[] {
  const lines = (outputText || '').split(/\r?\n/);
  const parsed: ParsedRunnerError[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    // TypeScript format: src/foo.ts(12,5): error TS2322: Type 'string' is not assignable...
    const tsMatch = /^([^\s(]+)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.+)$/.exec(line);
    if (tsMatch) {
      parsed.push({
        file: tsMatch[1],
        line: Number(tsMatch[2]),
        col: Number(tsMatch[3]),
        code: tsMatch[4],
        message: tsMatch[5].trim(),
      });
      continue;
    }

    // Colon format: src/foo.ts:45:10 - error TS2304: Cannot find name...
    const colonMatch = /^([^\s:]+\.[a-z]+):(\d+):(\d+)\s*[-:]?\s*(?:error\s+(TS\d+)?:?\s*)?(.+)$/i.exec(line);
    if (colonMatch && /error|fail|cannot|expected|not assignable/i.test(line)) {
      parsed.push({
        file: colonMatch[1],
        line: Number(colonMatch[2]),
        col: Number(colonMatch[3]),
        code: colonMatch[4],
        message: colonMatch[5].trim(),
      });
      continue;
    }

    // Node test / generic failure line
    const failMatch = /^(?:✖|not ok \d+\s*-\s*|FAIL\s+)(.+)$/.exec(line);
    if (failMatch) {
      parsed.push({
        file: 'test-runner',
        line: 1,
        code: 'TEST_FAIL',
        message: failMatch[1].trim(),
      });
    }
  }

  return parsed;
}

export function buildAutoFixPrompt(
  errors: ParsedRunnerError[],
  selectedPaths: string[],
): string {
  const errSummary =
    errors.length > 0
      ? errors
          .slice(0, 10)
          .map(
            (e, i) =>
              `${i + 1}. ${e.file}:${e.line}${e.col ? `:${e.col}` : ''}${e.code ? ` [${e.code}]` : ''} — ${e.message}`,
          )
          .join('\n')
      : '(Chưa có lỗi tự động bắt được — hãy rà soát mã nguồn & chạy lại kiểm thử.)';

  const contextList =
    selectedPaths.length > 0 ? selectedPaths.join(', ') : '(Chưa chọn tệp ngữ cảnh cụ thể)';

  return [
    'AI Auto-Fix Loop — Phân tích nguyên nhân gốc & đề xuất bản vá tối giản:',
    `\nDanh sách lỗi bắt được (${errors.length}):`,
    errSummary,
    `\nPhạm vi tệp Repo Context Map: ${contextList}`,
    '\nYêu cầu: (1) Xác định nguyên nhân gốc theo luật GDPL, (2) Đề xuất patch từng tệp, (3) Nêu lệnh kiểm chứng máy sau khi vá.',
  ].join('\n');
}

export function computeRepoDependencyGraph(
  files: RepoFileNode[],
  selectedPaths: string[],
): {
  edges: Array<{ from: string; to: string }>;
  selectedFilesCount: number;
  estimatedTokens: number;
} {
  const known = new Set(files.map((f) => f.path));
  const edges: Array<{ from: string; to: string }> = [];

  for (const f of files) {
    for (const imp of f.imports) {
      if (known.has(imp)) {
        edges.push({ from: f.path, to: imp });
      }
    }
  }

  const selectedSet = new Set(selectedPaths);
  const chosen = files.filter((f) => selectedSet.has(f.path));
  const totalChars = chosen.reduce((acc, f) => acc + f.content.length, 0);

  return {
    edges,
    selectedFilesCount: chosen.length,
    estimatedTokens: Math.ceil(totalChars / 3.8),
  };
}

export function computeMultiFileDiffStats(diffs: MultiFileDiffItem[]): {
  totalFiles: number;
  accepted: number;
  reverted: number;
  pending: number;
  addedLines: number;
  removedLines: number;
} {
  let addedLines = 0;
  let removedLines = 0;
  let accepted = 0;
  let reverted = 0;
  let pending = 0;

  for (const item of diffs) {
    if (item.decision === 'accepted') accepted += 1;
    else if (item.decision === 'reverted') reverted += 1;
    else pending += 1;

    const beforeSet = new Set(item.beforeContent.split('\n'));
    const afterSet = new Set(item.afterContent.split('\n'));
    for (const line of item.afterContent.split('\n')) {
      if (!beforeSet.has(line)) addedLines += 1;
    }
    for (const line of item.beforeContent.split('\n')) {
      if (!afterSet.has(line)) removedLines += 1;
    }
  }

  return {
    totalFiles: diffs.length,
    accepted,
    reverted,
    pending,
    addedLines,
    removedLines,
  };
}

export function createStarterCodingRepoSnapshot(): CodingRepoSnapshot {
  return {
    repoName: 'RON-SHO-AIOS-One-App',
    branch: 'main',
    worktrees: ['main (primary)', 'wt/v5-2-coding-workbench'],
    dirtyFiles: [
      { path: 'src/core/multiAgentA2A.ts', status: 'A' },
      { path: 'src/core/masterInstructions.ts', status: 'A' },
      { path: 'src/domains/ai-chat/LocalAgent.tsx', status: 'M' },
    ],
    commits: [
      {
        hash: '97fbb95',
        message: 'feat(v5): unified AgentOS, Security Governance V5 & 131 tests PASS',
        author: 'Ron',
        branch: 'main',
        timeAgo: '2 giờ trước',
      },
      {
        hash: '3e6204a',
        message: 'feat(v4): Local PC Agent, BotRooms & 5-group resizable Sidebar',
        author: 'Ron',
        branch: 'main',
        timeAgo: '1 ngày trước',
      },
    ],
    files: [
      {
        path: 'src/core/masterInstructions.ts',
        folder: 'src/core',
        language: 'ts',
        lines: 182,
        imports: ['src/core/appManifest.ts'],
        content: `export function buildMasterInstructionsBlock(config: MasterInstructionsConfig): string {\n  if (!config.enabled) return '';\n  // Compiles Owner Profile + RON-SHO.md + Personality Style\n  return compileActiveBlocks(config);\n}`,
      },
      {
        path: 'src/core/multiAgentA2A.ts',
        folder: 'src/core',
        language: 'ts',
        lines: 298,
        imports: [],
        content: `export function validateCrossVerifySeparation(builderId: string, verifierId: string) {\n  if (builderId === verifierId) {\n    return { ok: false, error: 'GP-07: Builder != Verifier' };\n  }\n  return { ok: true };\n}`,
      },
      {
        path: 'src/core/genAutomationLedger.ts',
        folder: 'src/core',
        language: 'ts',
        lines: 422,
        imports: ['src/core/experienceSkillTree.ts'],
        content: `export function runGdplMachineCheck(inputText: string, patterns: GdplPattern[]) {\n  // Scans commands and configs against GP-02, GP-04, GP-07, GP-09\n  return evaluatePatterns(inputText, patterns);\n}`,
      },
      {
        path: 'src/core/experienceSkillTree.ts',
        folder: 'src/core',
        language: 'ts',
        lines: 520,
        imports: [],
        content: `export function evaluateSkillNodeLevel(node: SkillTreeNode, ledger: ExperienceLedgerEntry[]) {\n  // Computes L1..L5 autonomy progression from verified SHA-256 Win/Fail evidence\n  return computeAutonomyProgression(node, ledger);\n}`,
      },
      {
        path: 'src/core/appManifest.ts',
        folder: 'src/core',
        language: 'ts',
        lines: 335,
        imports: [],
        content: `export function buildAppArchitectureManifest(runtime = {}) {\n  return { appName: 'RON-SHO AIOS One-App', version: '5.2.0-v5-ultimate' };\n}`,
      },
      {
        path: 'src/domains/ai-chat/LocalAgent.tsx',
        folder: 'src/domains/ai-chat',
        language: 'tsx',
        lines: 1120,
        imports: [
          'src/core/multiAgentA2A.ts',
          'src/core/genAutomationLedger.ts',
          'src/core/experienceSkillTree.ts',
        ],
        content: `// Local PC Agent Command Center: Sandbox/Approval knobs + Pro Coding Workbench + A2A Swarm\nexport const LocalAgent = (props: LocalAgentProps) => {\n  return <CommandCenterLayout {...props} />;\n};`,
      },
    ],
    diffs: [
      {
        id: 'diff_a2a_guard',
        path: 'src/core/multiAgentA2A.ts',
        beforeContent: `export function verifyPlan(builder: string, verifier: string) {\n  return true;\n}`,
        afterContent: `export function verifyPlan(builder: string, verifier: string) {\n  if (builder === verifier) {\n    throw new Error('GP-07 Violation: Builder must not equal Verifier');\n  }\n  return true;\n}`,
        decision: 'pending',
      },
      {
        id: 'diff_gdpl_exec',
        path: 'src/domains/ai-chat/LocalAgent.tsx',
        beforeContent: `const evalRes = evaluateLocalCommandPolicy(cmd, sandbox, policy);`,
        afterContent: `const gdplCheck = runGdplMachineCheck(cmd, gdplPatterns);\nif (gdplCheck.blocked) return handleGdplBlock(gdplCheck);\nconst evalRes = evaluateLocalCommandPolicy(cmd, sandbox, policy);`,
        decision: 'pending',
      },
    ],
  };
}
