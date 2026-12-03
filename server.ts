import 'dotenv/config';
import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import express from 'express';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  assertBridgeOriginLock,
  canAccessAutomationJob,
  isPrivateOrLoopbackHost,
  sanitizeAutomationJobForList,
  validateProxyDestination,
  validateProxyRedirectHop,
  type ProxyTargetKind,
} from './src/core/securityPolicy.ts';
import {
  mergeStreamModelParts,
  type BackendCheckpointsPayload,
} from './src/core/shipCheckpoints.ts';
import {
  buildAppArchitectureManifest,
  type ManifestApiRoute,
} from './src/core/appManifest.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliFlag(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1);
  }
  return undefined;
}

const isProd = process.env.NODE_ENV === 'production';
const cliPort = Number(parseCliFlag('--port'));
const PORT =
  (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 0) ||
  (!isProd ? Number(process.env.DEFAULT_APP_PORT) || 3000 : Number(process.env.PORT) || 3000);
const HOST = parseCliFlag('--host') || '0.0.0.0';

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

function resolveChatModel(requested: unknown, enableWebSearch: boolean): string {
  const raw = typeof requested === 'string' ? requested.trim() : '';
  if (enableWebSearch) {
    // Search grounding uses gemini-4-hydrogen by default unless another Gemini 4 model is selected
    if (ALLOWED_CHAT_MODELS.has(raw) && raw.startsWith('gemini-4-')) {
      return raw;
    }
    return 'gemini-4-hydrogen';
  }
  if (ALLOWED_CHAT_MODELS.has(raw)) {
    return raw;
  }
  return 'gemini-4-hydrogen';
}

function createGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : 'Lỗi không xác định khi gọi Gemini API.';
  const lower = raw.toLowerCase();
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Đã đạt giới hạn hạn mức hoặc mô hình này yêu cầu khóa API trả phí. Anh có thể chọn khóa API trả phí trong Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message:
        'Khóa Gemini API chưa hợp lệ hoặc chưa có quyền truy cập mô hình này. Kiểm tra lại trong Settings > Secrets.',
    };
  }
  return { status: 500, message: raw };
}

// Consistent HMAC signing key for single-use Human Approval Receipts across Cloud Run instances
const APPROVAL_KEY_MODE: 'env_secret' | 'derived_consistent' = process.env.APPROVAL_SIGNING_KEY?.trim()
  ? 'env_secret'
  : 'derived_consistent';
const APPROVAL_SIGNING_KEY =
  process.env.APPROVAL_SIGNING_KEY?.trim() ||
  crypto
    .createHash('sha256')
    .update(
      `ron-sho-approval-v2:${process.env.GEMINI_API_KEY?.trim() || ''}:${firebaseConfig.projectId || 'local'}`,
    )
    .digest('hex');
const APPROVAL_TTL_MS = 5 * 60 * 1000;
const usedApprovalNonces = new Map<string, number>();

const PROXY_TIMEOUT_MS = 45000;
const PROXY_MAX_REDIRECTS = 3;
const PROXY_MAX_BODY_CHARS = 250000;
const LIVE_HEARTBEAT_MS = 25000;
const LIVE_MAX_CONNECTIONS = 20;
const LIVE_MAX_DURATION_MS = 15 * 60 * 1000;

interface GuardedRequest extends express.Request {
  callerKey?: string;
  callerUid?: string | null;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneRateBuckets(now = Date.now()) {
  if (rateBuckets.size < 500) return;
  for (const [k, b] of rateBuckets.entries()) {
    if (b.resetAt <= now) rateBuckets.delete(k);
  }
}

function createApiGuard(maxPerMinute: number) {
  return async (req: GuardedRequest, res: express.Response, next: express.NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      let callerUid: string | null = null;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        if (token) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            callerUid = decoded.uid;
          } catch {
            res.status(401).json({
              ok: false,
              error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
            });
            return;
          }
        }
      }

      if (process.env.REQUIRE_AUTH_FOR_AUTOMATION === 'true' && !callerUid) {
        res.status(401).json({
          ok: false,
          error: 'Yêu cầu đăng nhập Google để sử dụng tính năng tự động hóa trên máy chủ.',
        });
        return;
      }

      // Reject cross-origin requests that do not originate from the RON-SHO app client
      const clientHeader = String(req.headers['x-ron-client'] || '');
      const secFetchSite = String(req.headers['sec-fetch-site'] || '');
      const origin = String(req.headers.origin || '');
      const host = String(req.headers.host || '');
      const isSameOrigin =
        secFetchSite === 'same-origin' ||
        secFetchSite === 'none' ||
        !origin ||
        (host && origin.includes(host));

      if (!callerUid && clientHeader !== 'ron-sho-web' && !isSameOrigin) {
        res.status(403).json({
          ok: false,
          error: 'Yêu cầu không xuất phát từ ứng dụng RON-SHO hợp lệ.',
        });
        return;
      }

      const callerKey = callerUid ? `uid:${callerUid}` : `ip:${req.ip || req.socket.remoteAddress || 'local'}`;
      req.callerUid = callerUid;
      req.callerKey = callerKey;

      const now = Date.now();
      pruneRateBuckets(now);
      const bucketKey = `${req.baseUrl}${req.path}:${callerKey}`;
      const bucket = rateBuckets.get(bucketKey);
      if (!bucket || bucket.resetAt <= now) {
        rateBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 });
      } else if (bucket.count >= maxPerMinute) {
        res.status(429).json({
          ok: false,
          error: 'Quá giới hạn tần suất gọi API. Vui lòng chờ một lát rồi thử lại.',
        });
        return;
      } else {
        bucket.count += 1;
      }

      next();
    } catch {
      res.status(500).json({ ok: false, error: 'Lỗi kiểm tra quyền truy cập API.' });
    }
  };
}

async function assertResolvedDnsPublic(urlString: string): Promise<{ ok: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { ok: false, reason: 'URL đích không hợp lệ.' };
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isPrivateOrLoopbackHost(host)) {
    return { ok: false, reason: 'Không cho phép Webhook gọi vào địa chỉ nội bộ hoặc loopback.' };
  }
  try {
    const records = await dns.promises.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateOrLoopbackHost(rec.address)) {
        return {
          ok: false,
          reason: `Tên miền "${host}" phân giải tới địa chỉ mạng nội bộ không được phép truy cập qua Webhook.`,
        };
      }
    }
  } catch {
    // Let fetch report DNS resolution failures cleanly if hostname cannot be resolved
  }
  return { ok: true };
}

interface VideoJobOwnerRecord {
  ownerKey: string;
  uri?: string;
  mimeType: string;
  createdAt: number;
}
const videoJobOwners = new Map<string, VideoJobOwnerRecord>();

function pruneVideoJobOwners(now = Date.now()) {
  for (const [id, rec] of videoJobOwners.entries()) {
    if (now - rec.createdAt > 2 * 60 * 60 * 1000) {
      videoJobOwners.delete(id);
    }
  }
}

interface ServerAutomationJob {
  id: string;
  ownerKey: string;
  name: string;
  kind: 'interval' | 'inbound_webhook';
  enabled: boolean;
  intervalMinutes: number;
  actionType: 'gemini_prompt' | 'outbound_webhook';
  promptTemplate: string;
  webhookUrl?: string;
  webhookMethod?: 'GET' | 'POST';
  hookSecret: string;
  lastRunAt?: number;
  lastStatus?: 'ok' | 'error';
  lastSummary?: string;
  createdAt: number;
  updatedAt: number;
}

interface ServerAutomationRun {
  id: string;
  jobId: string;
  jobName: string;
  triggerSource: 'scheduler' | 'inbound_webhook' | 'manual';
  status: 'ok' | 'error';
  summary: string;
  durationMs: number;
  timestamp: number;
}

const AUTOMATION_STORE_PATH = '/tmp/ron-sho-server-automations.json';
const serverAutomationJobs = new Map<string, ServerAutomationJob>();
const serverAutomationRuns: ServerAutomationRun[] = [];

