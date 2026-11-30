import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptAiSegmentInContent,
  acceptAllAiSegmentsInContent,
  addDocumentTag,
  analyzeDocumentTags,
  appendContentToPage,
  buildHeadingEntriesFromElements,
  buildMarkdownTocSnippet,
  buildSystemInstruction,
  clampTocMaxHeight,
  clampTocWidth,
  collectAllDocumentTags,
  computeDocumentAnalytics,
  computeScrollSpyActiveId,
  countAiAuthoredSegments,
  countReadableWords,
  csvToMarkdownTable,
  derivePageTitleFromContent,
  deriveSessionTitle,
  detectEditorSlashQuery,
  extractArtifactsFromMarkdown,
  extractDocumentHeadings,
  extractHighlightSnippet,
  filterSlashCommands,
  findDuplicateEmptySessionIds,
  findReusableEmptySession,
  formatViRelativeTime,
  formatViTime,
  groupSessionsByDate,
  isItemPinned,
  isStaticHostedOrigin,
  parseFollowUpsFromReply,
  parseSimpleMermaidFlowchart,
  patchDocumentContent,
  removeAiSegmentInContent,
  removeDocumentTag,
  replacePageContent,
  resolveAutoModel,
  resolvePipelineTemplate,
  searchCommandPalette,
  slugifyHeading,
  splitContentByAiAuthorship,
  stripAiContentMarkers,
  suggestDocumentTags,
  toggleChecklistItemInMarkdown,
  togglePinnedItem,
  wrapAiGeneratedContent,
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
    model: overrides.model ?? 'gemini-4-hydrogen',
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
    highPriority: overrides.highPriority ?? false,
    tags: overrides.tags,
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
    models: [{ id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' }],
  });
  assert.equal(results.some((r) => r.category === 'page' && r.payload === 'pg_dec'), true);

  const studioResults = searchCommandPalette({
    query: 'Studio Media',
    pages,
    sessions,
    projects,
    models: [],
  });
  assert.equal(
    studioResults.some((r) => r.category === 'action' && r.payload === 'open-studio'),
    true,
  );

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

test('isStaticHostedOrigin accurately detects GitHub Pages vs server origins', () => {
  assert.equal(isStaticHostedOrigin('ronsho.github.io', 'https:'), true);
  assert.equal(isStaticHostedOrigin('app.pages.dev', 'https:'), true);
  assert.equal(isStaticHostedOrigin('localhost', 'http:'), false);
  assert.equal(isStaticHostedOrigin('ais-dev-123.run.app', 'https:'), false);
  assert.equal(isStaticHostedOrigin('localhost', 'http:', 'true'), true);
});

test('resolveAutoModel selects fast model for short prompts and deep model for analysis', () => {
  assert.equal(resolveAutoModel('Hôm nay là thứ mấy?', false), 'gemini-3.1-flash-lite');
  assert.equal(resolveAutoModel('Phản biện GP-07 cho kế hoạch này', false), 'gemini-4-carbon');
  assert.equal(resolveAutoModel('Giá vàng hôm nay', true), 'gemini-4-hydrogen');
});

test('detectEditorSlashQuery detects slash command token at cursor cleanly', () => {
  const res1 = detectEditorSlashQuery('Dòng 1\n/tom', 11);
  assert.equal(res1.active, true);
  assert.equal(res1.query, 'tom');
  assert.equal(res1.startIndex, 7);

  const res2 = detectEditorSlashQuery('https://example.com/path', 24);
  assert.equal(res2.active, false);
});

