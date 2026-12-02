import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPersonalityPreset,
  buildMasterInstructionsBlock,
  createDefaultMasterInstructions,
  estimateMasterInstructionTokens,
  parseAgentsMdImport,
  syncManifestIntoSystemKnowledge,
} from './masterInstructions';
import { buildAppArchitectureManifest } from './appManifest';

test('buildMasterInstructionsBlock respects enabled and individual block toggles', () => {
  const cfg = createDefaultMasterInstructions(1000);
  const full = buildMasterInstructionsBlock(cfg);
  assert.match(full, /Hồ sơ Chủ nhân/);
  assert.match(full, /RON-SHO\.md/);
  assert.match(full, /anh Ron \/ em/);
  assert.ok(estimateMasterInstructionTokens(full) > 50);

  const disabled = buildMasterInstructionsBlock({ ...cfg, enabled: false });
  assert.equal(disabled, '');

  const onlyPersonality = buildMasterInstructionsBlock({
    ...cfg,
    includeOwnerProfile: false,
    includeSystemKnowledge: false,
    includePersonalityStyle: true,
  });
  assert.doesNotMatch(onlyPersonality, /Hồ sơ Chủ nhân/);
  assert.match(onlyPersonality, /Tính cách & Phong cách AI/);
});

test('applyPersonalityPreset updates addressing, critique level and tone', () => {
  const cfg = createDefaultMasterInstructions(1000);
  const updated = applyPersonalityPreset(cfg, 'editor');
  assert.equal(updated.personality.presetId, 'editor');
  assert.equal(updated.personality.critiqueLevel, 'gentle');
  assert.equal(updated.personality.responseLength, 'deep');
});

test('parseAgentsMdImport validates non-empty markdown and syncManifestIntoSystemKnowledge is idempotent', () => {
  const emptyRes = parseAgentsMdImport('   ');
  assert.equal(emptyRes.ok, false);

  const okRes = parseAgentsMdImport('# AGENTS.md\n- Rule 1\n- Rule 2');
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.lineCount, 3);
  }

  const manifest = buildAppArchitectureManifest();
  const once = syncManifestIntoSystemKnowledge('# Base Doc', manifest);
  const twice = syncManifestIntoSystemKnowledge(once, manifest);
  assert.equal(once, twice);
  assert.match(once, new RegExp(manifest.version.replace(/\./g, '\\.')));
});