function loadServerAutomationStore() {
  try {
    if (!fs.existsSync(AUTOMATION_STORE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(AUTOMATION_STORE_PATH, 'utf8')) as {
      jobs?: ServerAutomationJob[];
      runs?: ServerAutomationRun[];
    };
    for (const j of raw.jobs ?? []) {
      if (j && j.id) serverAutomationJobs.set(j.id, j);
    }
    if (Array.isArray(raw.runs)) {
      serverAutomationRuns.splice(0, serverAutomationRuns.length, ...raw.runs.slice(0, 50));
    }
  } catch {
    // Ignore store read error on fresh container
  }
}

function persistServerAutomationStore() {
  try {
    fs.writeFileSync(
      AUTOMATION_STORE_PATH,
      JSON.stringify({
        jobs: Array.from(serverAutomationJobs.values()),
        runs: serverAutomationRuns.slice(0, 50),
      }),
      'utf8',
    );
  } catch {
    // Non-fatal in read-only filesystems
  }
}

loadServerAutomationStore();

async function executeServerAutomationJob(
  job: ServerAutomationJob,
  triggerSource: 'scheduler' | 'inbound_webhook' | 'manual',
  inboundPayload?: unknown,
): Promise<ServerAutomationRun> {
  const startedAt = Date.now();
  let status: 'ok' | 'error' = 'ok';
  let summary = '';

  try {
    if (job.actionType === 'outbound_webhook' && job.webhookUrl) {
      const destCheck = validateProxyDestination(job.webhookUrl, { targetKind: 'webhook' });
      if (!destCheck.ok || !destCheck.normalizedUrl) {
        throw new Error(destCheck.reason || 'Địa chỉ Webhook đích không hợp lệ.');
      }
      const dnsCheck = await assertResolvedDnsPublic(destCheck.normalizedUrl);
      if (!dnsCheck.ok) {
        throw new Error(dnsCheck.reason || 'Webhook đích bị chặn bởi lớp kiểm tra DNS.');
      }
      const method = job.webhookMethod === 'GET' ? 'GET' : 'POST';
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 30000);
      try {
        const resp = await fetch(destCheck.normalizedUrl, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body:
            method === 'POST'
              ? JSON.stringify({
                  jobId: job.id,
                  jobName: job.name,
                  triggerSource,
                  prompt: job.promptTemplate,
                  payload: inboundPayload ?? null,
                  timestamp: new Date().toISOString(),
                })
              : undefined,
          signal: controller.signal,
          redirect: 'manual',
        });
        const text = (await resp.text()).slice(0, 800);
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}: ${text || resp.statusText}`);
        }
        summary = `Webhook phản hồi HTTP ${resp.status}: ${text.slice(0, 260) || 'OK'}`;
      } finally {
        clearTimeout(t);
      }
    } else {
      const ai = createGeminiClient();
      if (!ai) {
        throw new Error('Chưa cấu hình khóa Gemini API trên máy chủ.');
      }
      const payloadText = inboundPayload ? `\n\nDữ liệu kích hoạt:\n${JSON.stringify(inboundPayload).slice(0, 4000)}` : '';
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `${job.promptTemplate || 'Tóm tắt trạng thái vận hành hiện tại.'}${payloadText}`,
      });
      summary = (response.text ?? 'Đã hoàn tất chạy tác vụ AI nền.').trim().slice(0, 1200);
    }
  } catch (err: unknown) {
    status = 'error';
    summary = err instanceof Error ? err.message : 'Lỗi thực thi tác vụ nền.';
  }

  const durationMs = Date.now() - startedAt;
  const run: ServerAutomationRun = {
    id: `srun_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    jobId: job.id,
    jobName: job.name,
    triggerSource,
    status,
    summary,
    durationMs,
    timestamp: Date.now(),
  };

  job.lastRunAt = run.timestamp;
  job.lastStatus = status;
  job.lastSummary = summary.slice(0, 400);
  job.updatedAt = run.timestamp;
  serverAutomationJobs.set(job.id, job);
  serverAutomationRuns.unshift(run);
  if (serverAutomationRuns.length > 50) serverAutomationRuns.length = 50;
  persistServerAutomationStore();
  return run;
}

interface SignedApprovalReceiptPayload {
  nonce: string;
  targetKind: ProxyTargetKind;
  method: string;
  url: string;
  exp: number;
}

function pruneExpiredApprovalNonces(now = Date.now()) {
  for (const [nonce, exp] of usedApprovalNonces.entries()) {
    if (exp < now) usedApprovalNonces.delete(nonce);
  }
}

function signApprovalReceipt(payload: SignedApprovalReceiptPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', APPROVAL_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAndConsumeApprovalReceipt(
  token: unknown,
  expected: { targetKind: ProxyTargetKind; method: string; url: string },
): { ok: boolean; reason?: string } {
  if (typeof token !== 'string' || !token.includes('.')) {
    return { ok: false, reason: 'Thiếu biên nhận phê duyệt hợp lệ từ con người.' };
  }
  const [encoded, sig] = token.split('.', 2);
  if (!encoded || !sig) {
    return { ok: false, reason: 'Định dạng biên nhận phê duyệt không hợp lệ.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', APPROVAL_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, reason: 'Chữ ký biên nhận phê duyệt không hợp lệ.' };
  }

  let parsed: SignedApprovalReceiptPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedApprovalReceiptPayload;
  } catch {
    return { ok: false, reason: 'Không thể giải mã biên nhận phê duyệt.' };
  }

  const now = Date.now();
  pruneExpiredApprovalNonces(now);

  if (!parsed.exp || parsed.exp < now) {
    return { ok: false, reason: 'Biên nhận phê duyệt đã hết hạn. Vui lòng xác nhận lại.' };
  }
  if (!parsed.nonce || usedApprovalNonces.has(parsed.nonce)) {
    return { ok: false, reason: 'Biên nhận phê duyệt đã được sử dụng (chỉ dùng một lần).' };
  }
  if (
    parsed.targetKind !== expected.targetKind ||
    parsed.method !== expected.method ||
    parsed.url !== expected.url
  ) {
    return {
      ok: false,
      reason: 'Biên nhận phê duyệt không khớp phương thức hoặc URL đích đang thực thi.',
    };
  }

  usedApprovalNonces.set(parsed.nonce, parsed.exp);
  return { ok: true };
}

const agentFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'call_bridge_pc',
    description:
      'Gửi lệnh hoặc yêu cầu đến máy chủ RON-SHO Bridge PC của người dùng. CHỈ gọi khi người dùng yêu cầu rõ ràng tác vụ trên máy tính Bridge PC. Luôn yêu cầu người dùng phê duyệt trước khi chạy.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        endpoint: {
          type: Type.STRING,
          description: 'Đường dẫn API tương đối trên Bridge PC, ví dụ: /api/v2/chatbot/health hoặc /api/v2/actions/run',
        },
        method: {
          type: Type.STRING,
          description: 'Phương thức HTTP: GET hoặc POST',
        },
        payload: {
          type: Type.STRING,
          description: 'Chuỗi JSON payload (nếu method là POST)',
        },
        reason: {
          type: Type.STRING,
          description: 'Lý do ngắn gọn bằng tiếng Việt giải thích mục đích lệnh này',
        },
      },
      required: ['endpoint', 'method', 'reason'],
    },
  },
  {
    name: 'call_http_webhook',
    description:
      'Gửi yêu cầu HTTP GET hoặc POST tới một Webhook bên ngoài theo yêu cầu của người dùng. Luôn cần người dùng phê duyệt trước khi thực thi.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'URL đầy đủ bắt đầu bằng http:// hoặc https://',
        },
        method: {
          type: Type.STRING,
          description: 'Phương thức HTTP: GET hoặc POST',
        },
        body: {
          type: Type.STRING,
          description: 'Nội dung JSON body (tùy chọn)',
        },
        reason: {
          type: Type.STRING,
          description: 'Mục đích ngắn gọn bằng tiếng Việt',
        },
      },
      required: ['url', 'method', 'reason'],
    },
  },
];

const workspaceDocumentToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'update_document_title',
    description: 'Cập nhật tiêu đề H1 của trang tài liệu đang mở trên Canvas cho chủ nhân.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Tiêu đề mới ngắn gọn, rõ ràng của trang tài liệu',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'replace_document_content',
    description:
      'Viết lại hoặc tái cấu trúc toàn bộ nội dung Markdown của trang tài liệu đang mở (tự động lưu lịch sử phiên bản trước đó). Hỗ trợ đầy đủ H1–H3, bảng Markdown, checklist, khối mã, Callout `> [!NOTE]`, và sơ đồ ```mermaid.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'Toàn bộ nội dung Markdown mới cho trang tài liệu',
        },
        summary: {
          type: Type.STRING,
          description: 'Mô tả ngắn gọn thay đổi đã thực hiện (tiếng Việt)',
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'append_document_section',
    description:
      'Thêm một mục mới (tiêu đề, văn bản, bảng, checklist, callout hoặc khối mã) vào cuối trang tài liệu đang mở mà không ghi đè nội dung cũ.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        heading: {
          type: Type.STRING,
          description: 'Tiêu đề mục mới (tùy chọn, sẽ tự gắn ## nếu chưa có)',
        },
        content: {
          type: Type.STRING,
          description: 'Nội dung Markdown của mục cần bổ sung',
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'patch_document_section',
    description:
      'Chỉnh sửa chính xác một đoạn văn bản hoặc mục cụ thể đang có trong tài liệu hiện tại mà không làm ảnh hưởng đến các phần khác.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_text: {
          type: Type.STRING,
          description: 'Đoạn văn bản gốc cần thay thế (trích chính xác từ tài liệu đang mở)',
        },
        replacement_text: {
          type: Type.STRING,
          description: 'Nội dung mới thay thế cho đoạn đó',
        },
        summary: {
          type: Type.STRING,
          description: 'Mô tả ngắn gọn chỉnh sửa (tiếng Việt)',
        },
      },
      required: ['target_text', 'replacement_text'],
    },
  },
  {
    name: 'insert_diagram_block',
    description:
      'Chèn một sơ đồ luồng Mermaid (`flowchart TD/LR`) hoặc sơ đồ kiến trúc ASCII trực tiếp vào trang tài liệu đang mở.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Tiêu đề mục sơ đồ (ví dụ: Kiến trúc hệ thống)',
        },
        diagram_type: {
          type: Type.STRING,
          description: 'Loại sơ đồ: mermaid hoặc ascii',
        },
        diagram_code: {
          type: Type.STRING,
          description: 'Mã sơ đồ Mermaid (không bọc ```) hoặc sơ đồ khối ASCII',
        },
      },
      required: ['diagram_code'],
    },
  },
  {
    name: 'create_new_document_page',
    description: 'Tạo một trang tài liệu mới hoàn chỉnh trong dự án hiện tại và mở ngay trên Canvas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Tiêu đề trang tài liệu mới',
        },
        content: {
          type: Type.STRING,
          description: 'Nội dung Markdown đầy đủ của trang mới',
        },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'inspect_app_architecture',
    description:
      'Tự soi kiến trúc thật của ứng dụng RON-SHO AIOS One-App (danh sách màn hình Frontend, Express API routes đang hoạt động, bảng lưu trữ Dexie/Firestore và trạng thái runtime) để phân tích lỗi, rà soát lỗ hổng hoặc đề xuất nâng cấp.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: 'Phạm vi cần kiểm tra (ví dụ: all, backend, frontend, storage, runtime)',
        },
      },
    },
  },
];

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '30mb' }));

  const aiApiGuard = createApiGuard(90);
  const strictProxyGuard = createApiGuard(45);
  const automationApiGuard = createApiGuard(60);

  // Background interval scheduler for server-side automation jobs
  setInterval(() => {
    const now = Date.now();
    for (const job of serverAutomationJobs.values()) {
      if (!job.enabled || job.kind !== 'interval' || job.intervalMinutes <= 0) continue;
      const dueMs = job.intervalMinutes * 60 * 1000;
      if (!job.lastRunAt || now - job.lastRunAt >= dueMs) {
        void executeServerAutomationJob(job, 'scheduler');
      }
    }
  }, 30_000).unref?.();

  // 1. Server AI status (honest check without exposing key)
  app.get('/api/ai/status', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const serverGeminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');
    res.json({
      serverGeminiConfigured,
      deploymentMode: 'fullstack_runtime',
      serverTime: new Date().toISOString(),
    });
  });

  // 1b. Self-Aware App Architecture Manifest (live Express route introspection + architecture map)
  app.get('/api/system/manifest', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const serverGeminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');

    const discoveredRoutes: ManifestApiRoute[] = [];
    const routerStack = (app as unknown as { _router?: { stack?: Array<Record<string, unknown>> } })
      ._router?.stack;
    if (Array.isArray(routerStack)) {
      for (const layer of routerStack) {
        const route = layer.route as
          | { path?: string | string[]; methods?: Record<string, boolean> }
          | undefined;
        if (!route?.path) continue;
        const paths = Array.isArray(route.path) ? route.path : [route.path];
        const methods = Object.keys(route.methods ?? {})
          .filter((m) => route.methods?.[m] && m !== '_all')
          .map((m) => m.toUpperCase());
        for (const p of paths) {
          if (typeof p !== 'string' || !p.startsWith('/api/') || p === '/api/*') continue;
          const category: ManifestApiRoute['category'] = p.startsWith('/api/ai')
            ? 'ai'
            : p.startsWith('/api/automation') || p.startsWith('/api/hooks')
              ? 'automation'
              : p.startsWith('/api/bridge') || p.startsWith('/api/ollama')
                ? 'bridge'
                : 'system';
          for (const method of methods) {
            discoveredRoutes.push({ method, path: p, category, status: 'active' });
          }
        }
      }
      discoveredRoutes.push({ method: 'WS', path: '/api/live', category: 'ai', status: 'ws' });
    }

    const manifest = buildAppArchitectureManifest(
      {
        serverGeminiConfigured,
        deploymentMode: 'fullstack-server',
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
      },
      discoveredRoutes.length > 0 ? discoveredRoutes : undefined,
    );

    res.json({ ok: true, manifest });
  });

  // 1c. V5 Convergence — Tier A Artifact Authority Receipts (Case 03 · GP-02 / GP-07)
  const issuedAuthorityReceipts = new Map<string, Record<string, unknown>>();
  app.post('/api/v2/authority/issue-receipt', async (req, res) => {
    try {
      const {
        workId = 'W-AUTO',
        artifactId,
        versionId = 1,
        content = '',
        builderId = 'one_app_builder',
        verifierId = 'core_verifier_gp07',
        note,
      } = req.body ?? {};
      if (!artifactId || typeof artifactId !== 'string') {
        res.status(400).json({ ok: false, error: 'Thiếu artifactId hợp lệ.' });
        return;
      }
      const { issueArtifactReceipt } = await import('./src/core/v5ConvergenceAuthority');
      const receipt = await issueArtifactReceipt({
        receiptId: `rcpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        workId: String(workId),
        artifactId,
        versionId: Number(versionId) || 1,
        content: String(content),
        builderId: String(builderId),
        verifierId: String(verifierId),
        note: typeof note === 'string' ? note : undefined,
      });
      issuedAuthorityReceipts.set(receipt.receiptId, receipt as unknown as Record<string, unknown>);
      res.json({ ok: true, receipt });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi cấp phát authority receipt.',
      });
    }
  });

  // 1d. Phase 2 — Async Multi-Thread Worker Pool + SSE /api/v2/jobs/stream (Plan -> Execute -> Rewind)
  const asyncWorkerJobs = new Map<string, Record<string, unknown>>();
  const sseJobClients = new Set<express.Response>();

  const broadcastJobEvent = (eventName: string, data: Record<string, unknown>) => {
    const payload = `data: ${JSON.stringify({ type: eventName, timestamp: Date.now(), ...data })}\n\n`;
    for (const client of sseJobClients) {
      try {
        client.write(payload);
      } catch {
        sseJobClients.delete(client);
      }
    }
  };

  app.get('/api/v2/jobs', (_req, res) => {
    res.json({ ok: true, dataOrigin: 'SANDBOX_MOCK', jobs: Array.from(asyncWorkerJobs.values()) });
  });

  app.get('/api/v2/jobs/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(
      `data: ${JSON.stringify({
        type: 'snapshot',
        timestamp: Date.now(),
        jobs: Array.from(asyncWorkerJobs.values()),
      })}\n\n`,
    );
    sseJobClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20_000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseJobClients.delete(res);
    });
  });

  const MAX_ASYNC_WORKER_JOBS = 50;
  const recentDispatchFingerprints = new Map<string, { jobId: string; ts: number }>();

  const handleDispatchAsyncJob = async (req: express.Request, res: express.Response) => {
    const {
      workId,
      title = 'Tác vụ Worker song song',
      kind = 'artifact_build',
      workerHint,
      workerId,
      artifactId,
      stepLabels,
    } = req.body ?? {};
    const normalizedKind =
      kind === 'mcp_tool' || kind === 'code_analysis' || kind === 'live_voice_task'
        ? kind
        : 'artifact_build';
    const cleanTitle = String(title).trim() || 'Tác vụ Worker song song';
    const now = Date.now();
    const dedupKey = `${normalizedKind}::${cleanTitle.toLowerCase()}::${artifactId ? String(artifactId) : ''}`;
    for (const [k, v] of recentDispatchFingerprints.entries()) {
      if (now - v.ts > 1500) recentDispatchFingerprints.delete(k);
    }
    const recent = recentDispatchFingerprints.get(dedupKey);
    if (recent && now - recent.ts <= 1500) {
      const existingJob = asyncWorkerJobs.get(recent.jobId);
      if (existingJob) {
        res.status(200).json({
          ok: true,
          deduped: true,
          job_id: recent.jobId,
          job: existingJob,
          dataOrigin: 'SANDBOX_MOCK',
        });
        return;
      }
    }

    const { createOrchestratedWorkerJob, advanceOrchestratedJobStep } = await import(
      './src/core/bridgeLiveClient'
    );
    const jobId = `job_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const job = createOrchestratedWorkerJob({
      jobId,
      workId: workId ? String(workId) : undefined,
      title: cleanTitle,
      kind: normalizedKind,
      workerId: String(workerHint || workerId || `worker_pool_${(asyncWorkerJobs.size % 4) + 1}`),
      artifactId: artifactId ? String(artifactId) : undefined,
      stepLabels: Array.isArray(stepLabels) ? stepLabels.map(String) : undefined,
      dataOrigin: 'SANDBOX_MOCK',
    });

    // Enforce bounded ring buffer (MAX_ASYNC_WORKER_JOBS = 50) to prevent unbounded memory growth
    while (asyncWorkerJobs.size >= MAX_ASYNC_WORKER_JOBS) {
      const oldestKey = asyncWorkerJobs.keys().next().value;
      if (!oldestKey) break;
      asyncWorkerJobs.delete(oldestKey);
    }
    asyncWorkerJobs.set(jobId, job as unknown as Record<string, unknown>);
    recentDispatchFingerprints.set(dedupKey, { jobId, ts: now });
    broadcastJobEvent('job_created', { job });

    // Non-blocking background checkpoint progression so callers receive job_id immediately
    job.steps.forEach((st, idx) => {
      setTimeout(() => {
        const latest = asyncWorkerJobs.get(jobId) as typeof job | undefined;
        if (!latest || latest.status === 'paused' || latest.status === 'failed') return;
        const draftBody =
          idx === job.steps.length - 1
            ? `# ${latest.title}\n\n> **Trạng thái GP-07:** Bản nháp tự sinh bởi \`${latest.workerId}\` (Work \`${latest.workId}\`) — chưa có Verifier độc lập ký.\n\n- **Nguồn thực thi:** ${latest.dataOrigin}\n- **Số checkpoint:** ${latest.checkpointCount + 1}\n- **Bước hoàn tất:** ${latest.steps.map((s) => s.label).join(' → ')}\n`
            : undefined;
        const updated = advanceOrchestratedJobStep(
          latest,
          st.stepId,
          `chk_${jobId}_${idx + 1}`,
          `Hoàn tất [${st.phase}] ${st.label}`,
          draftBody,
        );
        asyncWorkerJobs.set(jobId, updated as unknown as Record<string, unknown>);
        broadcastJobEvent('job_progress', { job: updated });
      }, (idx + 1) * 1100);
    });

    res.status(202).json({ ok: true, job_id: jobId, job, dataOrigin: 'SANDBOX_MOCK' });
  };

  app.post('/api/v2/jobs', (req, res) => {
    void handleDispatchAsyncJob(req, res);
  });

  app.post('/api/v2/jobs/dispatch', (req, res) => {
    void handleDispatchAsyncJob(req, res);
  });

  app.post('/api/v2/jobs/:jobId/pause', async (req, res) => {
    const existing = asyncWorkerJobs.get(req.params.jobId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy job_id.' });
      return;
    }
    const { applyJobControlTransition } = await import('./src/core/bridgeLiveClient');
    const action = req.body?.action === 'resume' ? 'resume' : 'pause';
    const updated = applyJobControlTransition(existing as never, action);
    asyncWorkerJobs.set(req.params.jobId, updated as unknown as Record<string, unknown>);
    broadcastJobEvent('job_paused', { job: updated });
    res.json({ ok: true, job: updated, dataOrigin: updated.dataOrigin });
  });

  app.post('/api/v2/jobs/:jobId/checkpoint', async (req, res) => {
    const existing = asyncWorkerJobs.get(req.params.jobId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy job_id.' });
      return;
    }
    const { applyJobControlTransition } = await import('./src/core/bridgeLiveClient');
    const note = typeof req.body?.note === 'string' ? req.body.note : 'Lưu thủ công từ Worker Drawer';
    const updated = applyJobControlTransition(existing as never, 'checkpoint', { note });
    asyncWorkerJobs.set(req.params.jobId, updated as unknown as Record<string, unknown>);
    broadcastJobEvent('job_checkpoint', { job: updated });
    res.json({ ok: true, job: updated, dataOrigin: updated.dataOrigin });
  });

  app.post('/api/v2/jobs/:jobId/handoff', async (req, res) => {
    const existing = asyncWorkerJobs.get(req.params.jobId);
    if (!existing) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy job_id.' });
      return;
    }
    const { applyJobControlTransition } = await import('./src/core/bridgeLiveClient');
    const nextWorkerId = String(req.body?.nextWorkerId || `worker_recovery_${Date.now() % 100}`);
    const note = String(req.body?.reason || req.body?.note || 'Execution Recovery từ checkpoint gần nhất');
    const updated = applyJobControlTransition(existing as never, 'handoff', { nextWorkerId, note });
    asyncWorkerJobs.set(req.params.jobId, updated as unknown as Record<string, unknown>);
    broadcastJobEvent('job_handoff', { job: updated });
    res.json({ ok: true, job: updated, dataOrigin: updated.dataOrigin });
  });

  // 1e. V5 Convergence — Tier D Sensory Hub Unified Ingestion API (Audio VAD + Visual + Kill Switch)
  let serverSensoryState = {
    killSwitchActive: false,
    audioVadEnabled: false,
    vadThresholdDb: -38,
    visualChannelMode: 'off',
    eventsCount: 0,
  };

  app.get('/api/v2/sensory/status', (_req, res) => {
    res.json({ ok: true, state: serverSensoryState });
  });

  app.post('/api/v2/sensory/kill-switch', (req, res) => {
    const active = Boolean(req.body?.active);
    serverSensoryState = {
      ...serverSensoryState,
      killSwitchActive: active,
      audioVadEnabled: active ? false : serverSensoryState.audioVadEnabled,
      visualChannelMode: active ? 'off' : serverSensoryState.visualChannelMode,
    };
    res.json({ ok: true, state: serverSensoryState });
  });

  app.post('/api/v2/sensory/audio', async (req, res) => {
    const { evaluateSensoryAudioFrame } = await import('./src/core/v5ConvergenceRuntime');
    const rmsDb = Number(req.body?.rmsDb ?? -60);
    const verdict = evaluateSensoryAudioFrame({
      rmsDb,
      vadThresholdDb: serverSensoryState.vadThresholdDb,
      killSwitchActive: serverSensoryState.killSwitchActive,
    });
    if (verdict.accepted) serverSensoryState.eventsCount += 1;
    res.status(verdict.accepted ? 200 : 202).json({ ok: true, ...verdict });
  });

  app.post('/api/v2/sensory/visual', (req, res) => {
    if (serverSensoryState.killSwitchActive) {
      res.status(403).json({
        ok: false,
        accepted: false,
        reason: 'KILL_SWITCH_ACTIVE: Từ chối nhận khung hình khi đang ngắt quyền riêng tư.',
      });
      return;
    }
    serverSensoryState.eventsCount += 1;
    res.json({
      ok: true,
      accepted: true,
      channel: String(req.body?.channel || 'mobile_webrtc'),
      receivedAt: Date.now(),
    });
  });

  // 1a. Live Backend Ship Readiness Checkpoints diagnostics
  app.get('/api/health/checkpoints', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const serverGeminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');
    const payload: BackendCheckpointsPayload = {
      ok: true,
      checkedAt: new Date().toISOString(),
      serverGeminiConfigured,
      approvalKeyMode: APPROVAL_KEY_MODE,
      rateLimitEnabled: true,
      authGuardEnabled: true,
      proxyTimeoutMs: PROXY_TIMEOUT_MS,
      proxyMaxRedirects: PROXY_MAX_REDIRECTS,
      proxyMaxBodyChars: PROXY_MAX_BODY_CHARS,
      dnsRebindingGuard: true,
      sseCloseAbortGuard: true,
      streamPartsMergeEnabled: true,
      liveHeartbeatMs: LIVE_HEARTBEAT_MS,
      liveMaxConnections: LIVE_MAX_CONNECTIONS,
      videoStreamingEnabled: true,
      jsonErrorHandlerEnabled: true,
      automationSchedulerActive: true,
      activeAutomationJobs: Array.from(serverAutomationJobs.values()).filter((j) => j.enabled).length,
      recentBackgroundRuns: serverAutomationRuns.length,
    };
    res.json(payload);
  });

  // 1b. Issue single-use server-signed Human Approval Receipt before external webhook / Bridge execution
  app.post('/api/approvals/issue', strictProxyGuard, (req, res) => {
    const {
      url,
      method = 'GET',
      targetKind = 'webhook',
      allowedBridgeOrigin,
      allowedOllamaOrigin,
    } = req.body ?? {};

    const kind: ProxyTargetKind =
      targetKind === 'bridge_action' ||
      targetKind === 'ollama_chat' ||
      targetKind === 'health_ping'
        ? targetKind
        : 'webhook';

    const allowedMethod = String(method).toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(allowedMethod)) {
      res.status(400).json({ ok: false, error: 'Phương thức HTTP không được hỗ trợ.' });
      return;
    }

    const validation = validateProxyDestination(String(url || ''), {
      targetKind: kind,
      allowedBridgeOrigin: typeof allowedBridgeOrigin === 'string' ? allowedBridgeOrigin : null,
      allowedOllamaOrigin: typeof allowedOllamaOrigin === 'string' ? allowedOllamaOrigin : null,
    });
    if (!validation.ok || !validation.normalizedUrl) {
      res.status(403).json({ ok: false, error: validation.reason || 'Địa chỉ đích bị chặn.' });
      return;
    }

    const exp = Date.now() + APPROVAL_TTL_MS;
    const receipt = signApprovalReceipt({
      nonce: crypto.randomBytes(16).toString('hex'),
      targetKind: kind,
      method: allowedMethod,
      url: validation.normalizedUrl,
      exp,
    });

    res.json({
      ok: true,
      receipt,
      expiresAt: exp,
      normalizedUrl: validation.normalizedUrl,
    });
  });

  // 1c. Server-side Scheduled Jobs & Inbound Webhook Receiver (/api/hooks/:hookId)
  app.get('/api/automation/jobs', automationApiGuard, (req: GuardedRequest, res) => {
    const callerKey = req.callerKey || 'ip:local';
    const ownedJobs = Array.from(serverAutomationJobs.values())
      .filter((j) => canAccessAutomationJob(j.ownerKey, callerKey))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const jobIds = new Set(ownedJobs.map((j) => j.id));
    const jobs = ownedJobs.map((j) => sanitizeAutomationJobForList(j));
    const runs = serverAutomationRuns.filter((r) => jobIds.has(r.jobId)).slice(0, 30);
    res.json({ ok: true, jobs, runs });
  });

  app.post('/api/automation/jobs', automationApiGuard, (req: GuardedRequest, res) => {
    const callerKey = req.callerKey || 'ip:local';
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 140) : '';
    if (!name) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập tên tác vụ tự động.' });
      return;
    }
    const kind = body.kind === 'inbound_webhook' ? 'inbound_webhook' : 'interval';
    const actionType = body.actionType === 'outbound_webhook' ? 'outbound_webhook' : 'gemini_prompt';
    const intervalMinutes = kind === 'interval' ? Math.max(1, Math.min(1440, Number(body.intervalMinutes) || 60)) : 0;
    const webhookUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';

    if (actionType === 'outbound_webhook') {
      const destCheck = validateProxyDestination(webhookUrl, { targetKind: 'webhook' });
      if (!destCheck.ok) {
        res.status(400).json({ ok: false, error: destCheck.reason || 'Webhook đích không hợp lệ.' });
        return;
      }
    }

    const existingId = typeof body.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.id) ? body.id : null;
    const existing = existingId ? serverAutomationJobs.get(existingId) : undefined;
    if (existing && !canAccessAutomationJob(existing.ownerKey, callerKey)) {
      res.status(403).json({ ok: false, error: 'Không có quyền thao tác tác vụ này.' });
      return;
    }

    const now = Date.now();
    const id = existing ? existing.id : `sjob_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const job: ServerAutomationJob = {
      id,
      ownerKey: existing?.ownerKey || callerKey,
      name,
      kind,
      enabled: body.enabled !== false,
      intervalMinutes,
      actionType,
      promptTemplate: typeof body.promptTemplate === 'string' ? body.promptTemplate.slice(0, 8000) : '',
      webhookUrl: webhookUrl || undefined,
      webhookMethod: body.webhookMethod === 'GET' ? 'GET' : 'POST',
      hookSecret: existing?.hookSecret || `ronhook_${crypto.randomBytes(16).toString('hex')}`,
      lastRunAt: existing?.lastRunAt,
      lastStatus: existing?.lastStatus,
      lastSummary: existing?.lastSummary,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    serverAutomationJobs.set(id, job);
    persistServerAutomationStore();
    // Return full hookSecret ONLY once upon creation; mask it on subsequent updates.
    res.json({
      ok: true,
      job: existing ? sanitizeAutomationJobForList(job) : job,
      secretVisibleOnce: !existing,
      hookPath: `/api/hooks/${id}`,
    });
  });

  app.delete('/api/automation/jobs/:id', automationApiGuard, (req: GuardedRequest, res) => {
    const callerKey = req.callerKey || 'ip:local';
    const id = String(req.params.id || '').trim();
    const job = serverAutomationJobs.get(id);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tác vụ cần xóa.' });
      return;
    }
    if (!canAccessAutomationJob(job.ownerKey, callerKey)) {
      res.status(403).json({ ok: false, error: 'Không có quyền thao tác tác vụ này.' });
      return;
    }
    serverAutomationJobs.delete(id);
    persistServerAutomationStore();
    res.json({ ok: true });
  });

  app.post('/api/automation/jobs/:id/run', automationApiGuard, async (req: GuardedRequest, res) => {
    const callerKey = req.callerKey || 'ip:local';
    const id = String(req.params.id || '').trim();
    const job = serverAutomationJobs.get(id);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tác vụ cần chạy.' });
      return;
    }
    if (!canAccessAutomationJob(job.ownerKey, callerKey)) {
      res.status(403).json({ ok: false, error: 'Không có quyền thao tác tác vụ này.' });
      return;
    }
    const run = await executeServerAutomationJob(job, 'manual', req.body?.payload);
    res.json({ ok: run.status === 'ok', run, job: sanitizeAutomationJobForList(job) });
  });

  // Public Inbound Webhook endpoint authenticated via X-RON-HOOK-SECRET (works even when browser is closed)
  app.post('/api/hooks/:hookId', async (req, res) => {
    const hookId = String(req.params.hookId || '').trim();
    const job = serverAutomationJobs.get(hookId);
    if (!job || !job.enabled) {
      res.status(404).json({ ok: false, error: 'Inbound webhook không tồn tại hoặc đang tắt.' });
      return;
    }
    const provided = String(req.headers['x-ron-hook-secret'] || '').trim();
    const providedBuf = Buffer.from(provided);
    const expectedBuf = Buffer.from(job.hookSecret);
    if (
      !provided ||
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      res.status(401).json({ ok: false, error: 'Thiếu hoặc sai khóa xác thực X-RON-HOOK-SECRET.' });
      return;
    }
    const run = await executeServerAutomationJob(job, 'inbound_webhook', req.body);
    res.status(run.status === 'ok' ? 200 : 502).json({
      ok: run.status === 'ok',
      runId: run.id,
      status: run.status,
      summary: run.summary,
      durationMs: run.durationMs,
    });
  });

  // 2. Gemini SSE streaming chat & Search Grounding endpoint
  app.post('/api/ai/stream', aiApiGuard, async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({
        error: 'Chưa cấu hình khóa Gemini API trên máy chủ.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const {
      model = 'gemini-4-hydrogen',
      contents = [],
      systemInstruction = '',
      enableWebSearch = false,
      enableTools = false,
      enableDocumentTools = true,
    } = req.body ?? {};

    const resolvedModel = resolveChatModel(model, Boolean(enableWebSearch));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const tools: Array<Record<string, unknown>> = [];
      let toolConfig: Record<string, unknown> | undefined;

      const activeDecls: FunctionDeclaration[] = [];
      if (enableDocumentTools !== false) {
        activeDecls.push(...workspaceDocumentToolDeclarations);
      }
      if (enableTools) {
        activeDecls.push(...agentFunctionDeclarations);
      }

      if (enableWebSearch && activeDecls.length > 0) {
        tools.push({ googleSearch: {} });
        tools.push({ functionDeclarations: activeDecls });
        toolConfig = { includeServerSideToolInvocations: true };
      } else if (enableWebSearch) {
        tools.push({ googleSearch: {} });
      } else if (activeDecls.length > 0) {
        tools.push({ functionDeclarations: activeDecls });
      }

      const config: Record<string, unknown> = {};
      if (systemInstruction && String(systemInstruction).trim()) {
        config.systemInstruction = String(systemInstruction);
      }
      if (tools.length > 0) {
        config.tools = tools;
      }
      if (toolConfig) {
        config.toolConfig = toolConfig;
      }

      const stream = await ai.models.generateContentStream({
        model: resolvedModel,
        contents,
        config,
      });

      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
      });

      const collectedSources = new Map<string, { title: string; uri: string }>();
      const collectedQueries = new Set<string>();
      const collectedFunctionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
      let accumulatedModelParts: Array<Record<string, unknown>> = [];

      for await (const chunk of stream) {
        if (clientClosed || res.writableEnded) break;

        if (chunk.text) {
          writeEvent({ type: 'chunk', text: chunk.text });
        }

        const candidate = chunk.candidates?.[0];
        if (candidate?.content?.parts) {
          accumulatedModelParts = mergeStreamModelParts(
            accumulatedModelParts,
            candidate.content.parts,
          );
        }

        const grounding = candidate?.groundingMetadata;
        if (grounding?.groundingChunks) {
          for (const gChunk of grounding.groundingChunks) {
            const web = (gChunk as { web?: { uri?: string; title?: string } }).web;
            if (web?.uri) {
              collectedSources.set(web.uri, {
                uri: web.uri,
                title: web.title || web.uri,
              });
            }
          }
        }
        if (grounding?.webSearchQueries) {
          for (const q of grounding.webSearchQueries) {
            if (q) collectedQueries.add(q);
          }
        }

        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            if (fc.name) {
              collectedFunctionCalls.push({
                id: fc.id,
                name: fc.name,
                args: (fc.args as Record<string, unknown>) || {},
              });
            }
          }
        }
      }

      if (clientClosed || res.writableEnded) {
        return;
      }

      if (collectedSources.size > 0 || collectedQueries.size > 0) {
        writeEvent({
          type: 'grounding',
          sources: Array.from(collectedSources.values()),
          queries: Array.from(collectedQueries.values()),
        });
      }

      if (collectedFunctionCalls.length > 0) {
        writeEvent({
          type: 'functionCalls',
          calls: collectedFunctionCalls,
          modelParts: accumulatedModelParts.length > 0 ? accumulatedModelParts : undefined,
        });
      }

      writeEvent({ type: 'done', modelUsed: resolvedModel });
      res.end();
    } catch (err: unknown) {
      if (!res.writableEnded) {
        const formatted = formatGeminiError(err);
        writeEvent({ type: 'error', message: formatted.message });
        res.end();
      }
    }
  });

  // 3. Audio Transcription endpoint using gemini-3.5-transcribe
  app.post('/api/ai/transcribe', aiApiGuard, async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({ error: 'Chưa cấu hình khóa Gemini API trên máy chủ.' });
      return;
    }

    const { audioBase64, mimeType, prompt } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
      res.status(400).json({ error: 'Thiếu dữ liệu âm thanh để chuyển thành văn bản.' });
      return;
    }

    const cleanMime = typeof mimeType === 'string' && /^audio\/[a-z0-9.+-]+/i.test(mimeType)
      ? mimeType.split(';')[0].trim()
      : 'audio/webm';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBase64.trim(),
              },
            },
            {
              text:
                typeof prompt === 'string' && prompt.trim()
                  ? prompt.trim()
                  : 'Chuyển đoạn ghi âm này sang văn bản chính xác bằng ngôn ngữ được nói (ưu tiên tiếng Việt nếu người nói dùng tiếng Việt), giữ nguyên dấu câu tự nhiên và chỉ trả về nội dung văn bản đã chép.',
            },
          ],
        },
      });

      res.json({
        text: (response.text ?? '').trim(),
        model: 'gemini-3.5-transcribe',
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Image Create & Edit endpoint using gemini-nano-banana-2.1 (Interactions API)
  app.post('/api/ai/image', aiApiGuard, async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({ error: 'Chưa cấu hình khóa Gemini API trên máy chủ.' });
      return;
    }

    const {
      prompt,
      aspectRatio = '1:1',
      imageSize = '1K',
      sourceImageBase64,
      sourceMimeType = 'image/png',
    } = req.body ?? {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập mô tả để tạo hoặc chỉnh sửa ảnh.' });
      return;
    }

    const validRatios = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);
    const safeRatio = validRatios.has(String(aspectRatio)) ? String(aspectRatio) : '1:1';
    const validSizes = new Set(['1K', '2K', '4K']);
    const safeSize = validSizes.has(String(imageSize)) ? String(imageSize) : '1K';

    try {
      const hasSource = typeof sourceImageBase64 === 'string' && sourceImageBase64.trim().length > 0;
      const safeSourceMime =
        typeof sourceMimeType === 'string' && /^image\/[a-z0-9.+-]+$/i.test(sourceMimeType)
          ? sourceMimeType
          : 'image/png';

      const inputPayload = hasSource
        ? [
            {
              type: 'image' as const,
              data: sourceImageBase64.trim(),
              mime_type: safeSourceMime,
            },
            {
              type: 'text' as const,
              text: prompt.trim(),
            },
          ]
        : prompt.trim();

      const interaction = await ai.interactions.create({
        model: 'gemini-nano-banana-2.1',
        input: inputPayload,
        response_modalities: ['image', 'text'],
        generation_config: {
          image_config: {
            aspect_ratio: safeRatio,
            image_size: safeSize,
          },
        },
      } as Parameters<typeof ai.interactions.create>[0]);

      let imageData: string | undefined;
      let imageMime = 'image/png';
      let captionText = '';

      const outImg = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
      if (outImg?.data) {
        imageData = outImg.data;
        imageMime = outImg.mime_type || 'image/png';
      }

      const steps = (interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }> }> }).steps ?? [];
      for (const step of steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const item of step.content) {
            if (!imageData && item.type === 'image' && item.data) {
              imageData = item.data;
              imageMime = item.mime_type || 'image/png';
            }
            if (item.type === 'text' && item.text) {
              captionText += item.text;
            }
          }
        }
      }

      if (!imageData) {
        res.status(502).json({
          error: captionText || 'Mô hình không trả về dữ liệu hình ảnh. Hãy thử diễn đạt chi tiết hơn.',
        });
        return;
      }

      res.json({
        imageUrl: `data:${imageMime};base64,${imageData}`,
        mimeType: imageMime,
        caption: captionText.trim(),
        model: 'gemini-nano-banana-2.1',
        aspectRatio: safeRatio,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Video Generation endpoint using gemini-omni-1.2-flash (Interactions API, 16:9 or 9:16)
  app.post('/api/ai/video', aiApiGuard, async (req: GuardedRequest, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({ error: 'Chưa cấu hình khóa Gemini API trên máy chủ.' });
      return;
    }

    const { prompt, aspectRatio = '16:9', duration = '5s' } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập mô tả cảnh quay để tạo video.' });
      return;
    }

    const safeRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
    const validDurations = new Set(['5s', '8s', '10s']);
    const safeDuration = validDurations.has(String(duration)) ? String(duration) : '5s';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-omni-1.2-flash',
        input: prompt.trim(),
        background: true,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: safeRatio,
          duration: safeDuration,
          resolution: '720p',
        },
      } as Parameters<typeof ai.interactions.create>[0]);

      const raw = interaction as { id?: string; status?: string };
      if (raw.id) {
        pruneVideoJobOwners();
        videoJobOwners.set(raw.id, {
          ownerKey: req.callerKey || 'ip:local',
          mimeType: 'video/mp4',
          createdAt: Date.now(),
        });
      }
      res.json({
        interactionId: raw.id,
        status: raw.status || 'in_progress',
        model: 'gemini-omni-1.2-flash',
        aspectRatio: safeRatio,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Poll Video Generation status (enforces caller ownership & returns stream URL instead of RAM-heavy Base64)
  app.get('/api/ai/video/:id', aiApiGuard, async (req: GuardedRequest, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(400).json({ error: 'Chưa cấu hình khóa Gemini API trên máy chủ.' });
      return;
    }

    const interactionId = String(req.params.id || '').trim();
    if (!interactionId || !/^[a-zA-Z0-9._-]+$/.test(interactionId)) {
      res.status(400).json({ error: 'Mã phiên tạo video không hợp lệ.' });
      return;
    }

    const owned = videoJobOwners.get(interactionId);
    if (owned && req.callerKey && owned.ownerKey !== req.callerKey) {
      res.status(403).json({ error: 'Không có quyền truy cập phiên tạo video này.' });
      return;
    }

    try {
      const interaction = await ai.interactions.get(interactionId);
      const raw = interaction as {
        status?: string;
        output_video?: { data?: string; uri?: string; mime_type?: string };
        error?: { message?: string };
      };

      const status = String(raw.status || 'in_progress').toLowerCase();
      if (status === 'failed' || status === 'cancelled') {
        res.json({
          status: 'failed',
          error: raw.error?.message || 'Quá trình tạo video thất bại.',
        });
        return;
      }

      if (status === 'completed' || raw.output_video?.data || raw.output_video?.uri) {
        const videoPart = raw.output_video;
        const mimeType = videoPart?.mime_type || 'video/mp4';

        if (videoPart?.uri) {
          videoJobOwners.set(interactionId, {
            ownerKey: owned?.ownerKey || req.callerKey || 'ip:local',
            uri: videoPart.uri,
            mimeType,
            createdAt: owned?.createdAt || Date.now(),
          });
          res.json({
            status: 'completed',
            videoUrl: `/api/ai/video/${encodeURIComponent(interactionId)}/content`,
            mimeType,
          });
          return;
        }

        if (videoPart?.data) {
          res.json({
            status: 'completed',
            videoUrl: `data:${mimeType};base64,${videoPart.data}`,
            mimeType,
          });
          return;
        }
      }

      res.json({ status: 'in_progress' });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6b. Binary video stream endpoint (avoids loading entire MP4 into Base64 RAM JSON)
  app.get('/api/ai/video/:id/content', aiApiGuard, async (req: GuardedRequest, res) => {
    const interactionId = String(req.params.id || '').trim();
    if (!interactionId || !/^[a-zA-Z0-9._-]+$/.test(interactionId)) {
      res.status(400).json({ error: 'Mã video không hợp lệ.' });
      return;
    }
    const owned = videoJobOwners.get(interactionId);
    if (!owned || !owned.uri) {
      res.status(404).json({ error: 'Video đã hết hạn hoặc không tồn tại.' });
      return;
    }
    if (req.callerKey && owned.ownerKey !== req.callerKey) {
      res.status(403).json({ error: 'Không có quyền tải video này.' });
      return;
    }

    try {
      const key = process.env.GEMINI_API_KEY?.trim() || '';
      const sep = owned.uri.includes('?') ? '&' : '?';
      const fetchUrl = key ? `${owned.uri}${sep}key=${encodeURIComponent(key)}` : owned.uri;
      const upstream = await fetch(fetchUrl);
      if (!upstream.ok || !upstream.body) {
        res.status(502).json({ error: 'Không thể phát luồng video từ máy chủ Gemini.' });
        return;
      }
      res.setHeader('Content-Type', owned.mimeType || 'video/mp4');
      res.setHeader('Cache-Control', 'private, max-age=1800');
      const nodeStream = Readable.fromWeb(upstream.body as never);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Lỗi truyền tải luồng video.' });
      }
    }
  });

  // Workspace cloud sync runs exclusively via Firestore (src/core/cloudSync.ts) to prevent split-brain storage.


  // 8. Hardened HTTP proxy with egress validation, DNS IP check, safe redirect loop (3 hops), 45s timeout & 250KB cap
  app.post('/api/proxy/http', strictProxyGuard, async (req, res) => {
    const {
      url,
      method = 'GET',
      headers = {},
      body,
      targetKind = 'webhook',
      allowedBridgeOrigin,
      allowedOllamaOrigin,
      approvalReceipt,
    } = req.body ?? {};

    if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
      res.status(400).json({ ok: false, error: 'URL phải bắt đầu bằng http:// hoặc https://' });
      return;
    }

    const kind: ProxyTargetKind =
      targetKind === 'bridge_action' ||
      targetKind === 'ollama_chat' ||
      targetKind === 'health_ping'
        ? targetKind
        : 'webhook';

    const allowedMethod = String(method).toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(allowedMethod)) {
      res.status(400).json({ ok: false, error: 'Phương thức HTTP không được hỗ trợ.' });
      return;
    }

    if (kind === 'health_ping' && allowedMethod !== 'GET') {
      res.status(403).json({
        ok: false,
        status: 403,
        statusText: 'FORBIDDEN_METHOD',
        durationMs: 0,
        body: '',
        error: 'Kiểm tra kết nối (health_ping) chỉ được phép dùng phương thức GET.',
      });
      return;
    }

    const destinationCheck = validateProxyDestination(url.trim(), {
      targetKind: kind,
      allowedBridgeOrigin: typeof allowedBridgeOrigin === 'string' ? allowedBridgeOrigin : null,
      allowedOllamaOrigin: typeof allowedOllamaOrigin === 'string' ? allowedOllamaOrigin : null,
    });
    if (!destinationCheck.ok || !destinationCheck.normalizedUrl) {
      res.status(403).json({
        ok: false,
        status: 403,
        statusText: 'FORBIDDEN_DESTINATION',
        durationMs: 0,
        body: '',
        error: destinationCheck.reason || 'Địa chỉ đích không được phép truy cập.',
      });
      return;
    }

    // Optional server-enforced allowlist for Bridge / Ollama origins in production
    const envBridgeAllow = (process.env.ALLOWED_BRIDGE_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (kind === 'bridge_action' && envBridgeAllow.length > 0) {
      const origin = new URL(destinationCheck.normalizedUrl).origin.toLowerCase();
      if (!envBridgeAllow.includes(origin)) {
        res.status(403).json({
          ok: false,
          status: 403,
          statusText: 'FORBIDDEN_BRIDGE_ORIGIN',
          durationMs: 0,
          body: '',
          error: 'Origin Bridge PC không nằm trong danh sách cho phép của máy chủ.',
        });
        return;
      }
    }

    const safeHeaders: Record<string, string> = {};
    if (headers && typeof headers === 'object') {
      for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
        if (typeof v === 'string') safeHeaders[k] = v;
      }
    }

    // Never allow X-RON-BRIDGE-TOKEN to leave the configured Bridge PC origin
    const tokenLock = assertBridgeOriginLock(
      destinationCheck.normalizedUrl,
      safeHeaders,
      typeof allowedBridgeOrigin === 'string' ? allowedBridgeOrigin : null,
    );
    if (!tokenLock.ok) {
      res.status(403).json({
        ok: false,
        status: 403,
        statusText: 'FORBIDDEN_ORIGIN_MISMATCH',
        durationMs: 0,
        body: '',
        error: tokenLock.reason || 'Chặn gửi khóa xác thực sang máy chủ không hợp lệ.',
      });
      return;
    }

    // Require single-use server-signed Human Approval Receipt for outbound webhooks & Bridge actions
    if (kind === 'webhook' || kind === 'bridge_action') {
      const approvalCheck = verifyAndConsumeApprovalReceipt(approvalReceipt, {
        targetKind: kind,
        method: allowedMethod,
        url: destinationCheck.normalizedUrl,
      });
      if (!approvalCheck.ok) {
        res.status(403).json({
          ok: false,
          status: 403,
          statusText: 'APPROVAL_REQUIRED',
          durationMs: 0,
          body: '',
          error: approvalCheck.reason || 'Yêu cầu biên nhận phê duyệt hợp lệ trước khi gọi ra ngoài.',
        });
        return;
      }
    }

    // DNS IP check for external webhooks (blocks hostnames resolving to private/loopback/metadata IPs)
    if (kind === 'webhook') {
      const dnsCheck = await assertResolvedDnsPublic(destinationCheck.normalizedUrl);
      if (!dnsCheck.ok) {
        res.status(403).json({
          ok: false,
          status: 403,
          statusText: 'FORBIDDEN_DNS_TARGET',
          durationMs: 0,
          body: '',
          error: dnsCheck.reason || 'Địa chỉ đích bị chặn sau bước phân giải DNS.',
        });
        return;
      }
    }

    const controller = new AbortController();
    const effectiveTimeoutMs = kind === 'health_ping' ? Math.min(PROXY_TIMEOUT_MS, 3_500) : PROXY_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
    const startedAt = Date.now();

    try {
      let currentUrl = destinationCheck.normalizedUrl;
      let currentMethod = allowedMethod;
      let currentHeaders: Record<string, string> = { ...safeHeaders };
      let currentBody: string | undefined =
        currentMethod !== 'GET' && body !== undefined && body !== ''
          ? typeof body === 'string'
            ? body
            : JSON.stringify(body)
          : undefined;

      if (currentBody !== undefined && !Object.keys(currentHeaders).some((k) => k.toLowerCase() === 'content-type')) {
        currentHeaders['Content-Type'] = 'application/json';
      }

      let upstream: Response | null = null;
      let redirectCount = 0;

      while (true) {
        const fetchOpts: RequestInit = {
          method: currentMethod,
          headers: currentHeaders,
          signal: controller.signal,
          redirect: 'manual',
        };
        if (currentMethod !== 'GET' && currentBody !== undefined) {
          fetchOpts.body = currentBody;
        }

        upstream = await fetch(currentUrl, fetchOpts);

        if ([301, 302, 303, 307, 308].includes(upstream.status)) {
          const loc = upstream.headers.get('location') || '';
          if (redirectCount >= PROXY_MAX_REDIRECTS) {
            res.status(502).json({
              ok: false,
              status: upstream.status,
              statusText: 'TOO_MANY_REDIRECTS',
              durationMs: Date.now() - startedAt,
              body: '',
              error: `Máy chủ đích chuyển hướng quá ${PROXY_MAX_REDIRECTS} lần.`,
            });
            return;
          }

          const hopCheck = validateProxyRedirectHop(currentUrl, loc, {
            targetKind: kind,
            allowedBridgeOrigin: typeof allowedBridgeOrigin === 'string' ? allowedBridgeOrigin : null,
            allowedOllamaOrigin: typeof allowedOllamaOrigin === 'string' ? allowedOllamaOrigin : null,
          });
          if (!hopCheck.ok || !hopCheck.normalizedUrl) {
            res.status(403).json({
              ok: false,
              status: 403,
              statusText: 'FORBIDDEN_REDIRECT_TARGET',
              durationMs: Date.now() - startedAt,
              body: '',
              error: hopCheck.reason || 'Chặn chuyển hướng tới địa chỉ không hợp lệ.',
            });
            return;
          }

          if (kind === 'webhook') {
            const hopDns = await assertResolvedDnsPublic(hopCheck.normalizedUrl);
            if (!hopDns.ok) {
              res.status(403).json({
                ok: false,
                status: 403,
                statusText: 'FORBIDDEN_DNS_TARGET',
                durationMs: Date.now() - startedAt,
                body: '',
                error: hopDns.reason || 'Chặn chuyển hướng tới địa chỉ nội bộ.',
              });
              return;
            }
          }

          // Strip sensitive credentials if redirect crosses origin boundary
          if (new URL(hopCheck.normalizedUrl).origin !== new URL(currentUrl).origin) {
            const cleaned: Record<string, string> = {};
            for (const [hk, hv] of Object.entries(currentHeaders)) {
              const lower = hk.toLowerCase();
              if (lower === 'authorization' || lower === 'cookie' || lower === 'x-ron-bridge-token') continue;
              cleaned[hk] = hv;
            }
            currentHeaders = cleaned;
          }

          if (upstream.status === 303 || ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')) {
            currentMethod = 'GET';
            currentBody = undefined;
          }

          currentUrl = hopCheck.normalizedUrl;
          redirectCount += 1;
          continue;
        }
        break;
      }

      const text = await upstream.text();
      const durationMs = Date.now() - startedAt;
      const truncated = text.length > PROXY_MAX_BODY_CHARS;

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
        durationMs,
        body: truncated ? text.slice(0, PROXY_MAX_BODY_CHARS) : text,
        truncated,
        redirectCount,
      });
    } catch (err: unknown) {
      const durationMs = Date.now() - startedAt;
      const reason =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `Quá thời gian chờ phản hồi (${PROXY_TIMEOUT_MS / 1000} giây).`
            : err.message
          : 'Không thể kết nối tới máy chủ đích.';
      res.json({
        ok: false,
        status: 0,
        statusText: 'NETWORK_ERROR',
        durationMs,
        error: reason,
        body: '',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // Structured JSON error middleware for /api/* (handles malformed JSON, entity too large, etc.)
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as { status?: number; type?: string; message?: string };
    const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    const message =
      e?.type === 'entity.too.large'
        ? 'Dữ liệu gửi lên vượt quá giới hạn cho phép (tối đa 30MB).'
        : e?.type === 'entity.parse.failed'
          ? 'Định dạng JSON gửi lên không hợp lệ.'
          : e?.message || 'Lỗi xử lý yêu cầu API.';
    res.status(status).json({ ok: false, error: message });
  });

  // Dedicated Excel download route with proper OOXML MIME type & attachment header
  app.get('/RON-SHO_Danh_Muc_Tinh_Nang_Va_Test_UAT.xlsx', (_req, res) => {
    const fileName = 'RON-SHO_Danh_Muc_Tinh_Nang_Va_Test_UAT.xlsx';
    const candidatePaths = [
      path.resolve(__dirname, 'public', fileName),
      path.resolve(__dirname, 'dist', fileName),
    ];
    const existing = candidatePaths.find((p) => fs.existsSync(p));
    if (!existing) {
      res.status(404).json({ error: 'Chưa tìm thấy tệp Excel UAT trên máy chủ.' });
      return;
    }
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(existing);
  });

  // Catch-all 404 JSON for unmatched /api/* routes (prevents SPA HTML 200 on removed/invalid endpoints)
  app.all(['/api', '/api/*'], (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint không tồn tại.' });
  });

  // Frontend serving (Vite dev middleware or static dist)
  if (!isProd) {
    // When HMR is disabled in middleware mode, serve a zero-WebSocket /@vite/client
    // module that preserves CSS injection (updateStyle/removeStyle) and HMR context APIs
    // without opening a failing WebSocket connection to port 24678.
    const NOOP_VITE_CLIENT_JS = `
const sheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = void 0; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

export class ErrorOverlay extends HTMLElement {}
`;
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NOOP_VITE_CLIENT_JS);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // 9. WebSocket bridge for Gemini Live API (gemini-3.8-live Bidi Audio + Video) with Heartbeat & Connection Cap
  const wss = new WebSocketServer({ server, path: '/api/live' });
  let activeLiveConnections = 0;

  wss.on('connection', (clientWs: WebSocket) => {
    if (activeLiveConnections >= LIVE_MAX_CONNECTIONS) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: `Hệ thống đang đạt tối đa ${LIVE_MAX_CONNECTIONS} phiên giọng nói trực tiếp cùng lúc. Vui lòng thử lại sau.`,
          }),
        );
      }
      clientWs.close();
      return;
    }

    activeLiveConnections += 1;
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosing = false;
    let isAlive = true;

    const sendClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanupTimersAndSession = () => {
      clearInterval(heartbeatTimer);
      clearTimeout(maxDurationTimer);
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on('pong', () => {
      isAlive = true;
    });

    const heartbeatTimer = setInterval(() => {
      if (!isAlive) {
        clientWs.terminate();
        return;
      }
      isAlive = false;
      try {
        clientWs.ping();
      } catch {
        clientWs.terminate();
      }
    }, LIVE_HEARTBEAT_MS);

    const maxDurationTimer = setTimeout(() => {
      sendClient({
        type: 'error',
        message: 'Phiên giọng nói trực tiếp đã đạt giới hạn 15 phút. Anh có thể kết nối lại ngay.',
      });
      clientWs.close();
    }, LIVE_MAX_DURATION_MS);

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          systemInstruction?: string;
          voiceName?: string;
          data?: string;
          text?: string;
        };

        if (msg.type === 'init') {
          const ai = createGeminiClient();
          if (!ai) {
            sendClient({
              type: 'error',
              message: 'Chưa cấu hình khóa Gemini API trên máy chủ để kết nối Live API.',
            });
            clientWs.close();
            return;
          }

          try {
            liveSession = await ai.live.connect({
              model: 'gemini-3.8-live',
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: msg.voiceName || 'Zephyr',
                    },
                  },
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                systemInstruction:
                  msg.systemInstruction ||
                  'Bạn là trợ lý giọng nói RON-SHO. Trả lời bằng tiếng Việt tự nhiên, ngắn gọn, rõ ràng và súc tích.',
              },
              callbacks: {
                onopen: () => {
                  sendClient({ type: 'ready' });
                },
                onmessage: (serverMsg: LiveServerMessage) => {
                  const content = serverMsg.serverContent;
                  if (content?.inputTranscription?.text) {
                    sendClient({
                      type: 'inputTranscript',
                      text: content.inputTranscription.text,
                    });
                  }
                  if (content?.outputTranscription?.text) {
                    sendClient({
                      type: 'outputTranscript',
                      text: content.outputTranscription.text,
                    });
                  }
                  if (content?.interrupted) {
                    sendClient({ type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    sendClient({ type: 'turnComplete' });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      sendClient({
                        type: 'audio',
                        data: part.inlineData.data,
                      });
                    }
                  }
                },
                onerror: (err: unknown) => {
                  const rawDetail = err instanceof Error ? err.message : 'Lỗi kết nối Gemini Live API.';
                  const friendly = rawDetail.includes('404')
                    ? 'Khóa API hiện tại chưa được cấp quyền mô hình giọng nói trực tiếp (Live API 404). Hãy kiểm tra cấu hình khóa API trả phí.'
                    : rawDetail;
                  sendClient({ type: 'error', message: friendly });
                },
                onclose: () => {
                  if (!isClosing) {
                    sendClient({ type: 'closed' });
                  }
                },
              },
            });
          } catch (connectErr: unknown) {
            const rawDetail =
              connectErr instanceof Error
                ? connectErr.message
                : 'Không thể khởi tạo phiên Gemini Live API.';
            const friendly = rawDetail.includes('404')
              ? 'Mô hình giọng nói trực tiếp (Live API) chưa khả dụng với khóa API hiện tại (HTTP 404).'
              : rawDetail;
            sendClient({ type: 'error', message: friendly });
            clientWs.close();
          }
          return;
        }

        if (!liveSession) return;

        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && msg.data) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Gói dữ liệu Live không hợp lệ.';
        sendClient({ type: 'error', message });
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      activeLiveConnections = Math.max(0, activeLiveConnections - 1);
      cleanupTimersAndSession();
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`RON-SHO AIOS server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
