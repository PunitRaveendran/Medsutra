import { afterEach, describe, expect, it } from 'vitest';
import handler, { resetAuthRateLimitForTest } from './auth';

function createMockRes() {
  let statusCode = 200;
  let body: unknown;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader() {},
    json(payload: unknown) {
      body = payload;
    },
    getStatus: () => statusCode,
    getBody: () => body,
  };
  return res;
}

describe('api/auth RBAC handler', () => {
  const originalPin = process.env.BME_ACCESS_PIN;
  const originalSecret = process.env.APP_SECRET_KEY;

  afterEach(() => {
    process.env.BME_ACCESS_PIN = originalPin;
    process.env.APP_SECRET_KEY = originalSecret;
    resetAuthRateLimitForTest();
  });

  it('returns health JSON on GET without exposing any PIN', async () => {
    process.env.BME_ACCESS_PIN = '9911';
    const res = createMockRes();
    await handler({ method: 'GET' }, res);
    expect(res.getStatus()).toBe(200);
    const body = res.getBody() as Record<string, unknown>;
    expect(body.endpoint).toBe('/api/auth');
    expect(body.customPinConfigured).toBe(true);
    expect(JSON.stringify(body)).not.toContain('9911');
  });

  it('rejects wrong or missing PIN with 401', async () => {
    process.env.BME_ACCESS_PIN = '2468';
    delete process.env.APP_SECRET_KEY;

    const resWrong = createMockRes();
    await handler({ method: 'POST', body: { pin: '0000' } }, resWrong);
    expect(resWrong.getStatus()).toBe(401);

    const resEmpty = createMockRes();
    await handler({ method: 'POST', body: {} }, resEmpty);
    expect(resEmpty.getStatus()).toBe(401);
  });

  it('unlocks BME role and sanitizes engineer_id on valid PIN', async () => {
    process.env.BME_ACCESS_PIN = '4321';
    delete process.env.APP_SECRET_KEY;

    const res = createMockRes();
    await handler(
      { method: 'POST', body: { pin: '4321', engineer_id: 'BME-Arjun!' } },
      res
    );
    expect(res.getStatus()).toBe(200);
    const body = res.getBody() as { ok: boolean; role: string; engineer_id: string };
    expect(body.ok).toBe(true);
    expect(body.role).toBe('bme');
    expect(body.engineer_id).toBe('BME-Arjun');
  });
});
