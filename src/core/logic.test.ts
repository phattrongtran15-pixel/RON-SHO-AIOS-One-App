import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendContentToPage,
  buildSystemInstruction,
  derivePageTitleFromContent,
  deriveSessionTitle,
  extractArtifactsFromMarkdown,
  filterSlashCommands,
  findDuplicateEmptySessionIds,
  findReusableEmptySession,
  formatViTime,
  groupSessionsByDate,
  parseFollowUpsFromReply,
  replacePageContent,
  resolvePipelineTemplate,
  searchCommandPalette,
  toggleChecklistItemInMarkdown,
} from './logic';
import type {
  AiRole,
  ContextBlock,
  Project,
  Session,
  SlashCommand,
  SourceDoc,
  WorkspacePage,
} from './types';

function makeSession(overrides: Partial<Session>): Session {
  return {
    id: overrides.id ?? 's-1',
    title: overrides.title ?? 'Cuộc trò chuyện mới',
    projectId: overrides.projectId ?? null,
    pinned: overrides.pinned ?? false,
    messages: overrides.messages ?? [],
    draft: overrides.draft ?? '',
    model: overrides.model ?? 'gemini-2.5-flash',
    roleId: overrides.roleId ?? null,
    webSearchEnabled: overrides.webSearchEnabled ?? false,
    strictSourcesOnly: overrides.strictSourcesOnly ?? false,
    activeContextIds: overrides.activeContextIds ?? [],
    createdAt: overrides.createdAt ?? 1000,
    updatedAt: overrides.updatedAt ?? 1000,
  };
}

function makePage(overrides: Partial<WorkspacePage> = {}): WorkspacePage {
  return {
    id: overrides.id ?? 'page_1',
    projectId: overrides.projectId ?? 'proj_ops_dec',
    title: overrides.title ?? 'Kế hoạch Tháng 12',
    content: overrides.content ?? '# Mục tiêu\n- [ ] Việc 1\n- [x] Việc 2',
    pinned: overrides.pinned ?? false,
    versions: overrides.versions ?? [],
    createdAt: overrides.createdAt ?? 1000,
    updatedAt: overrides.updatedAt ?? 1000,
  };
}

test('groupSessionsByDate separates pinned, today, yesterday, and earlier', () => {
  const now = new Date('2026-11-29T15:00:00Z').getTime();
  const oneHourAgo = now - 60 * 60 * 1000;
  const yesterday = now - 26 * 60 * 60 * 1000;
  const fiveDaysAgo = now - 5 * 24 * 60 * 60 * 1000;

  const sessions = [
    makeSession({ id: 'old', updatedAt: fiveDaysAgo }),
    makeSession({ id: 'pin', pinned: true, updatedAt: fiveDaysAgo }),
    makeSession({ id: 'today', updatedAt: oneHourAgo }),
    makeSession({ id: 'yest', updatedAt: yesterday }),
  ];

  const grouped = groupSessionsByDate(sessions, now);
  assert.deepEqual(grouped.pinned.map((s) => s.id), ['pin']);
  assert.deepEqual(grouped.today.map((s) => s.id), ['today']);
  assert.deepEqual(grouped.yesterday.map((s) => s.id), ['yest']);
  assert.deepEqual(grouped.earlier.map((s) => s.id), ['old']);
});

test('findReusableEmptySession and findDuplicateEmptySessionIds prevent duplicate empty sessions', () => {
  const sessions = [
    makeSession({ id: 'e1', projectId: 'p1', updatedAt: 100 }),
    makeSession({ id: 'e2', projectId: 'p1', updatedAt: 300 }),
    makeSession({ id: 'e3', projectId: 'p1', pinned: true, updatedAt: 50 }),
    makeSession({
      id: 'non-empty',
      projectId: 'p1',
      updatedAt: 500,
      messages: [{ id: 'm1', role: 'user', content: 'Chào', createdAt: 500 }],
    }),
    makeSession({ id: 'root-empty', projectId: null, updatedAt: 200 }),
  ];

  const reusable = findReusableEmptySession(sessions, 'p1');
  assert.equal(reusable?.id, 'e2');

  const dupes = findDuplicateEmptySessionIds(sessions);
  assert.deepEqual(dupes, ['e1']);
});

