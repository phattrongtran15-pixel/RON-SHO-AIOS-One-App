import type {
  AppSettings,
  ChatMessage,
  GeminiModelId,
  GroundingSource,
  PendingApproval,
} from './types';

export const GEMINI_MODELS: Array<{ id: GeminiModelId; label: string; note: string }> = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Nhanh, cân bằng' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Suy luận sâu' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', note: 'Siêu nhẹ' },
];

export interface ServerAiStatus {
  serverGeminiConfigured: boolean;
  serverTime?: string;
}

export async function fetchServerAiStatus(): Promise<ServerAiStatus> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) return { serverGeminiConfigured: false };
    return (await res.json()) as ServerAiStatus;
  } catch {
    return { serverGeminiConfigured: false };
  }
}

export interface HttpProxyResult {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  body: string;
  error?: string;
}

export async function executeHttpViaProxy(params: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<HttpProxyResult> {
  try {
    const res = await fetch('/api/proxy/http', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

async function streamViaGeminiCloud(params: StreamChatParams): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.settings.geminiApiKey.trim()) {
    headers['X-Gemini-Api-Key'] = params.settings.geminiApiKey.trim();
  }

  const contents = buildGeminiContents(params.messages, params.extraContents);

  const response = await fetch('/api/ai/stream', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model || params.settings.defaultModel,
      contents,
      systemInstruction: params.systemInstruction,
      enableWebSearch: params.enableWebSearch,
      enableTools: params.enableTools && params.settings.enableAgentTools,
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

  const result = await executeHttpViaProxy({
    url: `${baseUrl}/api/v2/chatbot/chat`,
    method: 'POST',
    headers,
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
