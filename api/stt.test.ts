import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from './stt';

function createMockRes() {
  let statusCode = 200;
  let body: unknown;
  const headers: Record<string, string> = {};
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    json(payload: unknown) {
      body = payload;
    },
    getStatus: () => statusCode,
    getBody: () => body,
    getHeaders: () => headers,
  };
  return res;
}

describe('api/stt handler', () => {
  const originalWhisperKey = process.env.WHISPER_API_KEY;
  const originalLlmKey = process.env.LLM_API_KEY;
  const originalSecret = process.env.APP_SECRET_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env.WHISPER_API_KEY = originalWhisperKey;
    process.env.LLM_API_KEY = originalLlmKey;
    process.env.APP_SECRET_KEY = originalSecret;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns health JSON on GET /api/stt', async () => {
    const res = createMockRes();
    await handler({ method: 'GET' }, res);
    expect(res.getStatus()).toBe(200);
    expect((res.getBody() as { endpoint: string }).endpoint).toBe('/api/stt');
  });

  it('returns 400 when audio payload is missing', async () => {
    delete process.env.APP_SECRET_KEY;
    const res = createMockRes();
    await handler({ method: 'POST', body: {} }, res);
    expect(res.getStatus()).toBe(400);
  });

  it('returns 401 when APP_SECRET_KEY is set and X-App-Key does not match', async () => {
    process.env.APP_SECRET_KEY = 'strict-key';
    const res = createMockRes();
    await handler(
      { method: 'POST', headers: { 'x-app-key': 'wrong' }, body: { audio: 'AQID' } },
      res
    );
    expect(res.getStatus()).toBe(401);
  });

  it('forwards audio to Whisper /audio/transcriptions when API key is configured', async () => {
    process.env.WHISPER_API_KEY = 'whisper-test-key';
    delete process.env.APP_SECRET_KEY;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: '20 PSI se neeche hai' }),
    }) as unknown as typeof fetch;

    const res = createMockRes();
    await handler(
      { method: 'POST', body: { audio: 'AQID', mimeType: 'audio/webm', lang: 'hi' } },
      res
    );
    expect(res.getStatus()).toBe(200);
    expect(res.getBody()).toEqual({ text: '20 PSI se neeche hai' });
  });

  it('passes regional language ISO codes such as Malayalam (ml) to Whisper', async () => {
    process.env.WHISPER_API_KEY = 'whisper-test-key';
    delete process.env.APP_SECRET_KEY;
    let capturedForm: FormData | undefined;
    globalThis.fetch = vi.fn().mockImplementation(async (_url, init) => {
      capturedForm = init?.body as FormData;
      return {
        ok: true,
        json: async () => ({ text: 'ഓക്സിജൻ മെഷീൻ' }),
      };
    }) as unknown as typeof fetch;

    const res = createMockRes();
    await handler(
      { method: 'POST', body: { audio: 'AQID', mimeType: 'audio/webm', lang: 'ml' } },
      res
    );
    expect(res.getStatus()).toBe(200);
    expect(capturedForm?.get('language')).toBe('ml');
  });
});
