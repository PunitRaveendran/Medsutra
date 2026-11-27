import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from './llm';

function createMockRes() {
  let statusCode = 200;
  let body: unknown;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
    },
    getStatus: () => statusCode,
    getBody: () => body,
  };
  return res;
}

describe('api/llm handler', () => {
  const originalKey = process.env.LLM_API_KEY;
  const originalSecret = process.env.APP_SECRET_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env.LLM_API_KEY = originalKey;
    process.env.APP_SECRET_KEY = originalSecret;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns health JSON on GET /api/llm without exposing API key', async () => {
    process.env.LLM_API_KEY = 'secret-test-key';
    const res = createMockRes();
    await handler({ method: 'GET' }, res);
    expect(res.getStatus()).toBe(200);
    expect(res.getBody()).toEqual({
      ok: true,
      endpoint: '/api/llm',
      configured: true,
      model: 'gpt-4o-mini',
    });
    expect(JSON.stringify(res.getBody())).not.toContain('secret-test-key');
  });

  it('returns 503 when LLM_API_KEY is not set', async () => {
    delete process.env.LLM_API_KEY;
    delete process.env.APP_SECRET_KEY;
    const res = createMockRes();
    await handler({ method: 'POST', body: { system: 's', user: 'u', json: true } }, res);
    expect(res.getStatus()).toBe(503);
  });

  it('forwards POST request to OpenAI-compatible endpoint and returns content', async () => {
    process.env.LLM_API_KEY = 'secret-test-key';
    delete process.env.APP_SECRET_KEY;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"ok":true}' } }],
      }),
    }) as unknown as typeof fetch;

    const res = createMockRes();
    await handler({ method: 'POST', body: { system: 'sys', user: 'usr', json: true } }, res);
    expect(res.getStatus()).toBe(200);
    expect(res.getBody()).toEqual({ content: '{"ok":true}' });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('returns 405 on unsupported HTTP methods', async () => {
    const res = createMockRes();
    await handler({ method: 'DELETE' }, res);
    expect(res.getStatus()).toBe(405);
  });
});
