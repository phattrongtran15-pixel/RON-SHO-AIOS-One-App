import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeQrPairingPayload,
  createPinLockRecord,
  generateQrMatrix,
  hashPinSha256,
  validatePinFormat,
  validateQrPairingPayloadSafe,
  verifyPinSha256,
} from './pinAuthSecurity';

test('PIN lock hashes 4-6 digit PIN via Web Crypto SHA-256 and never stores plaintext', async () => {
  assert.equal(validatePinFormat('123').ok, false);
  assert.equal(validatePinFormat('1111').ok, false);
  assert.equal(validatePinFormat('ab12').ok, false);
  assert.equal(validatePinFormat('2580').ok, true);
  assert.equal(validatePinFormat('147258').ok, true);

  const created = await createPinLockRecord('258046', 1000);
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.equal(created.record.hashHex.length, 64);
    assert.ok(!JSON.stringify(created.record).includes('258046'));
    assert.equal(await verifyPinSha256('258046', created.record), true);
    assert.equal(await verifyPinSha256('258045', created.record), false);
    const sameHash = await hashPinSha256('258046', created.record.saltHex);
    assert.equal(sameHash, created.record.hashHex);
  }
});

test('Safe QR pairing payload strips query tokens/userinfo and generates valid square QR matrix', () => {
  const res = buildSafeQrPairingPayload(
    'https://admin:secret123@pc.my-tailnet.ts.net:8443/api/v2?token=TOPSECRET#frag',
    'PC Chính',
    2000,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.payload.origin, 'https://pc.my-tailnet.ts.net:8443');
    assert.equal(res.payload.mode, 'tailscale_origin');
    assert.equal(res.payload.tokenEmbedded, false);
    assert.ok(!res.encodedUrl.includes('TOPSECRET'));
    assert.ok(!res.encodedUrl.includes('secret123'));
    assert.equal(validateQrPairingPayloadSafe(res.encodedUrl).safe, true);

    const matrix = generateQrMatrix(res.encodedUrl);
    assert.ok(matrix.length >= 21 && matrix.length % 4 === 1);
    assert.equal(matrix.length, matrix[0].length);
    // Top-left finder pattern outer dark border
    assert.equal(matrix[0][0], true);
    assert.equal(matrix[0][6], true);
    assert.equal(matrix[6][0], true);
  }

  assert.equal(
    validateQrPairingPayloadSafe('ronsho://pair?origin=http://localhost:8080&token=abc123').safe,
    false,
  );
  assert.equal(buildSafeQrPairingPayload('javascript:alert(1)').ok, false);
});
