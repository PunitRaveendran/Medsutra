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

interface LLMRequestBody {
  system?: string;
  user?: string;
  json?: boolean;
}

// In-memory rate limiter: max 60 requests per minute per client IP
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 60) {
    return false;
  }
  entry.count += 1;
  return true;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Key',
};

async function handleCore(body: LLMRequestBody): Promise<{ status: number; payload: unknown }> {
  const { system = '', user = '', json = false } = body;
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    return { status: 503, payload: { error: 'LLM_API_KEY is not configured on the server' } };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return {
        status: upstream.status,
        payload: { error: `Upstream LLM error (${upstream.status})`, detail: errText.slice(0, 300) },
      };
    }

    const data = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    return { status: 200, payload: { content } };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 504, payload: { error: 'LLM request timed out after 12s' } };
    }
    return {
      status: 502,
      payload: { error: err instanceof Error ? err.message : 'LLM proxy failure' },
    };
  } finally {
    clearTimeout(timeout);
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
          endpoint: '/api/llm',
          configured: Boolean(process.env.LLM_API_KEY),
          model: process.env.LLM_MODEL || 'gpt-4o-mini',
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

    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!checkRateLimit(clientIp)) {
      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Please wait a minute.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const body = (await req.json().catch(() => ({}))) as LLMRequestBody;
    const { status, payload } = await handleCore(body);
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
      endpoint: '/api/llm',
      configured: Boolean(process.env.LLM_API_KEY),
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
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

  const forwarded = nodeReq.headers?.['x-forwarded-for'];
  const forwardedStr = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = forwardedStr?.split(',')[0]?.trim() || nodeReq.socket?.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute.' });
    return;
  }

  let body: LLMRequestBody = {};
  if (nodeReq.body && typeof nodeReq.body === 'object') {
    body = nodeReq.body as LLMRequestBody;
  } else if (typeof nodeReq.body === 'string') {
    body = JSON.parse(nodeReq.body) as LLMRequestBody;
  } else if (typeof nodeReq.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      const chunks: string[] = [];
      nodeReq.on!('data', (c) => chunks.push(String(c ?? '')));
      nodeReq.on!('end', () => resolve(chunks.join('')));
    });
    if (raw) body = JSON.parse(raw) as LLMRequestBody;
  }

  const { status, payload } = await handleCore(body);
  res.status(status).json(payload);
}
