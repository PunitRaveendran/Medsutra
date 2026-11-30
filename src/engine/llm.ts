import { z } from 'zod';
import { APP_SECRET_KEY, getApiUrl } from '../config/api';

export class LLMUnavailableError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'LLMUnavailableError';
    this.status = status;
  }
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function parseRetryAfterMs(body: string): number {
  const match = body.match(/try again in\s+([\d.]+)s/i);
  if (match) {
    const secs = parseFloat(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(Math.max(Math.ceil(secs * 1000) + 400, 1500), 12000);
    }
  }
  return 4500;
}

async function fetchLLMContent(system: string, user: string): Promise<string> {
  for (let rateAttempt = 0; rateAttempt < 3; rateAttempt += 1) {
    let resp: Response;
    try {
      resp = await fetch(getApiUrl('/api/llm'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-App-Key': APP_SECRET_KEY,
        },
        body: JSON.stringify({ system, user, json: true }),
      });
    } catch (err) {
      throw new LLMUnavailableError(
        err instanceof Error ? err.message : 'Network error calling /api/llm'
      );
    }

    if (resp.status === 429 && rateAttempt < 2) {
      const body = await resp.text().catch(() => '');
      const waitMs = parseRetryAfterMs(body);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new LLMUnavailableError(
        `LLM endpoint failed (${resp.status}): ${body}`,
        resp.status
      );
    }

    const data = (await resp.json()) as { content?: string };
    if (typeof data.content !== 'string') {
      throw new LLMUnavailableError('Malformed /api/llm response: missing content');
    }
    return data.content;
  }

  throw new LLMUnavailableError('LLM endpoint rate limited (429) after retries', 429);
}

export async function callLLM<T>(
  system: string,
  user: string,
  zodSchema: z.ZodType<T, z.ZodTypeDef, unknown>
): Promise<T> {
  let currentUser = user;
  let lastError = 'Unknown parse error';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const rawContent = await fetchLLMContent(system, currentUser);
    try {
      const parsed = JSON.parse(stripMarkdownFences(rawContent));
      const validated = zodSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
      lastError = validated.error.message;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    currentUser = `${user}\n\nYour previous JSON failed validation with this error:\n${lastError}\nFix the JSON and output valid JSON only.`;
  }

  throw new Error(`LLM output failed schema validation after retry: ${lastError}`);
}
