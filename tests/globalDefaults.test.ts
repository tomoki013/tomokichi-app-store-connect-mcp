import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadGlobalDefaults, globalDefaultsPath } from "../src/config/globalDefaultsLoader.js";
import { applyGlobalDefaults } from "../src/config/mergeDefaults.js";

test("globalDefaultsPath falls back to ~/.config/appstore-connect-mcp/defaults.yml", () => {
  const p = globalDefaultsPath({});
  assert.match(p, /\.config\/appstore-connect-mcp\/defaults\.yml$/);
});

test("globalDefaultsPath honors ASC_GLOBAL_DEFAULTS_PATH", () => {
  const p = globalDefaultsPath({ ASC_GLOBAL_DEFAULTS_PATH: "/tmp/custom-defaults.yml" });
  assert.equal(p, "/tmp/custom-defaults.yml");
});

test("loadGlobalDefaults returns {} when the file doesn't exist", async () => {
  const result = await loadGlobalDefaults("/nonexistent/path/defaults.yml");
  assert.deepEqual(result, {});
});

test("loadGlobalDefaults parses a real defaults file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-defaults-test-"));
  try {
    const path = join(dir, "defaults.yml");
    await writeFile(
      path,
      "metadata:\n  copyright: 2026 Tomokichi\n  supportUrl: https://tmkch.io/support\nreview:\n  contactFirstName: Tomoki\nrelease:\n  type: AFTER_APPROVAL\n"
    );
    const result = await loadGlobalDefaults(path);
    assert.equal(result.metadata?.copyright, "2026 Tomokichi");
    assert.equal(result.metadata?.supportUrl, "https://tmkch.io/support");
    assert.equal(result.review?.contactFirstName, "Tomoki");
    assert.equal(result.release?.type, "AFTER_APPROVAL");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadGlobalDefaults rejects an invalid file instead of silently ignoring it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-defaults-test-"));
  try {
    const path = join(dir, "defaults.yml");
    await writeFile(path, "release:\n  type: NOT_A_REAL_TYPE\n");
    await assert.rejects(() => loadGlobalDefaults(path), /Invalid global defaults file/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("applyGlobalDefaults fills in copyright when the app config leaves it empty", () => {
  const merged = applyGlobalDefaults(
    { app: { bundleId: "io.tmkch.example" } },
    { metadata: { copyright: "2026 Tomokichi" } }
  );
  assert.equal(merged.release?.copyright, "2026 Tomokichi");
});

test("applyGlobalDefaults never overrides an app-specified copyright", () => {
  const merged = applyGlobalDefaults(
    { app: { bundleId: "io.tmkch.example" }, release: { copyright: "2025 SomeoneElse" } },
    { metadata: { copyright: "2026 Tomokichi" } }
  );
  assert.equal(merged.release?.copyright, "2025 SomeoneElse");
});

test("applyGlobalDefaults fills in review contact fields from global defaults", () => {
  const merged = applyGlobalDefaults(
    { app: { bundleId: "io.tmkch.example" } },
    { review: { contactFirstName: "Tomoki", contactEmail: "tomoki@example.com" } }
  );
  assert.equal(merged.review?.contactFirstName, "Tomoki");
  assert.equal(merged.review?.contactEmail, "tomoki@example.com");
});

test("applyGlobalDefaults leaves app-specific-only fields (e.g. pricing, ageRating) untouched", () => {
  const merged = applyGlobalDefaults(
    { app: { bundleId: "io.tmkch.example" }, pricing: { type: "FREE" } },
    { metadata: { copyright: "2026 Tomokichi" } }
  );
  assert.equal(merged.pricing?.type, "FREE");
});
