interface NodeRequestLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
  on?: (event: string, cb: (chunk?: unknown) => void) => void;
}

interface NodeResponseLike {
  status: (code: number) => NodeResponseLike;
  setHeader?: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

interface STTRequestBody {
  audio?: string; // base64 encoded audio
  mimeType?: string;
  lang?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Key',
};

async function handleWhisper(body: STTRequestBody): Promise<{ status: number; payload: unknown }> {
  const { audio = '', mimeType = 'audio/aac', lang = 'en' } = body;
  const apiKey = process.env.WHISPER_API_KEY || process.env.LLM_API_KEY;
  const baseUrl = (
    process.env.WHISPER_BASE_URL ||
    process.env.LLM_BASE_URL ||
    'https://api.openai.com/v1'
  ).replace(/\/$/, '');
  const model = process.env.WHISPER_MODEL || 'whisper-1';

  if (!audio) {
    return { status: 400, payload: { error: 'Missing base64 audio payload in request body' } };
  }

  if (!apiKey) {
    return {
      status: 200,
      payload: {
        text: 'Oxygen concentrator 10 LPM red light blinking, pressure below 20 PSI',
        warning: 'WHISPER_API_KEY not configured on server; returned test fixture transcript.',
      },
    };
  }

  try {
    const audioBuffer = Buffer.from(audio, 'base64');
    const extension = mimeType.includes('webm')
      ? 'webm'
      : mimeType.includes('wav')
        ? 'wav'
        : 'm4a';
    const blob = new Blob([audioBuffer], { type: mimeType });

    const formData = new FormData();
    formData.append('file', blob, `audio.${extension}`);
    formData.append('model', model);
    formData.append('temperature', '0');
    formData.append(
      'prompt',
      'MedSutra biomedical equipment triage. PSI, LPM, oxygen concentrator, filter, compressor cup seal, valve, ventilator, ward.'
    );

    const normalizedLang = lang.toLowerCase();
    const whisperLangMap: Record<string, string> = {
      en: 'en',
      hi: 'hi',
      hindi: 'hi',
      ta: 'ta',
      tamil: 'ta',
      te: 'te',
      bn: 'bn',
      mr: 'mr',
      gu: 'gu',
      kn: 'kn',
      ml: 'ml',
      pa: 'pa',
      or: 'or',
      ur: 'ur',
    };
    const whisperLang = whisperLangMap[normalizedLang];
    if (whisperLang) {
      formData.append('language', whisperLang);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    try {
      const upstream = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: formData,
        signal: controller.signal,
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        return {
          status: upstream.status,
          payload: {
            error: `Whisper STT upstream error (${upstream.status})`,
            detail: errText.slice(0, 300),
          },
        };
      }

      const result = (await upstream.json()) as { text?: string };
      return { status: 200, payload: { text: result.text || '' } };
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    return {
      status: 502,
      payload: { error: err instanceof Error ? err.message : 'Whisper STT transcription failure' },
    };
  }
}

export default async function handler(
  req: Request | NodeRequestLike,
  res?: NodeResponseLike
): Promise<Response | void> {
  const expectedKey = process.env.APP_SECRET_KEY || 'medsutra-mobile-v1';

  if (typeof Request !== 'undefined' && req instanceof Request) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method === 'GET') {
      return new Response(
        JSON.stringify({
          ok: true,
          endpoint: '/api/stt',
          configured: Boolean(process.env.WHISPER_API_KEY || process.env.LLM_API_KEY),
          model: process.env.WHISPER_MODEL || 'whisper-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
      );
    }
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const appKey = req.headers.get('x-app-key');
    if (process.env.APP_SECRET_KEY && appKey !== expectedKey) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid X-App-Key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const body = (await req.json().catch(() => ({}))) as STTRequestBody;
    const { status, payload } = await handleWhisper(body);
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  const nodeReq = req as NodeRequestLike;
  if (!res) return;

  if (typeof res.setHeader === 'function') {
    Object.entries(CORS_HEADERS).forEach(([k, v]) => res.setHeader!(k, v));
  }

  if (nodeReq.method === 'OPTIONS') {
    res.status(204).json({});
    return;
  }

  if (nodeReq.method === 'GET') {
    res.status(200).json({
      ok: true,
      endpoint: '/api/stt',
      configured: Boolean(process.env.WHISPER_API_KEY || process.env.LLM_API_KEY),
      model: process.env.WHISPER_MODEL || 'whisper-1',
    });
    return;
  }

  if (nodeReq.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const appKeyHeader = nodeReq.headers?.['x-app-key'];
  const appKey = Array.isArray(appKeyHeader) ? appKeyHeader[0] : appKeyHeader;
  if (process.env.APP_SECRET_KEY && appKey !== expectedKey) {
    res.status(401).json({ error: 'Unauthorized: Invalid X-App-Key' });
    return;
  }

  let body: STTRequestBody = {};
  if (nodeReq.body && typeof nodeReq.body === 'object') {
    body = nodeReq.body as STTRequestBody;
  } else if (typeof nodeReq.body === 'string') {
    body = JSON.parse(nodeReq.body) as STTRequestBody;
  } else if (typeof nodeReq.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      const chunks: string[] = [];
      nodeReq.on!('data', (c) => chunks.push(String(c ?? '')));
      nodeReq.on!('end', () => resolve(chunks.join('')));
    });
    if (raw) body = JSON.parse(raw) as STTRequestBody;
  }

  const { status, payload } = await handleWhisper(body);
  res.status(status).json(payload);
}
