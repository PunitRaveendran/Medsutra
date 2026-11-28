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

async function fetchLLMContent(system: string, user: string): Promise<string> {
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
