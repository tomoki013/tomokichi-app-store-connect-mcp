import { test } from "node:test";
import assert from "node:assert/strict";
import { ssotSchema } from "../src/config/ssotSchema.js";

test("ssotSchema accepts a realistic full config", () => {
  const result = ssotSchema.safeParse({
    app: { bundleId: "io.tmkch.example" },
    release: { type: "MANUAL" },
    pricing: { type: "FREE" },
    availability: { territories: ["JPN", "USA"] },
    review: { signInRequired: false, usernameEnv: "APP_REVIEW_USERNAME", passwordEnv: "APP_REVIEW_PASSWORD" },
    ageRating: { userGeneratedContent: false, unrestrictedWebAccess: false },
    contentRights: { declaration: "DOES_NOT_USE_THIRD_PARTY_CONTENT" },
  });
  assert.equal(result.success, true);
});

test("ssotSchema requires app.bundleId", () => {
  const result = ssotSchema.safeParse({});
  assert.equal(result.success, false);
});

test("ssotSchema rejects a literal review.password field", () => {
  const result = ssotSchema.safeParse({
    app: { bundleId: "io.tmkch.example" },
    review: { password: "hunter2" },
  });
  assert.equal(result.success, false);
});

test("ssotSchema rejects a literal review.username field", () => {
  const result = ssotSchema.safeParse({
    app: { bundleId: "io.tmkch.example" },
    review: { username: "demo@example.com" },
  });
  assert.equal(result.success, false);
});

test("ssotSchema accepts a minimal config with only app.bundleId", () => {
  const result = ssotSchema.safeParse({ app: { bundleId: "io.tmkch.example" } });
  assert.equal(result.success, true);
});
