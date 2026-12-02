import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoFixPrompt,
  computeMultiFileDiffStats,
  computeRepoDependencyGraph,
  createStarterCodingRepoSnapshot,
  parseTestRunnerErrors,
} from './proCodingWorkbench';

test('parseTestRunnerErrors extracts tsc and node:test failures accurately', () => {
  const sample = [
    "src/App.tsx(142,10): error TS2322: Type 'number' is not assignable to type 'string'.",
    '✖ multiAgentA2A enforces GP-07 separation',
  ].join('\n');
  const errors = parseTestRunnerErrors(sample);
  assert.equal(errors.length, 2);
  assert.equal(errors[0].file, 'src/App.tsx');
  assert.equal(errors[0].line, 142);
  assert.equal(errors[0].code, 'TS2322');
  assert.equal(errors[1].code, 'TEST_FAIL');

  const prompt = buildAutoFixPrompt(errors, ['src/App.tsx']);
  assert.match(prompt, /TS2322/);
  assert.match(prompt, /src\/App\.tsx/);
});

test('computeRepoDependencyGraph and computeMultiFileDiffStats compute edges and line deltas', () => {
  const snap = createStarterCodingRepoSnapshot();
  const graph = computeRepoDependencyGraph(snap.files, [
    'src/core/multiAgentA2A.ts',
    'src/domains/ai-chat/LocalAgent.tsx',
  ]);
  assert.ok(graph.edges.length >= 3);
  assert.equal(graph.selectedFilesCount, 2);
  assert.ok(graph.estimatedTokens > 0);

  const stats = computeMultiFileDiffStats(snap.diffs);
  assert.equal(stats.totalFiles, 2);
  assert.equal(stats.pending, 2);
  assert.ok(stats.addedLines > 0);
});