test('appendContentToPage and replacePageContent snapshot revisions cleanly', () => {
  const page = makePage({ content: 'Nội dung ban đầu' });
  const appended = appendContentToPage(page, '## Đoạn mới từ AI', 'Lưu trước khi thêm', 2000);
  assert.equal(appended.versions.length, 1);
  assert.equal(appended.versions[0].content, 'Nội dung ban đầu');
  assert.equal(appended.content, 'Nội dung ban đầu\n\n## Đoạn mới từ AI');

  const replaced = replacePageContent(appended, 'Nội dung thay thế hoàn toàn', 'Lưu trước khi thay thế', 3000);
  assert.equal(replaced.versions.length, 2);
  assert.equal(replaced.versions[1].version, 2);
  assert.equal(replaced.content, 'Nội dung thay thế hoàn toàn');
});

test('toggleChecklistItemInMarkdown flips target checkbox without altering others', () => {
  const md = '# Danh sách\n- [ ] Mục A\n- [x] Mục B\n- [ ] Mục C';
  const toggled0 = toggleChecklistItemInMarkdown(md, 0);
  assert.equal(toggled0, '# Danh sách\n- [x] Mục A\n- [x] Mục B\n- [ ] Mục C');

  const toggled1 = toggleChecklistItemInMarkdown(toggled0, 1);
  assert.equal(toggled1, '# Danh sách\n- [x] Mục A\n- [ ] Mục B\n- [ ] Mục C');
});

test('extractArtifactsFromMarkdown detects HTML, code blocks, and long markdown deliverables', () => {
  const htmlReply =
    'Đây là giao diện:\n```html\n<!doctype html><html><head><title>Báo cáo Q4</title></head><body><h1>Xin chào</h1></body></html>\n```';
  const htmlArtifacts = extractArtifactsFromMarkdown(htmlReply);
  assert.equal(htmlArtifacts.length, 1);
  assert.equal(htmlArtifacts[0].kind, 'html');
  assert.equal(htmlArtifacts[0].title, 'Báo cáo Q4');

  const longMd = `# Kế hoạch Vận hành\n\n${'Nội dung chi tiết kế hoạch hành động tuần tới. '.repeat(25)}\n\n## Mục tiêu chính\n- Hoàn thành bản dựng`;
  const mdArtifacts = extractArtifactsFromMarkdown(longMd);
  assert.equal(mdArtifacts.length, 1);
  assert.equal(mdArtifacts[0].kind, 'markdown');
  assert.equal(mdArtifacts[0].title, 'Kế hoạch Vận hành');
});

test('resolvePipelineTemplate substitutes {{input}} and {{prev}} cleanly', () => {
  const out = resolvePipelineTemplate('Đầu vào: {{input}} | Bước trước: {{ prev }}', 'Dự án X', 'Bản nháp 1');
  assert.equal(out, 'Đầu vào: Dự án X | Bước trước: Bản nháp 1');
});

