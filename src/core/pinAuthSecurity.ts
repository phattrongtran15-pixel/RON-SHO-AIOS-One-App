export interface LocalPinLockRecord {
  enabled: boolean;
  saltHex: string;
  hashHex: string;
  pinLength: number;
  updatedAt: number;
}

export interface SafeQrPairingPayload {
  schema: 'ronsho_remote_pair_v1';
  origin: string;
  label: string;
  mode: 'bridge_pc' | 'tailscale_origin';
  tokenEmbedded: false;
  generatedAt: number;
}

export const PIN_LOCK_STORAGE_KEY = 'ronsho_local_pin_lock_v1';

export function validatePinFormat(pin: string): { ok: boolean; error?: string } {
  const clean = (pin || '').trim();
  if (!/^\d{4,6}$/.test(clean)) {
    return { ok: false, error: 'Mã PIN phải gồm đúng 4 đến 6 chữ số (0–9).' };
  }
  if (/^(\d)\1+$/.test(clean)) {
    return { ok: false, error: 'Tránh dùng mã PIN toàn số giống nhau (VD: 0000, 1111).' };
  }
  return { ok: true };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generatePinSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Hashes a 4–6 digit PIN with a per-device random salt using Web Crypto API SHA-256.
 * Never persists plaintext PIN anywhere.
 */
export async function hashPinSha256(pin: string, saltHex: string): Promise<string> {
  const payload = `ronsho_pin_v1:${saltHex}:${pin.trim()}`;
  const encoded = new TextEncoder().encode(payload);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function createPinLockRecord(
  pin: string,
  now = Date.now(),
): Promise<{ ok: true; record: LocalPinLockRecord } | { ok: false; error: string }> {
  const check = validatePinFormat(pin);
  if (!check.ok) {
    return { ok: false, error: check.error || 'Mã PIN không hợp lệ.' };
  }
  const saltHex = generatePinSaltHex(16);
  const hashHex = await hashPinSha256(pin, saltHex);
  return {
    ok: true,
    record: {
      enabled: true,
      saltHex,
      hashHex,
      pinLength: pin.trim().length,
      updatedAt: now,
    },
  };
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPinSha256(
  pin: string,
  record: LocalPinLockRecord | null | undefined,
): Promise<boolean> {
  if (!record || !record.enabled || !record.saltHex || !record.hashHex) return false;
  const clean = (pin || '').trim();
  if (!/^\d{4,6}$/.test(clean)) return false;
  const computed = await hashPinSha256(clean, record.saltHex);
  return constantTimeEqualHex(computed, record.hashHex);
}

export function loadLocalPinLockRecord(): LocalPinLockRecord | null {
  try {
    const raw = window.localStorage.getItem(PIN_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalPinLockRecord>;
    if (
      parsed &&
      parsed.enabled === true &&
      typeof parsed.saltHex === 'string' &&
      typeof parsed.hashHex === 'string' &&
      parsed.hashHex.length === 64
    ) {
      return {
        enabled: true,
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        pinLength: typeof parsed.pinLength === 'number' ? parsed.pinLength : 4,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocalPinLockRecord(record: LocalPinLockRecord | null): void {
  try {
    if (!record || !record.enabled) {
      window.localStorage.removeItem(PIN_LOCK_STORAGE_KEY);
      return;
    }
    // Strip any accidental non-schema keys to guarantee plaintext PIN is never stored
    const safe: LocalPinLockRecord = {
      enabled: true,
      saltHex: record.saltHex,
      hashHex: record.hashHex,
      pinLength: record.pinLength,
      updatedAt: record.updatedAt,
    };
    window.localStorage.setItem(PIN_LOCK_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Builds a safe Mobile Remote Pairing payload containing ONLY the sanitized HTTP(S) origin.
 * Strips username, password, query params, fragments, and explicitly forbids embedding tokens.
 */
export function buildSafeQrPairingPayload(
  rawUrl: string,
  label = 'RON-SHO Bridge PC',
  now = Date.now(),
): { ok: true; payload: SafeQrPairingPayload; encodedUrl: string } | { ok: false; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Chưa cấu hình địa chỉ Bridge PC hoặc Tailscale (VD: http://100.x.y.z:8080 hoặc https://pc.tailnet.ts.net).',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Địa chỉ Bridge/Tailscale không đúng định dạng URL hợp lệ.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Chỉ hỗ trợ giao thức http:// hoặc https:// cho ghép nối từ xa.' };
  }

  // Strictly origin-only: no credentials, no pathname secrets, no query token, no hash
  const safeOrigin = `${parsed.protocol}//${parsed.host}`;
  const isTailscale = /\.ts\.net$/i.test(parsed.hostname) || /^100\./.test(parsed.hostname);
  const payload: SafeQrPairingPayload = {
    schema: 'ronsho_remote_pair_v1',
    origin: safeOrigin,
    label: label.trim().slice(0, 48) || 'RON-SHO Bridge PC',
    mode: isTailscale ? 'tailscale_origin' : 'bridge_pc',
    tokenEmbedded: false,
    generatedAt: now,
  };

  // Compact pairing URI for mobile scanning (origin-only, never embeds secret tokens)
  const encodedUrl = `ronsho://pair?origin=${encodeURIComponent(safeOrigin)}&mode=${payload.mode}`;
  return { ok: true, payload, encodedUrl };
}

export function validateQrPairingPayloadSafe(rawText: string): { safe: boolean; reason?: string } {
  const lower = (rawText || '').toLowerCase();
  if (/(token|secret|password|apikey|api_key|bearer|aiza[0-9a-z_-]{20,}|sk-[0-9a-z_-]{15,})/i.test(lower)) {
    return {
      safe: false,
      reason: 'Phát hiện chuỗi giống khóa bí mật/token trong QR — bị chặn theo chuẩn an toàn V5.1.',
    };
  }
  if (/@/.test(rawText) && /^https?:\/\/[^/]*@/.test(rawText)) {
    return {
      safe: false,
      reason: 'URL chứa thông tin đăng nhập (userinfo@host) — không được phép nhúng vào QR.',
    };
  }
  return { safe: true };
}

/* ============================================================================
 * Minimal Pure TypeScript ISO/IEC 18004 QR Code Generator (Byte Mode, ECC L)
 * Supports Versions 1..6 (up to 134 UTF-8 bytes) — zero external dependencies.
 * ============================================================================ */

const QR_ECC_L_SPEC: ReadonlyArray<{
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  alignment: number[];
}> = [
  { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, alignment: [] },
  { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, alignment: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, eccCodewords: 26, alignment: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, eccCodewords: 18, alignment: [6, 34] },
];

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    z ^= ((y >> i) & 1) * x;
  }
  return z;
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
    root = gfMul(root, 2);
  }
  return poly.slice(1);
}

function rsComputeRemainder(data: number[], degree: number): number[] {
  const gen = rsGeneratorPoly(degree);
  const rem = new Array<number>(degree).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift()!;
    rem.push(0);
    for (let i = 0; i < degree; i += 1) {
      rem[i] ^= gfMul(gen[i], factor);
    }
  }
  return rem;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text.slice(0, 130)));
  // Byte mode overhead: 4 bits mode + 8 bits length + 4 bits terminator = 2 bytes
  const spec =
    QR_ECC_L_SPEC.find((s) => bytes.length + 2 <= s.dataCodewords) ??
    QR_ECC_L_SPEC[QR_ECC_L_SPEC.length - 1];

  const payloadBytes = bytes.slice(0, spec.dataCodewords - 2);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(payloadBytes.length, 8);
  for (const b of payloadBytes) pushBits(b, 8);

  const maxBits = spec.dataCodewords * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j += 1) val = (val << 1) | bits[i + j];
    dataCodewords.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.dataCodewords) {
    dataCodewords.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  // Version 6 ECC-L has 2 blocks of 68 data + 18 ecc; versions 1..5 have 1 block
  let allCodewords: number[];
  if (spec.version === 6) {
    const b1 = dataCodewords.slice(0, 68);
    const b2 = dataCodewords.slice(68, 136);
    const e1 = rsComputeRemainder(b1, 18);
    const e2 = rsComputeRemainder(b2, 18);
    allCodewords = [];
    for (let i = 0; i < 68; i += 1) {
      allCodewords.push(b1[i], b2[i]);
    }
    for (let i = 0; i < 18; i += 1) {
      allCodewords.push(e1[i], e2[i]);
    }
  } else {
    const ecc = rsComputeRemainder(dataCodewords, spec.eccCodewords);
    allCodewords = [...dataCodewords, ...ecc];
  }

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark;
    isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of spec.alignment) {
    for (const ac of spec.alignment) {
      if (isFunc[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  setFunc(size - 8, 8, true);
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }

  // Place data bits in zigzag
  const bitStream: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i -= 1) bitStream.push((cw >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (c < 0 || isFunc[row][c]) continue;
        const bit = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
        bitIdx += 1;
        // Mask 0: (row + col) % 2 === 0
        const masked = ((row + c) % 2 === 0 ? 1 : 0) ^ bit;
        modules[row][c] = masked === 1;
      }
    }
    upward = !upward;
  }

  // Write Format Information for ECC Level L (01) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x77C4
  const fmtBits = 0x77c4;
  for (let i = 0; i <= 5; i += 1) setFunc(8, i, ((fmtBits >> (14 - i)) & 1) === 1);
  setFunc(8, 7, ((fmtBits >> 8) & 1) === 1);
  setFunc(8, 8, ((fmtBits >> 7) & 1) === 1);
  setFunc(7, 8, ((fmtBits >> 6) & 1) === 1);
  for (let i = 0; i <= 5; i += 1) setFunc(5 - i, 8, ((fmtBits >> (5 - i)) & 1) === 1);

  for (let i = 0; i < 8; i += 1) setFunc(8, size - 1 - i, ((fmtBits >> i) & 1) === 1);
  for (let i = 0; i < 7; i += 1) setFunc(size - 7 + i, 8, ((fmtBits >> (14 - i)) & 1) === 1);

  return modules;
}
