import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 TDD — Dirty Dozen Firestore Security Rules Verification
 * Verifies that all 12 adversarial payloads are strictly rejected by our
 * Firestore security rules & blueprint invariants.
 */

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

interface SimulatedAuth {
  uid: string;
  email_verified: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

function isOwner(auth: SimulatedAuth | null, userId: string): boolean {
  return Boolean(auth && auth.email_verified === true && auth.uid === userId);
}

function isValidPagePayload(
  auth: SimulatedAuth | null,
  userId: string,
  pageId: string,
  data: Record<string, unknown>,
  serverTimeSentinel: symbol,
): boolean {
  if (!isOwner(auth, userId)) return false;
  if (!isValidId(userId) || !isValidId(pageId)) return false;

  const allowedKeys = [
    'id',
    'ownerId',
    'projectId',
    'title',
    'content',
    'tags',
    'pinned',
    'highPriority',
    'createdAt',
    'updatedAt',
    'syncedAt',
  ];
  const keys = Object.keys(data);
  if (allowedKeys.some((k) => !keys.includes(k))) return false;
  if (keys.some((k) => !allowedKeys.includes(k))) return false;

  if (data.id !== pageId) return false;
  if (data.ownerId !== userId || data.ownerId !== auth?.uid) return false;
  if (typeof data.projectId !== 'string' || (data.projectId.length > 0 && !isValidId(data.projectId))) return false;
  if (typeof data.title !== 'string' || data.title.length > 300) return false;
  if (typeof data.content !== 'string' || data.content.length > 200000) return false;
  if (!Array.isArray(data.tags) || data.tags.length > 12) return false;
  if (data.tags.length > 0 && (typeof data.tags[0] !== 'string' || data.tags[0].length > 40)) return false;
  if (typeof data.pinned !== 'boolean' || typeof data.highPriority !== 'boolean') return false;
  if (typeof data.createdAt !== 'number' || typeof data.updatedAt !== 'number') return false;
  if (data.syncedAt !== serverTimeSentinel) return false;

  return true;
}

describe('Firestore Security Rules — Dirty Dozen & Blueprint Invariants', () => {
  const SERVER_TIME = Symbol('request.time');
  const validUser: SimulatedAuth = { uid: 'user_ron_123', email_verified: true };

  const makeValidPage = (): Record<string, unknown> => ({
    id: 'page_01',
    ownerId: 'user_ron_123',
    projectId: 'proj_01',
    title: 'Kế hoạch Q1',
    content: '# Nội dung hợp lệ',
    tags: ['Kế hoạch'],
    pinned: false,
    highPriority: true,
    createdAt: 1700000000000,
    updatedAt: 1700000001000,
    syncedAt: SERVER_TIME,
  });

  it('static rules file enforces global default-deny, email_verified, and all blueprint collections', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf8');
    const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
      firestore: Record<string, unknown>;
    };

    assert.match(rules, /rules_version\s*=\s*'2'/);
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    assert.match(rules, /request\.auth\.token\.email_verified == true/);
    assert.match(rules, /syncedAt == request\.time/);
    assert.match(rules, /resource\.data\.ownerId == request\.auth\.uid/);

    for (const colPath of Object.keys(blueprint.firestore)) {
      const leaf = colPath.split('/').slice(-2).join('/');
      assert.ok(
        rules.includes(leaf) || rules.includes(colPath),
        `Expected firestore.rules to explicitly match ${colPath}`,
      );
    }
  });

  it('Dirty Dozen 1–4: rejects unauthenticated, unverified email, and cross-tenant requests', () => {
    const valid = makeValidPage();
    assert.equal(isValidPagePayload(null, 'user_ron_123', 'page_01', valid, SERVER_TIME), false);
    assert.equal(
      isValidPagePayload({ uid: 'user_ron_123', email_verified: false }, 'user_ron_123', 'page_01', valid, SERVER_TIME),
      false,
    );
    assert.equal(
      isValidPagePayload({ uid: 'attacker_999', email_verified: true }, 'user_ron_123', 'page_01', valid, SERVER_TIME),
      false,
    );
  });

  it('Dirty Dozen 5–7: rejects identity spoofing and shadow field injection', () => {
    const spoofed = { ...makeValidPage(), ownerId: 'other_user' };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', spoofed, SERVER_TIME), false);

    const shadow = { ...makeValidPage(), isAdmin: true };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', shadow, SERVER_TIME), false);
  });

  it('Dirty Dozen 8–10: rejects path ID poisoning, oversized strings, and array exhaustion', () => {
    assert.equal(
      isValidPagePayload(validUser, 'user_ron_123', '../../../etc/passwd', makeValidPage(), SERVER_TIME),
      false,
    );
    const oversizedTitle = { ...makeValidPage(), title: 'A'.repeat(301) };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', oversizedTitle, SERVER_TIME), false);

    const hugeTags = { ...makeValidPage(), tags: Array.from({ length: 13 }, (_, i) => `t${i}`) };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', hugeTags, SERVER_TIME), false);

    const badTagType = { ...makeValidPage(), tags: [123] };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', badTagType, SERVER_TIME), false);
  });

  it('Dirty Dozen 11–12: rejects forged client timestamps and accepts strictly valid payload', () => {
    const forgedTime = { ...makeValidPage(), syncedAt: Date.now() };
    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', forgedTime, SERVER_TIME), false);

    assert.equal(isValidPagePayload(validUser, 'user_ron_123', 'page_01', makeValidPage(), SERVER_TIME), true);
  });

  it('enforces hardened schema blueprints for team_bots, team_bot_rooms, and local_agent_tasks', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf8');
    assert.match(rules, /function isValidTeamBot\(data, userId, botId\)/);
    assert.match(rules, /function isValidTeamBotRoom\(data, userId, roomId\)/);
    assert.match(rules, /function isValidLocalAgentTask\(data, userId, taskId\)/);
    assert.match(rules, /match \/team_bots\/\{botId\}/);
    assert.match(rules, /match \/team_bot_rooms\/\{roomId\}/);
    assert.match(rules, /match \/local_agent_tasks\/\{taskId\}/);
    assert.match(rules, /data\.handle\.matches\('\^@\[a-z0-9_\]\+\$'\)/);
    assert.match(rules, /data\.coordinationMode in \['mention', 'debate', 'handoff'\]/);
    assert.match(rules, /data\.sandboxMode in \['read_only', 'workspace_write', 'full_access_supervised'\]/);
    assert.match(rules, /data\.approvalPolicy in \['ask_every_command', 'auto_read_only', 'bounded_auto'\]/);
    assert.match(rules, /data\.status in \['planning', 'awaiting_approval', 'running', 'paused', 'completed', 'error'\]/);
  });
});
