import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asc, __internal } from "../src/asc/client.js";
import { AppStoreConnectError, AscNetworkError } from "../src/asc/errors.js";
import { clearJwtCache } from "../src/auth/jwt.js";

async function withEnvAndKey(fn: () => Promise<void>): Promise<void> {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-client-test-"));
  const keyPath = join(dir, "AuthKey_TEST.p8");
  await writeFile(keyPath, pem);

  const prev = {
    ASC_KEY_ID: process.env.ASC_KEY_ID,
    ASC_ISSUER_ID: process.env.ASC_ISSUER_ID,
    ASC_PRIVATE_KEY_PATH: process.env.ASC_PRIVATE_KEY_PATH,
  };
  process.env.ASC_KEY_ID = "TESTKEYID";
  process.env.ASC_ISSUER_ID = "test-issuer-id";
  process.env.ASC_PRIVATE_KEY_PATH = keyPath;

  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearJwtCache();
    await rm(dir, { recursive: true, force: true });
  }
}

test("asc.get sends a Bearer Authorization header built from a real signed JWT", async () => {
  await withEnvAndKey(async () => {
    let capturedInit: RequestInit | undefined;
    let capturedUrl: string | undefined;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedInit = init;
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;

    try {
      await asc.get("/v1/apps");
    } finally {
      globalThis.fetch = originalFetch;
    }

    assert.equal(capturedUrl, "https://api.appstoreconnect.apple.com/v1/apps");
    const headers = capturedInit?.headers as Record<string, string>;
    assert.match(headers.Authorization, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    assert.equal(headers.Accept, "application/json");
  });
});

test("asc.post sends a JSON content-type and body", async () => {
  await withEnvAndKey(async () => {
    let capturedInit: RequestInit | undefined;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      capturedInit = init;
      return new Response(JSON.stringify({ data: {} }), { status: 201 });
    }) as typeof fetch;

    try {
      await asc.post("/v1/appStoreVersions", { data: { type: "appStoreVersions" } });
    } finally {
      globalThis.fetch = originalFetch;
    }

    const headers = capturedInit?.headers as Record<string, string>;
    assert.equal(headers["Content-Type"], "application/json");
    assert.equal(capturedInit?.body, JSON.stringify({ data: { type: "appStoreVersions" } }));
    assert.equal(capturedInit?.method, "POST");
  });
});

test("a non-2xx JSON response is surfaced as an AppStoreConnectError", async () => {
  await withEnvAndKey(async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ errors: [{ status: "404", title: "Not Found", detail: "No such app" }] }),
        { status: 404 }
      )) as typeof fetch;

    try {
      await assert.rejects(() => asc.get("/v1/apps/does-not-exist"), (err: unknown) => {
        assert.ok(err instanceof AppStoreConnectError);
        assert.equal(err.status, 404);
        assert.match(err.message, /Reason: Not Found: No such app/);
        return true;
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("a network failure is surfaced as an AscNetworkError, not a raw exception", async () => {
  await withEnvAndKey(async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    try {
      await assert.rejects(() => asc.get("/v1/apps"), (err: unknown) => {
        assert.ok(err instanceof AscNetworkError);
        return true;
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("a 204 response resolves to undefined without attempting to parse a body", async () => {
  await withEnvAndKey(async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;

    try {
      const result = await __internal.request("DELETE", "/v1/betaGroups/1/relationships/builds");
      assert.equal(result, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("asc.get retries on a 429 and succeeds once the retry returns 200", async () => {
  await withEnvAndKey(async () => {
    let calls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls++;
      if (calls === 1) return new Response(JSON.stringify({ errors: [{ title: "Rate limited" }] }), { status: 429 });
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as typeof fetch;

    try {
      const result = await asc.get("/v1/apps");
      assert.deepEqual(result, { data: [] });
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("asc.post never retries on a 429 — write requests fail immediately", async () => {
  await withEnvAndKey(async () => {
    let calls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ errors: [{ title: "Rate limited" }] }), { status: 429 });
    }) as typeof fetch;

    try {
      await assert.rejects(() => asc.post("/v1/appStoreVersions", { data: {} }), AppStoreConnectError);
      assert.equal(calls, 1, "POST must not be retried automatically");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
