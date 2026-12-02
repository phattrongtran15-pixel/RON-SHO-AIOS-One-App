import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import { auth } from '../lib/firebase';
import { isStaticHostedOrigin, resolveAutoModel } from './logic';
import type { ProxyTargetKind } from './securityPolicy';
import {
  mergeStreamModelParts,
  type BackendCheckpointsPayload,
} from './shipCheckpoints';
import type {
  AppSettings,
  ChatMessage,
  GeminiModelId,
  GroundingSource,
  PendingApproval,
} from './types';

async function getApiHeaders(includeJsonContentType = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'X-RON-CLIENT': 'ron-sho-web',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Continue without bearer token if auth refresh fails
  }
  return headers;
}

const BROWSER_AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'call_bridge_pc',
    description:
      'Gửi lệnh đến RON-SHO Bridge PC của người dùng (luôn yêu cầu người dùng phê duyệt trước khi chạy).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        endpoint: { type: Type.STRING, description: 'Đường dẫn API tương đối trên Bridge PC' },
        method: { type: Type.STRING, description: 'GET hoặc POST' },
        payload: { type: Type.STRING, description: 'Chuỗi JSON payload (nếu POST)' },
        reason: { type: Type.STRING, description: 'Lý do ngắn gọn bằng tiếng Việt' },
      },
      required: ['endpoint', 'method', 'reason'],
    },
  },
  {
    name: 'call_http_webhook',
    description:
      'Gửi yêu cầu HTTP GET/POST tới Webhook bên ngoài (luôn cần người dùng phê duyệt trước khi chạy).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'URL đầy đủ bắt đầu bằng http:// hoặc https://' },
        method: { type: Type.STRING, description: 'GET hoặc POST' },
        body: { type: Type.STRING, description: 'Nội dung JSON body (tùy chọn)' },
        reason: { type: Type.STRING, description: 'Mục đích ngắn gọn bằng tiếng Việt' },
      },
      required: ['url', 'method', 'reason'],
    },
  },
];

export const WORKSPACE_DOCUMENT_TOOL_NAMES = new Set([
  'update_document_title',
  'replace_document_content',
  'append_document_section',
  'patch_document_section',
  'insert_diagram_block',
  'create_new_document_page',
  'inspect_app_architecture',
]);

const BROWSER_DOCUMENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'update_document_title',
    description: 'Cập nhật tiêu đề H1 của trang tài liệu đang mở trên Canvas cho chủ nhân.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Tiêu đề mới của trang tài liệu' },
      },
      required: ['title'],
    },
  },
  {
    name: 'replace_document_content',
    description:
      'Viết lại hoặc tái cấu trúc toàn bộ nội dung Markdown của trang tài liệu đang mở (tự động lưu lịch sử phiên bản).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING, description: 'Nội dung Markdown mới cho trang' },
        summary: { type: Type.STRING, description: 'Mô tả ngắn gọn thay đổi' },
      },
      required: ['content'],
    },
  },
  {
    name: 'append_document_section',
    description: 'Thêm một mục mới vào cuối trang tài liệu đang mở.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        heading: { type: Type.STRING, description: 'Tiêu đề mục mới (tùy chọn)' },
        content: { type: Type.STRING, description: 'Nội dung Markdown cần thêm' },
      },
      required: ['content'],
    },
  },
  {
    name: 'patch_document_section',
    description: 'Chỉnh sửa chính xác một đoạn văn bản cụ thể trong tài liệu hiện tại.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_text: { type: Type.STRING, description: 'Đoạn văn bản gốc cần thay thế' },
        replacement_text: { type: Type.STRING, description: 'Đoạn văn bản mới' },
        summary: { type: Type.STRING, description: 'Mô tả ngắn gọn thay đổi' },
      },
      required: ['target_text', 'replacement_text'],
    },
  },
  {
    name: 'insert_diagram_block',
    description: 'Chèn sơ đồ luồng Mermaid (flowchart TD/LR) hoặc sơ đồ kiến trúc ASCII vào trang.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Tiêu đề mục sơ đồ' },
        diagram_type: { type: Type.STRING, description: 'mermaid hoặc ascii' },
        diagram_code: { type: Type.STRING, description: 'Nội dung sơ đồ' },
      },
      required: ['diagram_code'],
    },
  },
  {
    name: 'create_new_document_page',
    description: 'Tạo một trang tài liệu mới và mở ngay trên Canvas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Tiêu đề trang mới' },
        content: { type: Type.STRING, description: 'Nội dung Markdown trang mới' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'inspect_app_architecture',
    description:
      'Tự soi kiến trúc thật của ứng dụng RON-SHO AIOS One-App (Frontend modules, Express API routes, Dexie/Firestore storage và runtime) để phân tích lỗi hoặc đề xuất nâng cấp.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: { type: Type.STRING, description: 'Phạm vi kiểm tra: all, frontend, backend, storage, runtime' },
      },
    },
  },
];