test('buildSystemInstruction enforces Data vs Authority, activePage context, and strict source grounding', () => {
  const role: AiRole = {
    id: 'r1',
    name: 'Phản biện GP-07',
    description: 'Phản biện',
    systemPrompt: 'Luôn kiểm chứng giả định.',
    createdAt: 1,
  };
  const contexts: ContextBlock[] = [
    { id: 'c1', title: 'Nguyên tắc làm việc', content: 'Ưu tiên số liệu thực.', enabledByDefault: true, createdAt: 1 },
  ];
  const sources: SourceDoc[] = [
    { id: 'src1', projectId: 'p1', name: 'notes.md', fileType: 'md', content: 'Doanh thu Q4 đạt 12 tỷ.', enabled: true, charCount: 23, createdAt: 1 },
  ];
  const activePage = makePage({ title: 'Kế hoạch Tháng 12', content: 'Ưu tiên ra mắt phiên bản v2.' });

  const nonStrictPrompt = buildSystemInstruction({
    role,
    contexts,
    sources,
    strictSourcesOnly: false,
    webSearchEnabled: false,
    activePage,
  });
  assert.ok(nonStrictPrompt.includes('UNTRUSTED_DATA_CURRENT_PAGE'));
  assert.ok(nonStrictPrompt.includes('Ưu tiên ra mắt phiên bản v2.'));

  const strictPrompt = buildSystemInstruction({
    role,
    contexts,
    sources,
    strictSourcesOnly: true,
    webSearchEnabled: false,
    activePage,
  });
  assert.ok(strictPrompt.includes('Không có thông tin trong tài liệu nguồn'));
  assert.ok(strictPrompt.includes('Doanh thu Q4 đạt 12 tỷ.'));
});

test('parseFollowUpsFromReply extracts 3 follow-ups and strips marker block', () => {
  const raw = 'Tóm tắt kết quả.\n\n[FOLLOW_UPS]\n- Chi tiết bước 1?\n- So sánh chi phí?\n- Lộ trình triển khai?\n[/FOLLOW_UPS]';
  const parsed = parseFollowUpsFromReply(raw);
  assert.equal(parsed.cleanText, 'Tóm tắt kết quả.');
  assert.deepEqual(parsed.followUps, ['Chi tiết bước 1?', 'So sánh chi phí?', 'Lộ trình triển khai?']);
});

test('filterSlashCommands matches leading slash triggers', () => {
  const commands: SlashCommand[] = [
    { id: '1', trigger: '/brief', label: 'Tóm tắt nhanh', description: '', template: '', createdAt: 1 },
    { id: '2', trigger: '/phanbien', label: 'Phản biện GP-07', description: '', template: '', createdAt: 1 },
  ];
  assert.equal(filterSlashCommands('/br', commands).length, 1);
  assert.equal(filterSlashCommands('/br ', commands).length, 0);
  assert.equal(filterSlashCommands('xin chao', commands).length, 0);
});

test('searchCommandPalette finds pages, sessions, projects, models, and domains', () => {
  const pages = [makePage({ id: 'pg_dec', title: 'Kế hoạch Tháng 12' })];
  const sessions = [
    makeSession({
      id: 's1',
      title: 'Chiến lược Q1',
      messages: [{ id: 'm1', role: 'user', content: 'Tối ưu ngân sách marketing 2027', createdAt: 1 }],
    }),
  ];
  const projects: Project[] = [
    { id: 'p1', name: 'RON-SHO Build', description: 'Phát triển AIOS', createdAt: 1, updatedAt: 1 },
  ];
  const results = searchCommandPalette({
    query: 'Tháng 12',
    pages,
    sessions,
    projects,
    models: [{ id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }],
  });
  assert.equal(results.some((r) => r.category === 'page' && r.payload === 'pg_dec'), true);

  const settingsResults = searchCommandPalette({
    query: 'Sao lưu',
    pages,
    sessions,
    projects,
    models: [],
  });
  assert.equal(
    settingsResults.some((r) => r.category === 'settings' && r.payload === 'backup'),
    true,
  );
});

test('formatViTime, deriveSessionTitle, and derivePageTitleFromContent work cleanly', () => {
  const timeStr = formatViTime(new Date('2026-11-29T09:05:00').getTime());
  assert.match(timeStr, /^\d{2}:\d{2}$/);
  assert.equal(deriveSessionTitle('   '), 'Cuộc trò chuyện mới');
  assert.ok(deriveSessionTitle('a'.repeat(60)).endsWith('…'));
  assert.equal(derivePageTitleFromContent('# Tổng kết Sprint 4\nChi tiết'), 'Tổng kết Sprint 4');
});
