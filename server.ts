import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  deleteMediaAssetForUser,
  deletePageForUser,
  getWorkspaceForUser,
  saveMediaAssetForUser,
  upsertPageForUser,
  upsertProjectForUser,
  upsertSessionForUser,
} from './src/db/workspace.ts';
import {
  assertBridgeOriginLock,
  validateProxyDestination,
  type ProxyTargetKind,
} from './src/core/securityPolicy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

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

// Server-side ephemeral HMAC signing key for single-use Human Approval Receipts
const APPROVAL_SIGNING_KEY =
  process.env.APPROVAL_SIGNING_KEY?.trim() || crypto.randomBytes(32).toString('hex');
const APPROVAL_TTL_MS = 5 * 60 * 1000;
const usedApprovalNonces = new Map<string, number>();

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
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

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

  // 1b. Issue single-use server-signed Human Approval Receipt before external webhook / Bridge execution
  app.post('/api/approvals/issue', (req, res) => {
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

  // 2. Gemini SSE streaming chat & Search Grounding endpoint
  app.post('/api/ai/stream', async (req, res) => {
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

      const collectedSources = new Map<string, { title: string; uri: string }>();
      const collectedQueries = new Set<string>();
      const collectedFunctionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
      let lastModelParts: unknown[] | undefined;

      for await (const chunk of stream) {
        if (res.writableEnded) break;

        if (chunk.text) {
          writeEvent({ type: 'chunk', text: chunk.text });
        }

        const candidate = chunk.candidates?.[0];
        if (candidate?.content?.parts) {
          lastModelParts = candidate.content.parts;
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
          modelParts: lastModelParts,
        });
      }

      writeEvent({ type: 'done', modelUsed: resolvedModel });
      res.end();
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      writeEvent({ type: 'error', message: formatted.message });
      res.end();
    }
  });

  // 3. Audio Transcription endpoint using gemini-3.5-transcribe
  app.post('/api/ai/transcribe', async (req, res) => {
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
  app.post('/api/ai/image', async (req, res) => {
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
  app.post('/api/ai/video', async (req, res) => {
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

  // 6. Poll Video Generation status
  app.get('/api/ai/video/:id', async (req, res) => {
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

        if (videoPart?.data) {
          res.json({
            status: 'completed',
            videoUrl: `data:${mimeType};base64,${videoPart.data}`,
            mimeType,
          });
          return;
        }

        if (videoPart?.uri) {
          const key = process.env.GEMINI_API_KEY?.trim() || '';
          const sep = videoPart.uri.includes('?') ? '&' : '?';
          const fetchUrl = key ? `${videoPart.uri}${sep}key=${encodeURIComponent(key)}` : videoPart.uri;
          const upstream = await fetch(fetchUrl);
          if (!upstream.ok) {
            res.status(502).json({ status: 'failed', error: 'Không thể tải tệp video từ máy chủ Gemini.' });
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.json({
            status: 'completed',
            videoUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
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

  // 7. Authenticated Cloud SQL PostgreSQL Workspace Sync APIs
  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await getWorkspaceForUser(req.user!.uid);
      res.json(snapshot);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể tải dữ liệu đồng bộ.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/workspace/projects', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body ?? {};
    if (typeof body.id !== 'string' || typeof body.name !== 'string') {
      res.status(400).json({ error: 'Dữ liệu dự án không hợp lệ.' });
      return;
    }
    try {
      await upsertProjectForUser(req.user!.uid, {
        id: body.id.slice(0, 120),
        name: body.name.slice(0, 200),
        description: typeof body.description === 'string' ? body.description.slice(0, 1000) : '',
        createdAt: Number(body.createdAt) || Date.now(),
        updatedAt: Number(body.updatedAt) || Date.now(),
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lưu dự án.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/workspace/pages', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body ?? {};
    if (typeof body.id !== 'string') {
      res.status(400).json({ error: 'Dữ liệu trang tài liệu không hợp lệ.' });
      return;
    }
    try {
      await upsertPageForUser(req.user!.uid, {
        id: body.id.slice(0, 120),
        projectId: typeof body.projectId === 'string' ? body.projectId.slice(0, 120) : null,
        title: typeof body.title === 'string' ? body.title.slice(0, 300) : '',
        content: typeof body.content === 'string' ? body.content : '',
        pinned: Boolean(body.pinned),
        versions: Array.isArray(body.versions) ? body.versions.slice(-20) : [],
        createdAt: Number(body.createdAt) || Date.now(),
        updatedAt: Number(body.updatedAt) || Date.now(),
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lưu trang tài liệu.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/workspace/pages/:id', requireAuth, async (req: AuthRequest, res) => {
    const pageId = String(req.params.id || '').trim();
    if (!pageId) {
      res.status(400).json({ error: 'Thiếu mã trang cần xóa.' });
      return;
    }
    try {
      await deletePageForUser(req.user!.uid, pageId);
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể xóa trang tài liệu.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/workspace/sessions', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body ?? {};
    if (typeof body.id !== 'string') {
      res.status(400).json({ error: 'Dữ liệu hội thoại không hợp lệ.' });
      return;
    }
    try {
      await upsertSessionForUser(req.user!.uid, {
        id: body.id.slice(0, 120),
        projectId: typeof body.projectId === 'string' ? body.projectId.slice(0, 120) : null,
        title: typeof body.title === 'string' ? body.title.slice(0, 300) : 'Hội thoại Co-Pilot mới',
        pinned: Boolean(body.pinned),
        messages: Array.isArray(body.messages) ? body.messages : [],
        draft: typeof body.draft === 'string' ? body.draft : '',
        model: typeof body.model === 'string' ? body.model : 'gemini-4-hydrogen',
        roleId: typeof body.roleId === 'string' ? body.roleId : null,
        webSearchEnabled: Boolean(body.webSearchEnabled),
        strictSourcesOnly: Boolean(body.strictSourcesOnly),
        activeContextIds: Array.isArray(body.activeContextIds) ? body.activeContextIds : [],
        createdAt: Number(body.createdAt) || Date.now(),
        updatedAt: Number(body.updatedAt) || Date.now(),
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lưu phiên hội thoại.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/workspace/media', requireAuth, async (req: AuthRequest, res) => {
    const body = req.body ?? {};
    if (
      typeof body.id !== 'string' ||
      !['image', 'video', 'transcript'].includes(String(body.kind)) ||
      typeof body.contentUrl !== 'string'
    ) {
      res.status(400).json({ error: 'Dữ liệu media không hợp lệ.' });
      return;
    }
    try {
      await saveMediaAssetForUser(req.user!.uid, {
        id: body.id.slice(0, 120),
        kind: body.kind,
        prompt: typeof body.prompt === 'string' ? body.prompt.slice(0, 2000) : '',
        model: typeof body.model === 'string' ? body.model.slice(0, 120) : '',
        aspectRatio: typeof body.aspectRatio === 'string' ? body.aspectRatio.slice(0, 20) : null,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : null,
        contentUrl: body.contentUrl,
        createdAt: Number(body.createdAt) || Date.now(),
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lưu nội dung media.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/workspace/media/:id', requireAuth, async (req: AuthRequest, res) => {
    const assetId = String(req.params.id || '').trim();
    if (!assetId) {
      res.status(400).json({ error: 'Thiếu mã nội dung cần xóa.' });
      return;
    }
    try {
      await deleteMediaAssetForUser(req.user!.uid, assetId);
      res.json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể xóa nội dung media.';
      res.status(500).json({ error: message });
    }
  });

  // 8. Hardened HTTP proxy with egress validation, Bridge token origin locking, and signed approval receipts
  app.post('/api/proxy/http', async (req, res) => {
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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const startedAt = Date.now();

    try {
      const fetchOpts: RequestInit = {
        method: allowedMethod,
        headers: safeHeaders,
        signal: controller.signal,
        redirect: 'error',
      };
      if (allowedMethod !== 'GET' && body !== undefined && body !== '') {
        fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
        if (!Object.keys(safeHeaders).some((k) => k.toLowerCase() === 'content-type')) {
          (fetchOpts.headers as Record<string, string>)['Content-Type'] = 'application/json';
        }
      }

      const upstream = await fetch(destinationCheck.normalizedUrl, fetchOpts);
      const text = await upstream.text();
      const durationMs = Date.now() - startedAt;

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
        durationMs,
        body: text.slice(0, 50000),
      });
    } catch (err: unknown) {
      const durationMs = Date.now() - startedAt;
      const reason =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Quá thời gian chờ phản hồi (15 giây).'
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

  // 9. WebSocket bridge for Gemini Live API (gemini-3.8-live Bidi Audio + Video)
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosing = false;

    const sendClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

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
                  const detail = err instanceof Error ? err.message : 'Lỗi kết nối Gemini Live API.';
                  sendClient({ type: 'error', message: detail });
                },
                onclose: () => {
                  if (!isClosing) {
                    sendClient({ type: 'closed' });
                  }
                },
              },
            });
          } catch (connectErr: unknown) {
            const detail =
              connectErr instanceof Error
                ? connectErr.message
                : 'Không thể khởi tạo phiên Gemini Live API.';
            sendClient({ type: 'error', message: detail });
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
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RON-SHO AIOS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
