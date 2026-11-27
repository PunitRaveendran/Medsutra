import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import llmHandler from './api/llm';
import sttHandler from './api/stt';
import authHandler from './api/auth';

function syncEnvFromDisk(state: { lastMtime: number }) {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    const mtime = fs.existsSync(envPath) ? fs.statSync(envPath).mtimeMs : 0;
    if (mtime === 0 || mtime === state.lastMtime) return;
    state.lastMtime = mtime;

    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (
        key.startsWith('LLM_') ||
        key.startsWith('WHISPER_') ||
        key === 'APP_SECRET_KEY' ||
        key === 'BME_ACCESS_PIN'
      ) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore fs read errors
  }
}

function mountApiRoute(
  server: { middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void } },
  routePath: string,
  handler: (req: any, res: any) => Promise<Response | void>,
  onBeforeRequest?: () => void
) {
  server.middlewares.use(routePath, async (req, res) => {
    onBeforeRequest?.();
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', async () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const nodeReq = {
        method: req.method,
        headers: req.headers,
        body: rawBody || undefined,
        socket: req.socket,
      };
      const nodeRes = {
        status(code: number) {
          res.statusCode = code;
          return this;
        },
        setHeader(name: string, value: string) {
          res.setHeader(name, value);
        },
        json(payload: unknown) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(payload));
        },
      };
      await handler(nodeReq, nodeRes);
    });
  });
}

function localApiMiddlewarePlugin(env: Record<string, string>): Plugin {
  const syncState = { lastMtime: -1 };
  return {
    name: 'local-api-middleware',
    configureServer(server) {
      for (const [key, val] of Object.entries(env)) {
        if (
          key.startsWith('LLM_') ||
          key.startsWith('WHISPER_') ||
          key === 'APP_SECRET_KEY' ||
          key === 'BME_ACCESS_PIN'
        ) {
          if (val !== undefined && val !== '') {
            process.env[key] = val;
          }
        }
      }

      const sync = () => syncEnvFromDisk(syncState);
      sync();
      mountApiRoute(server, '/api/llm', llmHandler, sync);
      mountApiRoute(server, '/api/stt', sttHandler, sync);
      mountApiRoute(server, '/api/auth', authHandler, sync);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), localApiMiddlewarePlugin(env)],
  };
});
