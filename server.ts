import 'dotenv/config';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function createGeminiClient(overrideKey?: string): GoogleGenAI | null {
  const key = (overrideKey && overrideKey.trim()) || (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // 1. Server status (honest check without exposing key)
  app.get('/api/ai/status', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const serverGeminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');
    res.json({
      serverGeminiConfigured,
      serverTime: new Date().toISOString(),
    });
  });

  // 2. Gemini SSE streaming endpoint
  app.post('/api/ai/stream', async (req, res) => {
    const userKey = typeof req.headers['x-gemini-api-key'] === 'string' ? req.headers['x-gemini-api-key'] : undefined;
    const ai = createGeminiClient(userKey);
    if (!ai) {
      res.status(400).json({
        error: 'Chưa có Gemini API Key. Hãy cấu hình khóa API trong Cài đặt.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const {
      model = 'gemini-2.5-flash',
      contents = [],
      systemInstruction = '',
      enableWebSearch = false,
      enableTools = false,
    } = req.body ?? {};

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

      const isGemini3Or4 = /^gemini-(3|4)/.test(String(model));

      if (enableWebSearch && enableTools && isGemini3Or4) {
        tools.push({ googleSearch: {} });
        tools.push({ functionDeclarations: agentFunctionDeclarations });
        toolConfig = { includeServerSideToolInvocations: true };
      } else if (enableWebSearch) {
        tools.push({ googleSearch: {} });
      } else if (enableTools) {
        tools.push({ functionDeclarations: agentFunctionDeclarations });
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
        model: String(model),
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

      writeEvent({ type: 'done' });
      res.end();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gọi Gemini API.';
      writeEvent({ type: 'error', message });
      res.end();
    }
  });

  // 3. Honest HTTP proxy for Triggers, Bridge PC health ping, and approved tool calls
  app.post('/api/proxy/http', async (req, res) => {
    const { url, method = 'GET', headers = {}, body } = req.body ?? {};
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
      res.status(400).json({ ok: false, error: 'URL phải bắt đầu bằng http:// hoặc https://' });
      return;
    }

    const allowedMethod = String(method).toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(allowedMethod)) {
      res.status(400).json({ ok: false, error: 'Phương thức HTTP không được hỗ trợ.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const startedAt = Date.now();

    try {
      const safeHeaders: Record<string, string> = {};
      if (headers && typeof headers === 'object') {
        for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
          if (typeof v === 'string') safeHeaders[k] = v;
        }
      }

      const fetchOpts: RequestInit = {
        method: allowedMethod,
        headers: safeHeaders,
        signal: controller.signal,
      };
      if (allowedMethod !== 'GET' && body !== undefined && body !== '') {
        fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
        if (!Object.keys(safeHeaders).some((k) => k.toLowerCase() === 'content-type')) {
          (fetchOpts.headers as Record<string, string>)['Content-Type'] = 'application/json';
        }
      }

      const upstream = await fetch(url.trim(), fetchOpts);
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
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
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

  // 4. WebSocket bridge for Gemini Live API (Bidi Audio + Video)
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
          apiKey?: string;
          systemInstruction?: string;
          voiceName?: string;
          data?: string;
          text?: string;
        };

        if (msg.type === 'init') {
          const ai = createGeminiClient(msg.apiKey);
          if (!ai) {
            sendClient({
              type: 'error',
              message: 'Chưa có Gemini API Key để kết nối Live API. Vui lòng cấu hình trong Cài đặt.',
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
