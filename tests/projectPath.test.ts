import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveProjectPath, assertSafePathSegment } from "../src/utils/projectPath.js";

test("resolveProjectPath resolves a normal relative path under the root", () => {
  const result = resolveProjectPath("/tmp/project", ".appstore", "appstore.yml");
  assert.equal(result, "/tmp/project/.appstore/appstore.yml");
});

test("resolveProjectPath rejects a '..' escape out of the root", () => {
  assert.throws(() => resolveProjectPath("/tmp/project", "..", "..", "etc", "passwd"), /outside project root/);
});

test("resolveProjectPath rejects an absolute-path segment that escapes the root", () => {
  assert.throws(() => resolveProjectPath("/tmp/project", "/etc/passwd"), /outside project root/);
});

test("assertSafePathSegment accepts realistic locale codes", () => {
  assert.doesNotThrow(() => assertSafePathSegment("en-US", "locale"));
  assert.doesNotThrow(() => assertSafePathSegment("zh-Hans-CN", "locale"));
  assert.doesNotThrow(() => assertSafePathSegment("ja", "locale"));
});

test("assertSafePathSegment rejects traversal and separators", () => {
  assert.throws(() => assertSafePathSegment("..", "locale"));
  assert.throws(() => assertSafePathSegment("../../etc", "locale"));
  assert.throws(() => assertSafePathSegment("a/b", "locale"));
  assert.throws(() => assertSafePathSegment("a\\b", "locale"));
  assert.throws(() => assertSafePathSegment(".", "locale"));
});
