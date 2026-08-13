import { test } from "node:test";
import assert from "node:assert/strict";
import { AppStoreConnectError, AscNetworkError } from "../src/asc/errors.js";

test("AppStoreConnectError formats Apple's error title/detail with a status-specific suggestion", () => {
  const err = new AppStoreConnectError(403, {
    errors: [{ status: "403", code: "FORBIDDEN_ERROR", title: "Forbidden", detail: "Not allowed" }],
  });
  assert.equal(err.status, 403);
  assert.equal(err.code, "FORBIDDEN_ERROR");
  assert.match(err.message, /^HTTP 403/);
  assert.match(err.message, /Reason: Forbidden: Not allowed/);
  assert.match(err.message, /Suggestion: .*role in App Store Connect/);
});

test("AppStoreConnectError falls back gracefully when Apple sends no error body", () => {
  const err = new AppStoreConnectError(500, undefined);
  assert.match(err.message, /^HTTP 500/);
  assert.match(err.message, /Reason: Unknown error/);
  assert.match(err.message, /Suggestion: .*server-side error/);
});

test("AppStoreConnectError message never includes Authorization or Bearer tokens", () => {
  const err = new AppStoreConnectError(401, {
    errors: [{ title: "Unauthenticated", detail: "The Authorization header is invalid" }],
  });
  assert.doesNotMatch(err.message, /Bearer /);
  assert.match(err.message, /Suggestion: .*ASC_KEY_ID/);
});

test("AppStoreConnectError exposes the full errors array and lists every reason in the message, not just the first", () => {
  const err = new AppStoreConnectError(409, {
    errors: [
      { status: "409", code: "ENTITY_ERROR.RELATIONSHIP.INVALID", title: "Subscription review required", detail: "New subscriptions must be reviewed with this submission." },
      { status: "409", code: "ENTITY_ERROR.ATTRIBUTE.REQUIRED", title: "Missing screenshot", detail: "App Store review screenshot is required for subscription X." },
    ],
  });
  assert.equal(err.errors.length, 2);
  assert.equal(err.errors[0]?.code, "ENTITY_ERROR.RELATIONSHIP.INVALID");
  assert.match(err.message, /Reasons \(2\)/);
  assert.match(err.message, /1\. Subscription review required: New subscriptions must be reviewed with this submission\./);
  assert.match(err.message, /2\. Missing screenshot: App Store review screenshot is required for subscription X\./);
});

test("AppStoreConnectError.errors is an empty array when Apple sends no error body", () => {
  const err = new AppStoreConnectError(500, undefined);
  assert.deepEqual(err.errors, []);
});

test("AscNetworkError wraps the underlying cause without leaking internals", () => {
  const err = new AscNetworkError(new Error("ECONNREFUSED"));
  assert.match(err.message, /Failed to reach the App Store Connect API/);
  assert.match(err.message, /ECONNREFUSED/);
});
