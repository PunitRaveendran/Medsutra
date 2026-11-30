import { timingSafeEqual } from 'node:crypto';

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

interface AuthRequestBody {
  pin?: string;
  engineer_id?: string;
}

// Per-IP failed-attempt limiter (max 10 attempts per 60s)
const attemptMap = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = attemptMap.get(ip);
  if (!entry || now > entry.resetAt) {
    attemptMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 10) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function resetAuthRateLimitForTest(): void {
  attemptMap.clear();
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Key',
};

function safePinMatch(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function handleAuthCore(body: AuthRequestBody, clientIp: string): { status: number; payload: unknown } {
  if (!checkAuthRateLimit(clientIp)) {
    return {
      status: 429,
      payload: { ok: false, error: 'Too many PIN attempts. Please wait one minute.' },
    };
  }

  const expectedPin = (process.env.BME_ACCESS_PIN || '2468').trim();
  const providedPin = typeof body.pin === 'string' ? body.pin.trim() : '';
  const rawEngineer = typeof body.engineer_id === 'string' ? body.engineer_id.trim() : '';
  const engineerId = rawEngineer.replace(/[^\w.-]/g, '').slice(0, 32) || 'BME-01';

  if (!providedPin || !safePinMatch(providedPin, expectedPin)) {
    return {
      status: 401,
      payload: { ok: false, error: 'Invalid Biomedical Engineer PIN' },
    };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      role: 'bme',
      engineer_id: engineerId,
      unlocked_at: new Date().toISOString(),
    },
  };
}

export default async function handler(
  req: Request | NodeRequestLike,
  res?: NodeResponseLike
): Promise<Response | void> {
  const expectedAppKey = process.env.APP_SECRET_KEY || 'medsutra-mobile-v1';

  if (typeof Request !== 'undefined' && req instanceof Request) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method === 'GET') {
      return new Response(
        JSON.stringify({
          ok: true,
          endpoint: '/api/auth',
          customPinConfigured: Boolean(process.env.BME_ACCESS_PIN),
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
    if (process.env.APP_SECRET_KEY && appKey !== expectedAppKey) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid X-App-Key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const body = (await req.json().catch(() => ({}))) as AuthRequestBody;
    const { status, payload } = handleAuthCore(body, clientIp);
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
      endpoint: '/api/auth',
      customPinConfigured: Boolean(process.env.BME_ACCESS_PIN),
    });
    return;
  }

  if (nodeReq.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const appKeyHeader = nodeReq.headers?.['x-app-key'];
  const appKey = Array.isArray(appKeyHeader) ? appKeyHeader[0] : appKeyHeader;
  if (process.env.APP_SECRET_KEY && appKey !== expectedAppKey) {
    res.status(401).json({ error: 'Unauthorized: Invalid X-App-Key' });
    return;
  }

  const forwarded = nodeReq.headers?.['x-forwarded-for'];
  const forwardedStr = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = forwardedStr?.split(',')[0]?.trim() || nodeReq.socket?.remoteAddress || 'unknown';

  let body: AuthRequestBody = {};
  if (nodeReq.body && typeof nodeReq.body === 'object') {
    body = nodeReq.body as AuthRequestBody;
  } else if (typeof nodeReq.body === 'string') {
    try {
      body = JSON.parse(nodeReq.body) as AuthRequestBody;
    } catch {
      body = {};
    }
  } else if (typeof nodeReq.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      const chunks: string[] = [];
      nodeReq.on!('data', (c) => chunks.push(String(c ?? '')));
      nodeReq.on!('end', () => resolve(chunks.join('')));
    });
    try {
      body = raw ? (JSON.parse(raw) as AuthRequestBody) : {};
    } catch {
      body = {};
    }
  }

  const { status, payload } = handleAuthCore(body, ip);
  res.status(status).json(payload);
}
