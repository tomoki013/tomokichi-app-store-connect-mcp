import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascReviewGet, ascReviewUpdate } from "../src/tools/review/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const VERSION = { id: "v1", attributes: { versionString: "1.0", platform: "IOS", appStoreState: "PREPARE_FOR_SUBMISSION", createdDate: "2026-01-01" } };

const REVIEW_DETAIL_WITH_PASSWORD = {
  id: "rd1",
  attributes: {
    contactFirstName: "Ada",
    contactLastName: "Lovelace",
    contactEmail: "ada@example.com",
    contactPhone: "+1-555-0100",
    demoAccountRequired: true,
    demoAccountName: "demo@example.com",
    demoAccountPassword: "super-secret-value",
    notes: "Use the demo account to log in.",
  },
};

function commonHandlers() {
  return [
    (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined),
    (url: string) => (url.includes("/appStoreVersions?") ? { status: 200, body: { data: [VERSION] } } : undefined),
  ];
}

test("ascReviewGet never returns the demo account password, only demoAccountConfigured", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      ...commonHandlers(),
      (url: string) =>
        url.includes("/appStoreReviewDetail") && !url.includes("appStoreReviewDetails/")
          ? { status: 200, body: { data: REVIEW_DETAIL_WITH_PASSWORD } }
          : undefined,
      (url: string) =>
        url.includes("/appStoreReviewDetails/rd1")
          ? { status: 200, body: { data: REVIEW_DETAIL_WITH_PASSWORD } }
          : undefined,
    ],
    async () => {
      const result = await ascReviewGet("io.tmkch.test", "1.0");
      assert.equal(JSON.stringify(result).includes("super-secret-value"), false);
      assert.equal(result.demoAccountConfigured, true);
      assert.equal(result.demoAccountName, "demo@example.com");
      assert.equal("demoAccountPassword" in result, false);
    }
  );
});

test("ascReviewUpdate dryRun diff never includes the raw password value", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      ...commonHandlers(),
      (url: string) =>
        url.includes("/appStoreReviewDetail") && !url.includes("appStoreReviewDetails/")
          ? { status: 200, body: { data: REVIEW_DETAIL_WITH_PASSWORD } }
          : undefined,
      (url: string) =>
        url.includes("/appStoreReviewDetails/rd1")
          ? { status: 200, body: { data: REVIEW_DETAIL_WITH_PASSWORD } }
          : undefined,
    ],
    async () => {
      const result = await ascReviewUpdate("io.tmkch.test", "1.0", { demoAccountPassword: "brand-new-password" }, true);
      const serialized = JSON.stringify(result);
      assert.equal(serialized.includes("brand-new-password"), false);
      assert.equal(serialized.includes("super-secret-value"), false);
      assert.equal((result as { dryRun: boolean }).dryRun, true);
    }
  );
});
