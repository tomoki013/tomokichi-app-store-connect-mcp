import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearJwtCache } from "../../src/auth/jwt.js";

export type RouteHandler = (url: string, init: RequestInit | undefined) => { status: number; body?: unknown } | undefined;

/**
 * Sets up throwaway ASC_* credentials for the duration of `fn`, and routes
 * every `fetch` call through `handlers` in order (first match wins). Mirrors
 * the pattern in tests/client.test.ts, generalized for tests that need
 * several distinct endpoints mocked in one flow (preflight, sync, etc).
 */
export async function withMockedAsc(handlers: RouteHandler[], fn: () => Promise<void>): Promise<void> {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-mock-test-"));
  const keyPath = join(dir, "AuthKey_TEST.p8");
  await writeFile(keyPath, pem);

  const prevEnv = {
    ASC_KEY_ID: process.env.ASC_KEY_ID,
    ASC_ISSUER_ID: process.env.ASC_ISSUER_ID,
    ASC_PRIVATE_KEY_PATH: process.env.ASC_PRIVATE_KEY_PATH,
  };
  process.env.ASC_KEY_ID = "TESTKEYID";
  process.env.ASC_ISSUER_ID = "test-issuer-id";
  process.env.ASC_PRIVATE_KEY_PATH = keyPath;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    for (const handler of handlers) {
      const result = handler(url, init);
      if (result) {
        return new Response(result.body !== undefined ? JSON.stringify(result.body) : null, {
          status: result.status,
        });
      }
    }
    throw new Error(`Unhandled mock request: ${init?.method ?? "GET"} ${url}`);
  }) as typeof fetch;

  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearJwtCache();
    await rm(dir, { recursive: true, force: true });
  }
}
