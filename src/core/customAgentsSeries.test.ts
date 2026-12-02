import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_PROMPTS_GALLERY,
  buildIdentitySystemPrompt,
  buildNextEpisodeAutoBrief,
  buildRepurposeOutputs,
  checkSeriesContinuity,
  createStarterCustomAgents,
  createStarterSeriesCampaigns,
  draftAgentFromVietnameseBrief,
  evaluateFocusFilter,
  exportBotTemplateJson,
  extractQuickTasksFromText,
  importBotTemplateJson,
  MEETING_TRANSFORMER_TEMPLATES,
  pickAgentOsMode,
  resolveKnowledgeCandidate,
} from './customAgentsSeries';

test('draftAgentFromVietnameseBrief builds One-Bot-One-Job agent with Vietnamese brief and schedule detection', () => {
  const draft = draftAgentFromVietnameseBrief(
    'Mỗi sáng lúc 7 giờ chủ động kiểm tra biên bản họp dự án và nhắc các việc tồn đọng.',
    1000,
  );
  assert.equal(draft.online, true);
  assert.equal(draft.triggerKind, 'schedule');
  assert.equal(draft.scheduleCron, '0 7 * * *');
  assert.equal(draft.proactive7amCheckin, true);
  assert.ok(draft.handle.startsWith('@'));
  assert.match(draft.oneJobStatement, /One-Bot-One-Job/);
});

test('pickAgentOsMode auto-routes prompts to the right AgentOS specialist mode', () => {
  assert.equal(pickAgentOsMode('Hãy phản biện quyết định mở rộng đội ngũ').mode, 'decision_coach');
  assert.equal(pickAgentOsMode('Chuyển biên bản cuộc họp sáng nay thành hành động').mode, 'meeting_transformer');
  assert.equal(pickAgentOsMode('Viết bài series tập 3 theo giọng văn của tôi').mode, 'content_writer');
  assert.equal(pickAgentOsMode('Tối ưu lịch và ưu tiên việc hôm nay').mode, 'productivity_coach');
  assert.equal(MEETING_TRANSFORMER_TEMPLATES.length, 12);
  assert.ok(AGENT_PROMPTS_GALLERY.length >= 6);
});

test('resolveKnowledgeCandidate approves into 3-tier memory and rejects without mutating agent', () => {
  const [agent] = createStarterCustomAgents(1000);
  const item = {
    id: 'kq_1',
    agentId: agent.id,
    agentName: agent.name,
    source: 'slash_learn' as const,
    ruleText: 'Không dùng câu mở đầu rườm rà khi báo cáo KPI.',
    tier: 'core_identity' as const,
    status: 'pending' as const,
    createdAt: 1000,
  };

  const rejected = resolveKnowledgeCandidate(item, agent, 'rejected', undefined, 2000);
  assert.equal(rejected.updatedItem.status, 'rejected');
  assert.equal(rejected.updatedAgent.identityCard.hardGuardrails.length, agent.identityCard.hardGuardrails.length);

  const approved = resolveKnowledgeCandidate(item, agent, 'approved', undefined, 2500);
  assert.equal(approved.updatedItem.status, 'approved');
  assert.ok(approved.updatedAgent.identityCard.hardGuardrails.includes(item.ruleText));

  const prompt = buildIdentitySystemPrompt(approved.updatedAgent, 'Phản biện quyết định quý 4');
  assert.match(prompt, /IDENTITY \/ SOUL CARD/);
  assert.match(prompt, /EPISODIC CONTINUITY LOG/);
  assert.match(prompt, /FACT & EVIDENCE LEDGER/);
});

test('checkSeriesContinuity catches fact contradictions, duplicate titles, and guardrail secret leaks', () => {
  const [agent] = createStarterCustomAgents(1000);
  const [campaign] = createStarterSeriesCampaigns(1000);

  // Clean episode 2 passes
  const cleanCheck = checkSeriesContinuity(campaign, 'ep_2', agent);
  assert.equal(cleanCheck.passed, true);
  assert.equal(cleanCheck.checkedAgainstEpisodes, 1);

  // Contradicting keyFact "Số nhóm Sidebar: 5 nhóm" -> says "Số nhóm Sidebar: 9 nhóm"
  const badCampaign = {
    ...campaign,
    episodes: [
      ...campaign.episodes,
      {
        id: 'ep_3',
        number: 3,
        title: 'Tập 3: Mở rộng không kiểm soát',
        status: 'writing' as const,
        brief: 'Test contradiction',
        draftContent: 'Trong bản mới, Số nhóm Sidebar: 9 nhóm và khóa AIzaSyDUMMYKEY123456789012345678901234.',
        keyFacts: [],
        updatedAt: 2000,
      },
    ],
  };
  const badCheck = checkSeriesContinuity(badCampaign, 'ep_3', agent);
  assert.equal(badCheck.passed, false);
  assert.ok(badCheck.findings.some((f) => f.category === 'fact_contradiction'));
  assert.ok(badCheck.findings.some((f) => f.category === 'guardrail'));

  // Auto-brief & Repurposer
  const nextBrief = buildNextEpisodeAutoBrief(campaign, agent);
  assert.equal(nextBrief.number, 3);
  assert.equal(nextBrief.status, 'idea');
  const repurposed = buildRepurposeOutputs(campaign.episodes[0], campaign.title);
  assert.equal(repurposed.length, 3);
});

test('extractQuickTasksFromText parses priority and due dates cleanly', () => {
  const sample = `
  Biên bản họp sáng thứ 2:
  - [Cao] Chốt ngân sách Q1 gấp hạn: 15/12
  - Gửi tài liệu đối tác ngày mai
  - [Thấp] Dọn thư mục nháp không gấp
  `;
  const tasks = extractQuickTasksFromText(sample, 'proj_ops_dec', 'Họp Thứ 2', 5000);
  assert.equal(tasks.length, 3);
  assert.equal(tasks[0].priority, 'high');
  assert.equal(tasks[0].dueDate, '15/12');
  assert.equal(tasks[1].dueDate, 'ngày mai');
  assert.equal(tasks[2].priority, 'low');
});

test('exportBotTemplateJson strips secrets and importBotTemplateJson round-trips cleanly', () => {
  const [agent] = createStarterCustomAgents(1000);
  const json = exportBotTemplateJson(agent);
  assert.match(json, /"secretsStripped": true/);
  const imported = importBotTemplateJson(json, 3000);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.agent.name, agent.name);
    assert.equal(imported.agent.handle, agent.handle);
    assert.notEqual(imported.agent.id, agent.id);
  }
  const invalid = importBotTemplateJson('{bad json');
  assert.equal(invalid.ok, false);
});

test('evaluateFocusFilter detects off-track requests against quarterly goals', () => {
  const goals = ['Hoàn thiện phát hành RON-SHO V5 và tối ưu KPI tháng 12'];
  const aligned = evaluateFocusFilter('Rà soát KPI tháng 12 cho RON-SHO', goals);
  assert.equal(aligned.aligned, true);
  const offTrack = evaluateFocusFilter('Tìm hiểu mua bàn phím cơ màu tím mới', goals);
  assert.equal(offTrack.aligned, false);
  assert.ok(offTrack.warning);
});
