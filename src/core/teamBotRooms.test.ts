import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBotTurnSystemPrompt,
  createDefaultTeamBots,
  createStarterTeamBotRoom,
  normalizeBotHandle,
  parseBotMentions,
  routeRoomTurn,
  upsertBotMemory,
} from './teamBotRooms';

test('normalizeBotHandle normalizes Vietnamese accents and prefixes @', () => {
  assert.equal(normalizeBotHandle('Chiến Lược'), '@chien_luoc');
  assert.equal(normalizeBotHandle('@@Vận-Hành!!'), '@van_hanh');
});

test('parseBotMentions resolves multiple unique @handles in order', () => {
  const bots = createDefaultTeamBots(1000);
  const hits = parseBotMentions('Nhờ @tai_chinh và @phan_bien_gp07 kiểm tra lại cùng @tai_chinh', bots);
  assert.deepEqual(
    hits.map((b) => b.handle),
    ['@tai_chinh', '@phan_bien_gp07'],
  );
});

test('routeRoomTurn in mention mode routes to mentioned bots or falls back to primary', () => {
  const bots = createDefaultTeamBots(1000);
  const room = createStarterTeamBotRoom(1000);

  const explicit = routeRoomTurn({
    text: '@van_hanh lập checklist triển khai tuần này',
    mode: 'mention',
    room,
    allBots: bots,
  });
  assert.deepEqual(
    explicit.map((t) => `${t.bot.handle}:${t.roleInTurn}`),
    ['@van_hanh:mentioned'],
  );

  const fallback = routeRoomTurn({
    text: 'Tổng hợp mục tiêu quý 4 giúp anh',
    mode: 'mention',
    room,
    allBots: bots,
  });
  assert.deepEqual(
    fallback.map((t) => `${t.bot.handle}:${t.roleInTurn}`),
    ['@chien_luoc:primary'],
  );
});

test('routeRoomTurn in debate mode runs all specialists first and Primary Bot synthesizer last', () => {
  const bots = createDefaultTeamBots(1000);
  const room = createStarterTeamBotRoom(1000);

  const plan = routeRoomTurn({
    text: 'Có nên mở thêm kênh bán hàng mới trong tháng 12?',
    mode: 'debate',
    room,
    allBots: bots,
  });

  assert.equal(plan.length, 4);
  assert.equal(plan[plan.length - 1].bot.handle, '@chien_luoc');
  assert.equal(plan[plan.length - 1].roleInTurn, 'synthesizer');
  assert.deepEqual(
    plan.slice(0, 3).map((t) => t.roleInTurn),
    ['debater', 'debater', 'debater'],
  );
});

test('routeRoomTurn in handoff mode auto-delegates from Primary Bot to matching specialist with summary', () => {
  const bots = createDefaultTeamBots(1000);
  const room = createStarterTeamBotRoom(1000);

  const plan = routeRoomTurn({
    text: 'Tính lại chi phí, dòng tiền và biên lợi nhuận dự kiến tháng 12',
    mode: 'handoff',
    room,
    allBots: bots,
  });

  assert.equal(plan.length, 2);
  assert.equal(plan[0].bot.handle, '@chien_luoc');
  assert.equal(plan[1].bot.handle, '@tai_chinh');
  assert.equal(plan[1].roleInTurn, 'handoff_target');
  assert.ok(plan[1].handoffMeta?.reason.includes('Tài chính'));
});

test('upsertBotMemory deduplicates entries and buildBotTurnSystemPrompt injects Per-Bot Memory', () => {
  const bots = createDefaultTeamBots(1000);
  const room = createStarterTeamBotRoom(1000);
  const gp07 = bots.find((b) => b.id === 'bot_phan_bien_gp07')!;

  const mem1 = upsertBotMemory(gp07.memories, 'Luôn kiểm tra biên an toàn ngân sách trước khi duyệt.', 'manual', 2000);
  assert.equal(mem1.length, 2);
  const memDup = upsertBotMemory(mem1, '  luôn kiểm tra biên an toàn ngân sách trước khi duyệt. ', 'learned', 3000);
  assert.equal(memDup.length, 2);

  const prompt = buildBotTurnSystemPrompt({
    bot: { ...gp07, memories: mem1 },
    room,
    roleInTurn: 'debater',
    priorTurnSummaries: [{ handle: '@van_hanh', content: 'Đề xuất chạy trong 5 ngày.' }],
  });
  assert.match(prompt, /BỘ NHỚ RIÊNG CỦA @phan_bien_gp07/);
  assert.match(prompt, /biên an toàn ngân sách/);
  assert.match(prompt, /\[@van_hanh\]/);
});