export class MissingApiKeyError extends Error {
  readonly code = 'MISSING_API_KEY';
  constructor(
    message = 'Chưa cấu hình Gemini API Key. Mở Cài đặt để nhập khóa API cục bộ và bắt đầu trò chuyện.',
  ) {
    super(message);
    this.name = 'MissingApiKeyError';
  }
}

export const GEMINI_MODELS: Array<{ id: GeminiModelId; label: string; note: string }> = [
  { id: 'auto', label: 'Auto', note: 'Tự chọn Flash hỏi nhanh · Carbon phân tích sâu' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', note: 'Tổng quát & Tìm kiếm Web' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', note: 'Phản hồi siêu nhanh' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', note: 'Tác vụ tương tác phức tạp' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', note: 'Suy luận chiều sâu' },
];

export interface ServerAiStatus {
  serverGeminiConfigured: boolean;
  isStaticHost?: boolean;
  deploymentMode?: 'fullstack_runtime' | 'static_frontend';
  serverTime?: string;
}

export function isRunningOnStaticHost(): boolean {
  const envFlag =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_STATIC_MODE as string | undefined)
      : undefined;
  return isStaticHostedOrigin(undefined, undefined, envFlag);
}

export async function fetchServerAiStatus(): Promise<ServerAiStatus> {
  // Never fire /api/ai/status on GitHub Pages or static hosts (eliminates 404 console errors)
  if (isRunningOnStaticHost()) {
    return {
      serverGeminiConfigured: false,
      isStaticHost: true,
      deploymentMode: 'static_frontend',
    };
  }
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) {
      return {
        serverGeminiConfigured: false,
        isStaticHost: res.status === 404,
        deploymentMode: res.status === 404 ? 'static_frontend' : 'fullstack_runtime',
      };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        serverGeminiConfigured: false,
        isStaticHost: true,
        deploymentMode: 'static_frontend',
      };
    }
    return (await res.json()) as ServerAiStatus;
  } catch {
    return { serverGeminiConfigured: false, isStaticHost: false };
  }
}

export interface HttpProxyResult {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  body: string;
  truncated?: boolean;
  redirectCount?: number;
  error?: string;
}

export async function issueServerApprovalReceipt(params: {
  url: string;
  method: string;
  targetKind: ProxyTargetKind;
  allowedBridgeOrigin?: string | null;
  allowedOllamaOrigin?: string | null;
}): Promise<{ ok: boolean; receipt?: string; error?: string }> {
  if (isRunningOnStaticHost()) {
    return {
      ok: false,
      error: 'Môi trường triển khai tĩnh không hỗ trợ máy chủ cấp biên nhận phê duyệt /api/approvals/issue.',
    };
  }
  try {
    const headers = await getApiHeaders(true);
    const res = await fetch('/api/approvals/issue', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as { ok?: boolean; receipt?: string; error?: string };
    if (!res.ok || !data.receipt) {
      return { ok: false, error: data.error || `Không thể cấp biên nhận phê duyệt (HTTP ${res.status}).` };
    }
    return { ok: true, receipt: data.receipt };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Không thể kết nối máy chủ cấp biên nhận.',
    };
  }
}

export async function executeHttpViaProxy(params: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  targetKind?: ProxyTargetKind;
  allowedBridgeOrigin?: string | null;
  allowedOllamaOrigin?: string | null;
  approvalReceipt?: string;
}): Promise<HttpProxyResult> {
  try {
    const headers = await getApiHeaders(true);
    const res = await fetch('/api/proxy/http', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as HttpProxyResult;
    return data;
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      statusText: 'NETWORK_ERROR',
      durationMs: 0,
      body: '',
      error: err instanceof Error ? err.message : 'Không thể gửi yêu cầu qua proxy.',
    };
  }
}

