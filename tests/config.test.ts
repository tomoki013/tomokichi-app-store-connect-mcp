import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCredentials, readPrivateKey } from "../src/auth/config.js";

test("loadCredentials throws listing every missing env var", () => {
  assert.throws(
    () => loadCredentials({}),
    /Missing required environment variable\(s\): ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY_PATH/
  );
});

test("loadCredentials throws listing only the vars that are actually missing", () => {
  assert.throws(
    () => loadCredentials({ ASC_KEY_ID: "KID123" }),
    /Missing required environment variable\(s\): ASC_ISSUER_ID, ASC_PRIVATE_KEY_PATH/
  );
});

test("loadCredentials returns trimmed values when all vars are present", () => {
  const creds = loadCredentials({
    ASC_KEY_ID: " KID123 ",
    ASC_ISSUER_ID: " issuer-abc ",
    ASC_PRIVATE_KEY_PATH: "/tmp/AuthKey_KID123.p8",
  });
  assert.deepEqual(creds, {
    keyId: "KID123",
    issuerId: "issuer-abc",
    privateKeyPath: "/tmp/AuthKey_KID123.p8",
  });
});

test("loadCredentials expands a leading ~ in the private key path", () => {
  const creds = loadCredentials({
    ASC_KEY_ID: "KID123",
    ASC_ISSUER_ID: "issuer-abc",
    ASC_PRIVATE_KEY_PATH: "~/.config/appstore-connect-mcp/AuthKey_KID123.p8",
  });
  assert.ok(!creds.privateKeyPath.startsWith("~"));
  assert.ok(creds.privateKeyPath.endsWith(".config/appstore-connect-mcp/AuthKey_KID123.p8"));
});

test("readPrivateKey returns file contents and rejects with a path-only, key-free message on failure", async () => {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-test-"));
  try {
    const keyPath = join(dir, "AuthKey_TEST.p8");
    await writeFile(keyPath, "-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n");

    const contents = await readPrivateKey({
      keyId: "TEST",
      issuerId: "issuer",
      privateKeyPath: keyPath,
    });
    assert.match(contents, /BEGIN PRIVATE KEY/);

    await assert.rejects(
      () =>
        readPrivateKey({
          keyId: "TEST",
          issuerId: "issuer",
          privateKeyPath: join(dir, "does-not-exist.p8"),
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /Could not read private key file/);
        assert.doesNotMatch(err.message, /BEGIN PRIVATE KEY/);
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