test('extractHighlightSnippet and scoped CommandPalette filters work accurately', () => {
  const snippet = extractHighlightSnippet('Hệ thống RON-SHO tối ưu vận hành Tháng 12.', 'Tháng 12', 120);
  assert.equal(snippet.match, 'Tháng 12');

  const pages = [
    makePage({ id: 'p1', title: 'Báo cáo tuần', content: 'Kiểm tra ngân sách dự án alpha' }),
  ];
  const titleOnlyMiss = searchCommandPalette({
    query: 'alpha',
    scope: 'docs',
    titleOnly: true,
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(titleOnlyMiss.some((i) => i.payload === 'p1'), false);

  const bodyMatch = searchCommandPalette({
    query: 'alpha',
    scope: 'docs',
    titleOnly: false,
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(bodyMatch.some((i) => i.payload === 'p1'), true);

  const evidenceMatch = searchCommandPalette({
    query: 'kpi',
    scope: 'evidence',
    pages,
    sessions: [],
    projects: [],
    sources: [
      {
        id: 'src_kpi',
        projectId: 'proj_ops_dec',
        name: 'Bao_cao_KPI.md',
        fileType: 'md',
        content: 'Số liệu KPI Q4',
        enabled: true,
        charCount: 15,
        createdAt: 1,
      },
    ],
    models: [],
  });
  assert.equal(evidenceMatch.some((i) => i.category === 'source' && i.payload === 'src_kpi'), true);
});

test('extractDocumentHeadings parses H1-H3, ignores code fences, and deduplicates Vietnamese slugs', () => {
  assert.equal(slugifyHeading('Định vị & Mục tiêu Q1/2027'), 'dinh-vi-muc-tieu-q12027');

  const md = [
    '# Tổng quan **Kế hoạch**',
    'Đoạn mở đầu.',
    '```bash',
    '# Không phải tiêu đề trong mã',
    '## Cũng bỏ qua',
    '```',
    '## Mục tiêu trọng tâm',
    '### Chi tiết `KPI`',
    '## Mục tiêu trọng tâm',
    '#### H4 bỏ qua khỏi TOC',
  ].join('\n');

  const headings = extractDocumentHeadings(md);
  assert.equal(headings.length, 4);
  assert.equal(headings[0].level, 1);
  assert.equal(headings[0].text, 'Tổng quan Kế hoạch');
  assert.equal(headings[0].id, 'tong-quan-ke-hoach');
  assert.equal(headings[0].lineNumber, 1);
  assert.equal(headings[1].id, 'muc-tieu-trong-tam');
  assert.equal(headings[1].lineNumber, 7);
  assert.equal(headings[2].level, 3);
  assert.equal(headings[2].text, 'Chi tiết KPI');
  assert.equal(headings[3].id, 'muc-tieu-trong-tam-2');

  const tocMd = buildMarkdownTocSnippet(headings);
  assert.ok(tocMd.includes('- [Tổng quan Kế hoạch](#tong-quan-ke-hoach)'));
  assert.ok(tocMd.includes('  - [Mục tiêu trọng tâm](#muc-tieu-trong-tam)'));
  assert.ok(tocMd.includes('    - [Chi tiết KPI](#chi-tiet-kpi)'));
});

test('togglePinnedItem pins and unpins arbitrary workspace, domain, and page items cleanly', () => {
  const initial = togglePinnedItem([], {
    id: 'view:automation',
    kind: 'view',
    label: 'Tự động hóa',
    targetId: 'automation',
  }, 100);
  assert.equal(initial.length, 1);
  assert.equal(isItemPinned(initial, 'view:automation'), true);

  const withSecond = togglePinnedItem(initial, {
    id: 'page:page_plan_dec',
    kind: 'page',
    label: 'Kế hoạch Tháng 12',
    targetId: 'page_plan_dec',
  }, 200);
  assert.equal(withSecond.length, 2);
  assert.equal(withSecond[0].id, 'page:page_plan_dec');

  const removed = togglePinnedItem(withSecond, {
    id: 'view:automation',
    kind: 'view',
    label: 'Tự động hóa',
    targetId: 'automation',
  }, 300);
  assert.equal(removed.length, 1);
  assert.equal(isItemPinned(removed, 'view:automation'), false);
});

test('buildHeadingEntriesFromElements scans H1-H3, ignores H4/blanks, and deduplicates IDs', () => {
  const entries = buildHeadingEntriesFromElements([
    { tagName: 'H1', text: 'Kế hoạch Tháng 12', isTitle: true },
    { tagName: 'h2', text: 'Mục tiêu trọng tâm' },
    { tagName: 'H3', text: '   ' },
    { tagName: 'H4', text: 'Bỏ qua cấp 4' },
    { tagName: 'H3', text: 'Mục tiêu trọng tâm' },
    { tagName: 'H2', text: 'KPI & Rủi ro' },
  ]);

  assert.equal(entries.length, 4);
  assert.equal(entries[0].level, 1);
  assert.equal(entries[0].isTitle, true);
  assert.equal(entries[0].id, 'ke-hoach-thang-12');
  assert.equal(entries[1].level, 2);
  assert.equal(entries[1].id, 'muc-tieu-trong-tam');
  assert.equal(entries[2].level, 3);
  assert.equal(entries[2].id, 'muc-tieu-trong-tam-2');
  assert.equal(entries[3].id, 'kpi-rui-ro');
});

test('clampTocWidth, clampTocMaxHeight, and computeScrollSpyActiveId enforce bounds and scroll spy', () => {
  assert.equal(clampTocWidth(80), 156);
  assert.equal(clampTocWidth(500), 320);
  assert.equal(clampTocWidth(220), 220);

  assert.equal(clampTocMaxHeight(50, 900), 140);
  assert.equal(clampTocMaxHeight(1200, 900), 740);

  const offsets = [
    { id: 'h1', relativeTop: -240 },
    { id: 'h2', relativeTop: 40 },
    { id: 'h3', relativeTop: 320 },
  ];
  assert.equal(
    computeScrollSpyActiveId(offsets, { scrollTop: 300, scrollHeight: 1600, clientHeight: 800 }),
    'h2',
  );
  // Near bottom selects last heading
  assert.equal(
    computeScrollSpyActiveId(offsets, { scrollTop: 790, scrollHeight: 1600, clientHeight: 800 }),
    'h3',
  );
});

test('patchDocumentContent, csvToMarkdownTable, and parseSimpleMermaidFlowchart handle rich inputs', () => {
  const patched = patchDocumentContent('## Mục tiêu\nBản cũ\n## Kết luận', 'Bản cũ', 'Bản mới cập nhật');
  assert.equal(patched.ok, true);
  assert.equal(patched.content, '## Mục tiêu\nBản mới cập nhật\n## Kết luận');

  const miss = patchDocumentContent('Nội dung A', 'Không tồn tại', 'X');
  assert.equal(miss.ok, false);

  const mdTable = csvToMarkdownTable('Tên,Vai trò\nRon,Chủ dự án\nAI,Co-Pilot');
  assert.ok(mdTable.includes('| Tên | Vai trò |'));
  assert.ok(mdTable.includes('| Ron | Chủ dự án |'));

  const flow = parseSimpleMermaidFlowchart(
    'flowchart LR\n  A[Tín hiệu] --> B[Cloud Lab]\n  B -->|Kiểm chứng| C[Local Runtime]',
  );
  assert.ok(flow);
  assert.equal(flow.direction, 'LR');
  assert.equal(flow.nodes.length, 3);
  assert.equal(flow.edges.length, 2);
  assert.equal(flow.edges[1].label, 'Kiểm chứng');
});

test('suggestDocumentTags analyzes title and content, excludes existing tags, and supports add/remove/collect', () => {
  const suggestions = suggestDocumentTags(
    'Kế hoạch vận hành Sprint Q4',
    '## Checklist triển khai\n- [ ] Kiểm tra API & kiến trúc React\n- [ ] Đánh giá rủi ro P0 theo GP-07\n```mermaid\nflowchart LR\n  A --> B\n```',
    ['Kế hoạch'],
    6,
  );
  assert.equal(suggestions.includes('Kế hoạch'), false);
  assert.equal(suggestions.includes('Kỹ thuật'), true);
  assert.equal(suggestions.includes('Rủi ro'), true);
  assert.equal(suggestions.includes('Checklist') || suggestions.includes('Sơ đồ'), true);

  const added = addDocumentTag(['Kế hoạch'], '  #Rủi ro  ');
  assert.deepEqual(added, ['Kế hoạch', 'Rủi ro']);
  // Accent-insensitive deduplication
  assert.deepEqual(addDocumentTag(added, 'rui ro'), ['Kế hoạch', 'Rủi ro']);

  const removed = removeDocumentTag(added, 'kế hoạch');
  assert.deepEqual(removed, ['Rủi ro']);

  const allTags = collectAllDocumentTags([
    makePage({ id: 'p1', tags: ['Kế hoạch', 'AI & Tự động hóa'] }),
    makePage({ id: 'p2', tags: ['Kế hoạch', 'Rủi ro'] }),
  ]);
  assert.deepEqual(allTags, [
    { tag: 'Kế hoạch', count: 2 },
    { tag: 'AI & Tự động hóa', count: 1 },
    { tag: 'Rủi ro', count: 1 },
  ]);
});

test('searchCommandPalette matches #tag queries accent-insensitively and finds Focus Mode action', () => {
  const pages = [
    makePage({
      id: 'pg_tagged',
      title: 'Báo cáo tuần 48',
      content: `${wrapAiGeneratedContent('Đoạn AI gợi ý kiểm tra KPI')}\nNội dung chính thức.`,
      tags: ['Chiến lược', 'KPI'],
    }),
    makePage({ id: 'pg_other', title: 'Ghi chú linh tinh', content: 'Không liên quan', tags: ['Cá nhân'] }),
  ];

  const byHashTag = searchCommandPalette({
    query: '#chien luoc',
    scope: 'docs',
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(byHashTag.length, 1);
  assert.equal(byHashTag[0].payload, 'pg_tagged');
  assert.equal(byHashTag[0].subtitle?.includes('#Chiến lược'), true);
  assert.equal(byHashTag[0].previewText?.includes('<!-- ai:start -->'), false);

  const focusAction = searchCommandPalette({
    query: 'Focus Mode',
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(focusAction.some((r) => r.payload === 'toggle-focus-mode'), true);
});

test('AI authorship helpers wrap, split, count, accept, remove, and strip markers cleanly', () => {
  const aiBlock1 = wrapAiGeneratedContent('### Đề xuất 1\nNội dung AI thứ nhất');
  const aiBlock2 = wrapAiGeneratedContent('Nội dung AI thứ hai');
  const doc = `# Tiêu đề\nNgười dùng viết.\n\n${aiBlock1}\n\nNgười dùng bổ sung.\n\n${aiBlock2}`;

  assert.equal(countAiAuthoredSegments(doc), 2);

  const segments = splitContentByAiAuthorship(doc);
  assert.equal(segments.length, 4);
  assert.equal(segments[0].source, 'user');
  assert.equal(segments[1].source, 'ai');
  assert.equal(segments[1].aiIndex, 0);
  assert.equal(segments[1].content, '### Đề xuất 1\nNội dung AI thứ nhất');
  assert.equal(segments[2].source, 'user');
  assert.equal(segments[3].source, 'ai');
  assert.equal(segments[3].aiIndex, 1);

  const acceptedFirst = acceptAiSegmentInContent(doc, 0);
  assert.equal(countAiAuthoredSegments(acceptedFirst), 1);
  assert.ok(acceptedFirst.includes('### Đề xuất 1\nNội dung AI thứ nhất'));

  const removedSecond = removeAiSegmentInContent(doc, 1);
  assert.equal(countAiAuthoredSegments(removedSecond), 1);
  assert.equal(removedSecond.includes('Nội dung AI thứ hai'), false);

  const acceptedAll = acceptAllAiSegmentsInContent(doc);
  assert.equal(countAiAuthoredSegments(acceptedAll), 0);
  assert.equal(stripAiContentMarkers(doc), acceptedAll);
  assert.equal(acceptedAll.includes('<!-- ai:start -->'), false);
});

test('analyzeDocumentTags scores title, headings, and Markdown structures with transparent reasons', () => {
  const entries = analyzeDocumentTags(
    'Chiến lược sản phẩm 2027',
    [
      '## Bảng theo dõi ưu tiên',
      '| Mục | Trạng thái |',
      '| :--- | :--- |',
      '| Core UX | Đang làm |',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```',
    ].join('\n'),
    [],
    5,
  );
  assert.ok(entries.length >= 3);
  const strategy = entries.find((e) => e.tag === 'Chiến lược');
  assert.ok(strategy);
  assert.equal(strategy.confidence, 'high');
  assert.ok(strategy.reason.includes('tiêu đề'));

  const diagram = entries.find((e) => e.tag === 'Sơ đồ');
  assert.ok(diagram);
  assert.ok(diagram.reason.includes('cấu trúc'));

  const tableTag = entries.find((e) => e.tag === 'Bảng dữ liệu');
  assert.ok(tableTag);
});

test('searchCommandPalette composes multi-tag AND selectedTags with text query cleanly', () => {
  const pages = [
    makePage({
      id: 'pg_both',
      title: 'Kế hoạch Vận hành Q4',
      content: 'Tối ưu KPI quý 4',
      tags: ['Kế hoạch', 'Vận hành', 'KPI'],
    }),
    makePage({
      id: 'pg_one',
      title: 'Kế hoạch cá nhân',
      content: 'Tối ưu KPI đọc sách',
      tags: ['Kế hoạch'],
    }),
  ];

  const multiTagOnly = searchCommandPalette({
    query: '',
    selectedTags: ['Kế hoạch', 'Vận hành'],
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.deepEqual(
    multiTagOnly.map((r) => r.payload),
    ['pg_both'],
  );

  const multiTagPlusText = searchCommandPalette({
    query: 'quý 4',
    selectedTags: ['ke hoach', 'van hanh'],
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.deepEqual(
    multiTagPlusText.map((r) => r.payload),
    ['pg_both'],
  );

  const multiTagMiss = searchCommandPalette({
    query: 'không tồn tại',
    selectedTags: ['Kế hoạch', 'Vận hành'],
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(multiTagMiss.length, 0);
});

test('searchCommandPalette supports highPriorityOnly filter, prioritizes High-Priority pages, and exposes toggle action', () => {
  const pages = [
    makePage({
      id: 'pg_normal',
      title: 'Ghi chú thường ngày',
      content: 'Nội dung thường',
      highPriority: false,
      tags: ['Kế hoạch'],
    }),
    makePage({
      id: 'pg_hp',
      title: 'Kế hoạch ra mắt trọng yếu',
      content: 'Mục tiêu P0 bắt buộc hoàn thành',
      highPriority: true,
      tags: ['Kế hoạch', 'Rủi ro'],
    }),
  ];

  // High-Priority pages are sorted first in docs scope
  const allDocs = searchCommandPalette({
    query: '',
    scope: 'docs',
    pages,
    sessions: [],
    projects: [],
    models: [],
  }).filter((r) => r.category === 'page');
  assert.deepEqual(
    allDocs.map((r) => r.payload),
    ['pg_hp', 'pg_normal'],
  );
  assert.equal(allDocs[0].highPriority, true);
  assert.equal(allDocs[1].highPriority, false);

  // highPriorityOnly returns strictly High-Priority pages and omits quick actions
  const onlyHp = searchCommandPalette({
    query: '',
    highPriorityOnly: true,
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.deepEqual(
    onlyHp.map((r) => r.payload),
    ['pg_hp'],
  );
  assert.equal(onlyHp[0].highPriority, true);

  // Composes highPriorityOnly + selectedTags + text query
  const composed = searchCommandPalette({
    query: 'p0',
    highPriorityOnly: true,
    selectedTags: ['Rủi ro'],
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.deepEqual(
    composed.map((r) => r.payload),
    ['pg_hp'],
  );

  // Quick action to toggle High-Priority is searchable
  const toggleAction = searchCommandPalette({
    query: 'High-Priority',
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.equal(
    toggleAction.some((r) => r.category === 'action' && r.payload === 'toggle-high-priority'),
    true,
  );
});

test('formatViRelativeTime and searchCommandPalette recentOnly sort by updatedAt descending and compose cleanly', () => {
  const now = new Date('2026-11-30T10:00:00Z').getTime();
  assert.equal(formatViRelativeTime(now - 20_000, now), 'Vừa xong');
  assert.equal(formatViRelativeTime(now - 5 * 60_000, now), '5 phút trước');
  assert.equal(formatViRelativeTime(now - 3 * 3600_000, now), '3 giờ trước');
  assert.equal(formatViRelativeTime(now - 2 * 86400_000, now), '2 ngày trước');

  const pages = [
    makePage({
      id: 'pg_old_hp',
      title: 'Kế hoạch cũ nhưng High-Priority',
      highPriority: true,
      tags: ['Kế hoạch'],
      updatedAt: now - 3 * 3600_000,
    }),
    makePage({
      id: 'pg_newest',
      title: 'Bản nháp đang viết dở',
      highPriority: false,
      tags: ['Nháp'],
      updatedAt: now - 30_000,
    }),
    makePage({
      id: 'pg_mid',
      title: 'Ghi chú cuộc họp',
      highPriority: false,
      tags: ['Kế hoạch'],
      updatedAt: now - 10 * 60_000,
    }),
  ];

  // recentOnly orders strictly by updatedAt descending (overrides highPriority sort) and omits non-page items
  const recentResults = searchCommandPalette({
    query: '',
    recentOnly: true,
    now,
    pages,
    sessions: [makeSession({ id: 's_ignore', title: 'Hội thoại' })],
    projects: [{ id: 'p_ignore', name: 'Dự án', description: '', createdAt: 1, updatedAt: 1 }],
    models: [{ id: 'auto', label: 'Auto' }],
  });
  assert.deepEqual(
    recentResults.map((r) => r.payload),
    ['pg_newest', 'pg_mid', 'pg_old_hp'],
  );
  assert.equal(recentResults[0].updatedAt, now - 30_000);
  assert.equal(recentResults[0].subtitle?.includes('Cập nhật Vừa xong'), true);
  assert.equal(recentResults[1].subtitle?.includes('10 phút trước'), true);

  // Composes recentOnly + highPriorityOnly + selectedTags
  const composed = searchCommandPalette({
    query: '',
    recentOnly: true,
    highPriorityOnly: true,
    selectedTags: ['Kế hoạch'],
    now,
    pages,
    sessions: [],
    projects: [],
    models: [],
  });
  assert.deepEqual(
    composed.map((r) => r.payload),
    ['pg_old_hp'],
  );
});

test('computeDocumentAnalytics calculates word count, reading time, checklist progress, and revision deltas', () => {
  const page = makePage({
    title: 'Kế hoạch Tháng 12',
    content: [
      '## Mục tiêu',
      'Hoàn thiện hệ thống vận hành cá nhân và rà soát ưu tiên.',
      '',
      '- [x] Khóa cấu trúc',
      '- [ ] Rà soát KPI',
      '',
      wrapAiGeneratedContent('Gợi ý bổ sung từ AI Co-Pilot.'),
    ].join('\n'),
    versions: [
      {
        version: 1,
        title: 'Kế hoạch Tháng 12',
        content: 'Bản nháp ban đầu có sáu từ.',
        note: 'Bản khởi tạo',
        createdAt: 1000,
      },
      {
        version: 2,
        title: 'Kế hoạch Tháng 12',
        content: 'Bản nháp ban đầu có sáu từ và thêm năm từ nữa.',
        note: 'Bổ sung chi tiết',
        createdAt: 2000,
      },
    ],
  });

  const stats = computeDocumentAnalytics(page, 200);
  assert.ok(stats.wordCount >= 20);
  assert.equal(stats.readingTimeMinutes, 1);
  assert.equal(stats.readingTimeLabel, '1 phút đọc');
  assert.equal(stats.headingCount, 1);
  assert.equal(stats.checklistTotal, 2);
  assert.equal(stats.checklistCompleted, 1);
  assert.equal(stats.checklistProgressPct, 50);
  assert.equal(stats.aiSegmentsCount, 1);
  assert.equal(stats.revisionCount, 2);
  // Newest version first
  assert.equal(stats.revisions[0].version, 2);
  assert.equal(stats.revisions[1].version, 1);
  assert.ok(stats.revisions[0].wordDelta > 0);
  assert.equal(countReadableWords('   '), 0);

  const emptyStats = computeDocumentAnalytics(
    makePage({ title: '', content: '', versions: [] }),
  );
  assert.equal(emptyStats.wordCount, 0);
  assert.equal(emptyStats.readingTimeLabel, '< 1 phút đọc');
});