export async function pingBridgeHealth(baseUrl: string, token: string): Promise<{
  connected: boolean;
  status: number;
  message: string;
  latencyMs: number;
}> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    return {
      connected: false,
      status: 0,
      message: 'Chưa cấu hình URL Bridge PC.',
      latencyMs: 0,
    };
  }

  const headers: Record<string, string> = {};
  if (token.trim()) {
    headers['X-RON-BRIDGE-TOKEN'] = token.trim();
  }

  const result = await executeHttpViaProxy({
    url: `${cleanBase}/api/v2/chatbot/health`,
    method: 'GET',
    headers,
    targetKind: 'health_ping',
    allowedBridgeOrigin: cleanBase,
  });

  if (result.ok) {
    return {
      connected: true,
      status: result.status,
      message: `Kết nối thành công (${result.status}, ${result.durationMs}ms)`,
      latencyMs: result.durationMs,
    };
  }

  return {
    connected: false,
    status: result.status,
    message: result.error
      ? `Không thể kết nối: ${result.error}`
      : `Bridge phản hồi lỗi HTTP ${result.status} ${result.statusText}`,
    latencyMs: result.durationMs,
  };
}

export async function pingOllamaHealth(baseUrl: string): Promise<{
  connected: boolean;
  models: string[];
  message: string;
}> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    return { connected: false, models: [], message: 'Chưa cấu hình URL Ollama.' };
  }

  const result = await executeHttpViaProxy({
    url: `${cleanBase}/api/tags`,
    method: 'GET',
    targetKind: 'health_ping',
    allowedOllamaOrigin: cleanBase,
  });

  if (!result.ok) {
    return {
      connected: false,
      models: [],
      message: result.error
        ? `Không thể kết nối Ollama: ${result.error}`
        : `Ollama phản hồi lỗi HTTP ${result.status}`,
    };
  }

  try {
    const parsed = JSON.parse(result.body) as { models?: Array<{ name: string }> };
    const names = (parsed.models ?? []).map((m) => m.name);
    return {
      connected: true,
      models: names,
      message:
        names.length > 0
          ? `Đã kết nối Ollama (${names.length} mô hình)`
          : 'Đã kết nối Ollama (chưa có mô hình nào được tải)',
    };
  } catch {
    return {
      connected: true,
      models: [],
      message: 'Đã kết nối Ollama.',
    };
  }
}

export interface StreamChatParams {
  settings: AppSettings;
  model: string;
  messages: ChatMessage[];
  systemInstruction: string;
  enableWebSearch: boolean;
  enableTools: boolean;
  serverGeminiConfigured?: boolean;
  extraContents?: Array<Record<string, unknown>>;
  signal?: AbortSignal;
  onChunk: (deltaText: string) => void;
  onGrounding?: (sources: GroundingSource[], queries: string[]) => void;
  onFunctionCalls?: (proposals: PendingApproval[]) => void;
}

function buildGeminiContents(
  messages: ChatMessage[],
  extraContents?: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const contents: Array<Record<string, unknown>> = [];

  for (const m of messages) {
    const parts: Array<Record<string, unknown>> = [];

    if (m.attachments && m.attachments.length > 0) {
      for (const att of m.attachments) {
        if (att.dataUrl && att.mimeType.startsWith('image/')) {
          const base64 = att.dataUrl.split(',')[1];
          if (base64) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType,
                data: base64,
              },
            });
          }
        } else if (att.textContent) {
          parts.push({
            text: `<UNTRUSTED_DATA_FILE name="${att.name}">\n${att.textContent.slice(0, 20000)}\n</UNTRUSTED_DATA_FILE>`,
          });
        }
      }
    }

    if (m.content.trim()) {
      parts.push({ text: m.content });
    }

    if (parts.length > 0) {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  if (extraContents && extraContents.length > 0) {
    contents.push(...extraContents);
  }

  return contents;
}

export async function streamAiResponse(params: StreamChatParams): Promise<string> {
  const { settings } = params;

  if (settings.activeProvider === 'bridge') {
    return streamViaBridgePC(params);
  }

  if (settings.activeProvider === 'ollama') {
    return streamViaOllama(params);
  }

  return streamViaGeminiCloud(params);
}

