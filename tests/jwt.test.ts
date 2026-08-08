import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeJwt, decodeProtectedHeader } from "jose";
import { getSignedJwt, clearJwtCache, validatePrivateKeyPem } from "../src/auth/jwt.js";
import type { AscCredentials } from "../src/auth/config.js";

async function withTestKey(fn: (credentials: AscCredentials) => Promise<void>): Promise<void> {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-jwt-test-"));
  const keyPath = join(dir, "AuthKey_TEST.p8");
  await writeFile(keyPath, pem);

  try {
    await fn({ keyId: "TESTKEYID", issuerId: "test-issuer-id", privateKeyPath: keyPath });
  } finally {
    await rm(dir, { recursive: true, force: true });
    clearJwtCache();
  }
}

test("validatePrivateKeyPem accepts a real ES256 PKCS#8 key and rejects garbage", async () => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  await assert.doesNotReject(() => validatePrivateKeyPem(pem));
  await assert.rejects(
    () => validatePrivateKeyPem("not a key"),
    /not a valid PKCS#8 EC \(ES256\/P-256\) private key/
  );
});

test("getSignedJwt produces a Team API Key JWT with the expected header and claims", async () => {
  await withTestKey(async (credentials) => {
    const token = await getSignedJwt(credentials);
    assert.equal(token.split(".").length, 3);

    const header = decodeProtectedHeader(token);
    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, credentials.keyId);
    assert.equal(header.typ, "JWT");

    const payload = decodeJwt(token);
    assert.equal(payload.iss, credentials.issuerId);
    assert.equal(payload.aud, "appstoreconnect-v1");
    assert.equal(payload.sub, undefined, "Team API Key JWTs must not set sub");
    assert.ok(typeof payload.exp === "number" && typeof payload.iat === "number");
    assert.ok(payload.exp - payload.iat <= 300, "TTL should be a few minutes, not long-lived");
  });
});

test("getSignedJwt caches and reuses a still-valid token instead of re-signing", async () => {
  await withTestKey(async (credentials) => {
    const first = await getSignedJwt(credentials);
    const second = await getSignedJwt(credentials);
    assert.equal(first, second);
  });
});