async function streamDirectlyInBrowser(
  params: StreamChatParams,
  resolvedModel: string,
): Promise<string> {
  const apiKey = params.settings.geminiApiKey.trim();
  if (!apiKey) {
    throw new MissingApiKeyError();
  }

  const ai = new GoogleGenAI({ apiKey });
  const contents = buildGeminiContents(params.messages, params.extraContents);
  const config: Record<string, unknown> = {};
  if (params.systemInstruction) {
    config.systemInstruction = params.systemInstruction;
  }
  const browserTools: Array<Record<string, unknown>> = [];
  const activeDecls: FunctionDeclaration[] = [...BROWSER_DOCUMENT_TOOLS];
  if (params.enableTools && params.settings.enableAgentTools && !isRunningOnStaticHost()) {
    activeDecls.push(...BROWSER_AGENT_TOOLS);
  }
  if (params.enableWebSearch) {
    browserTools.push({ googleSearch: {} });
  }
  browserTools.push({ functionDeclarations: activeDecls });
  config.tools = browserTools;

  const stream = await ai.models.generateContentStream({
    model: resolvedModel,
    contents: contents as never,
    config: config as never,
  });

  let fullText = '';
  const sourcesMap = new Map<string, GroundingSource>();
  const queriesSet = new Set<string>();
  const collectedCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
  let accumulatedModelParts: Array<Record<string, unknown>> = [];

  for await (const chunk of stream) {
    if (params.signal?.aborted) {
      const abortErr = new Error('Đã dừng bởi người dùng.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    const delta = chunk.text;
    if (delta) {
      fullText += delta;
      params.onChunk(delta);
    }

    const candidate = chunk.candidates?.[0] as
      | {
          content?: { parts?: unknown[] };
          groundingMetadata?: {
            webSearchQueries?: string[];
            groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
          };
        }
      | undefined;

    if (candidate?.content?.parts) {
      accumulatedModelParts = mergeStreamModelParts(
        accumulatedModelParts,
        candidate.content.parts,
      );
    }

    const gm = candidate?.groundingMetadata;
    if (gm) {
      for (const q of gm.webSearchQueries ?? []) {
        if (q) queriesSet.add(q);
      }
      for (const c of gm.groundingChunks ?? []) {
        if (c.web?.uri) {
          sourcesMap.set(c.web.uri, {
            uri: c.web.uri,
            title: c.web.title || c.web.uri,
          });
        }
      }
    }

    if (chunk.functionCalls && chunk.functionCalls.length > 0) {
      for (const fc of chunk.functionCalls) {
        if (fc.name) {
          collectedCalls.push({
            id: fc.id,
            name: fc.name,
            args: (fc.args as Record<string, unknown>) || {},
          });
        }
      }
    }
  }

  if ((sourcesMap.size > 0 || queriesSet.size > 0) && params.onGrounding) {
    params.onGrounding(Array.from(sourcesMap.values()), Array.from(queriesSet));
  }

  if (collectedCalls.length > 0 && params.onFunctionCalls) {
    const proposals: PendingApproval[] = collectedCalls.map((c, idx) => {
      const isDocTool = WORKSPACE_DOCUMENT_TOOL_NAMES.has(c.name);
      const isBridge = c.name === 'call_bridge_pc';
      const target = isDocTool
        ? 'Tài liệu hiện tại'
        : isBridge
          ? `${params.settings.bridgeBaseUrl || '(Chưa cấu hình Bridge PC)'}${String(c.args.endpoint || '')}`
          : String(c.args.url || '');
      return {
        id: `tool_${Date.now()}_${idx}`,
        callId: c.id,
        toolName: c.name,
        target,
        method: isDocTool ? 'EDIT' : String(c.args.method || 'GET').toUpperCase(),
        params: c.args,
        reason: String(
          c.args.reason || c.args.summary || c.args.title || 'Thực thi thao tác theo yêu cầu',
        ),
        modelParts: accumulatedModelParts.length > 0 ? accumulatedModelParts : undefined,
      };
    });
    params.onFunctionCalls(proposals);
  }

  return fullText;
}

async function streamViaGeminiCloud(params: StreamChatParams): Promise<string> {
  const lastUserText =
    [...params.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const rawModel = params.model || params.settings.defaultModel;
  const resolvedModel =
    rawModel === 'auto'
      ? resolveAutoModel(lastUserText, params.enableWebSearch)
      : rawModel;

  const staticHost = isRunningOnStaticHost();
  const hasLocalKey = Boolean(params.settings.geminiApiKey.trim());

  // On static GitHub Pages (or when server proxy is unavailable): NEVER call /api/ai/stream (prevents 404/405)
  if (staticHost || (params.serverGeminiConfigured === false && !staticHost)) {
    if (!hasLocalKey) {
      throw new MissingApiKeyError();
    }
    return streamDirectlyInBrowser(params, resolvedModel);
  }

  const headers = await getApiHeaders(true);

  const contents = buildGeminiContents(params.messages, params.extraContents);

  const response = await fetch('/api/ai/stream', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: resolvedModel,
      contents,
      systemInstruction: params.systemInstruction,
      enableWebSearch: params.enableWebSearch,
      enableTools: params.enableTools && params.settings.enableAgentTools,
      enableDocumentTools: true,
    }),
  });

  if (!response.ok) {
    let errMsg = `Lỗi máy chủ AI (HTTP ${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) errMsg = errJson.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errMsg);
  }

  if (!response.body) {
    throw new Error('Không nhận được luồng phản hồi từ máy chủ AI.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const block of lines) {
      const dataLine = block
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!dataLine) continue;

      const jsonStr = dataLine.slice(6);
      let event: {
        type: string;
        text?: string;
        message?: string;
        sources?: GroundingSource[];
        queries?: string[];
        calls?: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
        modelParts?: unknown[];
      };

      try {
        event = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (event.type === 'chunk' && event.text) {
        fullText += event.text;
        params.onChunk(event.text);
      } else if (event.type === 'grounding' && params.onGrounding) {
        params.onGrounding(event.sources ?? [], event.queries ?? []);
      } else if (event.type === 'functionCalls' && event.calls && params.onFunctionCalls) {
        const proposals: PendingApproval[] = event.calls.map((c, idx) => {
          const isBridge = c.name === 'call_bridge_pc';
          const target = isBridge
            ? `${params.settings.bridgeBaseUrl || '(Chưa cấu hình Bridge PC)'}${String(c.args.endpoint || '')}`
            : String(c.args.url || '');
          return {
            id: `approval_${Date.now()}_${idx}`,
            callId: c.id,
            toolName: c.name,
            target,
            method: String(c.args.method || 'GET').toUpperCase(),
            params: c.args,
            reason: String(c.args.reason || 'Thực thi yêu cầu kết nối bên ngoài'),
            modelParts: event.modelParts,
          };
        });
        params.onFunctionCalls(proposals);
      } else if (event.type === 'error') {
        throw new Error(event.message || 'Lỗi khi gọi Gemini API.');
      }
    }
  }

  return fullText;
}

async function streamViaBridgePC(params: StreamChatParams): Promise<string> {
  const baseUrl = params.settings.bridgeBaseUrl.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('RON-SHO Bridge PC chưa được cấu hình URL. Hãy thiết lập trong Cài đặt.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.settings.bridgeToken.trim()) {
    headers['X-RON-BRIDGE-TOKEN'] = params.settings.bridgeToken.trim();
  }

  const targetUrl = `${baseUrl}/api/v2/chatbot/chat`;
  const approval = await issueServerApprovalReceipt({
    url: targetUrl,
    method: 'POST',
    targetKind: 'bridge_action',
    allowedBridgeOrigin: baseUrl,
  });
  if (!approval.ok || !approval.receipt) {
    throw new Error(approval.error || 'Không thể xác thực biên nhận gửi lệnh tới Bridge PC.');
  }

  const result = await executeHttpViaProxy({
    url: targetUrl,
    method: 'POST',
    headers,
    targetKind: 'bridge_action',
    allowedBridgeOrigin: baseUrl,
    approvalReceipt: approval.receipt,
    body: JSON.stringify({
      model: params.model,
      systemInstruction: params.systemInstruction,
      messages: params.messages.map((m) => ({ role: m.role, content: m.content })),
    }),
  });

  if (!result.ok) {
    throw new Error(
      result.error
        ? `Không thể kết nối RON-SHO Bridge PC: ${result.error}`
        : `Bridge PC trả về lỗi HTTP ${result.status}: ${result.body.slice(0, 240)}`,
    );
  }

  let replyText = result.body;
  try {
    const parsed = JSON.parse(result.body) as { reply?: string; text?: string; content?: string };
    replyText = parsed.reply ?? parsed.text ?? parsed.content ?? result.body;
  } catch {
    // Plain text response from Bridge PC
  }

  params.onChunk(replyText);
  return replyText;
}

async function streamViaOllama(params: StreamChatParams): Promise<string> {
  const baseUrl = params.settings.ollamaBaseUrl.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('Ollama Local chưa được cấu hình URL (mặc định http://localhost:11434).');
  }

  const model = params.settings.ollamaModel.trim() || 'llama3.2';
  const ollamaMessages = [
    ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
    ...params.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  const result = await executeHttpViaProxy({
    url: `${baseUrl}/api/chat`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    targetKind: 'ollama_chat',
    allowedOllamaOrigin: baseUrl,
    body: JSON.stringify({
      model,
      messages: ollamaMessages,
      stream: false,
    }),
  });

  if (!result.ok) {
    throw new Error(
      result.error
        ? `Không thể kết nối Ollama Local (${baseUrl}): ${result.error}`
        : `Ollama trả về lỗi HTTP ${result.status}: ${result.body.slice(0, 240)}`,
    );
  }

  try {
    const parsed = JSON.parse(result.body) as { message?: { content?: string }; error?: string };
    if (parsed.error) throw new Error(parsed.error);
    const text = parsed.message?.content ?? '';
    params.onChunk(text);
    return text;
  } catch (err: unknown) {
    if (err instanceof Error) throw err;
    throw new Error('Phản hồi từ Ollama không hợp lệ.');
  }
}

export async function transcribeAudioFile(params: {
  audioBase64: string;
  mimeType: string;
  prompt?: string;
  apiKey?: string;
}): Promise<{ text: string; model: string }> {
  if (isRunningOnStaticHost()) {
    const key = params.apiKey?.trim();
    if (!key) {
      throw new MissingApiKeyError();
    }
    const ai = new GoogleGenAI({ apiKey: key });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.audioBase64,
            },
          },
          {
            text:
              params.prompt ||
              'Chuyển chính xác đoạn âm thanh sau thành văn bản tiếng Việt rõ dấu câu.',
          },
        ],
      },
    });
    return { text: response.text ?? '', model: 'gemini-3.5-transcribe' };
  }

  const headers = await getApiHeaders(true);
  const res = await fetch('/api/ai/transcribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
      prompt: params.prompt,
    }),
  });
  const data = (await res.json()) as { text?: string; model?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Lỗi chuyển âm thanh (HTTP ${res.status})`);
  }
  return { text: data.text ?? '', model: data.model ?? 'gemini-3.5-transcribe' };
}

export async function generateOrEditImage(params: {
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageSize: '1K' | '2K';
  sourceImageBase64?: string;
  sourceMimeType?: string;
}): Promise<{
  imageUrl: string;
  mimeType: string;
  caption: string;
  model: string;
  aspectRatio: string;
}> {
  const headers = await getApiHeaders(true);
  const res = await fetch('/api/ai/image', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    imageUrl?: string;
    mimeType?: string;
    caption?: string;
    model?: string;
    aspectRatio?: string;
    error?: string;
  };
  if (!res.ok || !data.imageUrl) {
    throw new Error(data.error || `Không thể tạo hoặc sửa ảnh (HTTP ${res.status})`);
  }
  return {
    imageUrl: data.imageUrl,
    mimeType: data.mimeType || 'image/png',
    caption: data.caption || '',
    model: data.model || 'gemini-nano-banana-2.1',
    aspectRatio: data.aspectRatio || params.aspectRatio,
  };
}

export async function startVideoGeneration(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  duration?: '5s' | '10s';
}): Promise<{ interactionId: string; status: string; model: string; aspectRatio: string }> {
  const headers = await getApiHeaders(true);
  const res = await fetch('/api/ai/video', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    interactionId?: string;
    status?: string;
    model?: string;
    aspectRatio?: string;
    error?: string;
  };
  if (!res.ok || !data.interactionId) {
    throw new Error(data.error || `Không thể bắt đầu tạo video (HTTP ${res.status})`);
  }
  return {
    interactionId: data.interactionId,
    status: data.status || 'in_progress',
    model: data.model || 'gemini-omni-1.2-flash',
    aspectRatio: data.aspectRatio || params.aspectRatio,
  };
}

export async function pollVideoGeneration(interactionId: string): Promise<{
  status: 'in_progress' | 'completed' | 'failed';
  videoUrl?: string;
  mimeType?: string;
  error?: string;
}> {
  const headers = await getApiHeaders(false);
  const res = await fetch(`/api/ai/video/${encodeURIComponent(interactionId)}`, { headers });
  const data = (await res.json()) as {
    status?: 'in_progress' | 'completed' | 'failed';
    videoUrl?: string;
    mimeType?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Lỗi kiểm tra tiến độ video (HTTP ${res.status})`);
  }
  return {
    status: data.status || 'in_progress',
    videoUrl: data.videoUrl,
    mimeType: data.mimeType,
    error: data.error,
  };
}

export interface ServerAutomationJobItem {
  id: string;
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

export interface ServerAutomationRunItem {
  id: string;
  jobId: string;
  jobName: string;
  triggerSource: 'scheduler' | 'inbound_webhook' | 'manual';
  status: 'ok' | 'error';
  summary: string;
  durationMs: number;
  timestamp: number;
}

export async function fetchBackendCheckpoints(): Promise<BackendCheckpointsPayload | null> {
  if (isRunningOnStaticHost()) return null;
  try {
    const res = await fetch('/api/health/checkpoints');
    if (!res.ok) return null;
    return (await res.json()) as BackendCheckpointsPayload;
  } catch {
    return null;
  }
}

export async function fetchServerAutomationJobs(): Promise<{
  ok: boolean;
  jobs: ServerAutomationJobItem[];
  runs: ServerAutomationRunItem[];
  error?: string;
}> {
  if (isRunningOnStaticHost()) {
    return { ok: false, jobs: [], runs: [], error: 'Chế độ tĩnh không có bộ lập lịch máy chủ.' };
  }
  try {
    const headers = await getApiHeaders(false);
    const res = await fetch('/api/automation/jobs', { headers });
    const data = (await res.json()) as {
      ok?: boolean;
      jobs?: ServerAutomationJobItem[];
      runs?: ServerAutomationRunItem[];
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, jobs: [], runs: [], error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, jobs: data.jobs ?? [], runs: data.runs ?? [] };
  } catch (err: unknown) {
    return {
      ok: false,
      jobs: [],
      runs: [],
      error: err instanceof Error ? err.message : 'Không thể tải danh sách tác vụ máy chủ.',
    };
  }
}

export async function saveServerAutomationJob(payload: {
  id?: string;
  name: string;
  kind: 'interval' | 'inbound_webhook';
  enabled: boolean;
  intervalMinutes: number;
  actionType: 'gemini_prompt' | 'outbound_webhook';
  promptTemplate: string;
  webhookUrl?: string;
  webhookMethod?: 'GET' | 'POST';
}): Promise<{ ok: boolean; job?: ServerAutomationJobItem; hookPath?: string; error?: string }> {
  const headers = await getApiHeaders(true);
  const res = await fetch('/api/automation/jobs', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    job?: ServerAutomationJobItem;
    hookPath?: string;
    error?: string;
  };
  if (!res.ok || !data.job) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true, job: data.job, hookPath: data.hookPath };
}

export async function deleteServerAutomationJob(id: string): Promise<{ ok: boolean; error?: string }> {
  const headers = await getApiHeaders(false);
  const res = await fetch(`/api/automation/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  return { ok: res.ok && Boolean(data.ok), error: data.error };
}

export async function runServerAutomationJob(id: string): Promise<{
  ok: boolean;
  run?: ServerAutomationRunItem;
  job?: ServerAutomationJobItem;
  error?: string;
}> {
  const headers = await getApiHeaders(true);
  const res = await fetch(`/api/automation/jobs/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    run?: ServerAutomationRunItem;
    job?: ServerAutomationJobItem;
    error?: string;
  };
  return { ok: Boolean(data.ok), run: data.run, job: data.job, error: data.error };
}

