import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { buildHappyPathHandlers } from "./helpers/preflightFixtures.js";
import { buildAppContextHandlers } from "./helpers/reviewKnowledgeFixtures.js";
import { ascAppReviewPreflight, getPendingQuestions } from "../src/tools/appReviewPreflight/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

async function withTempAnswerStore(fn: () => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "asc-mcp-state-"));
  const prev = process.env.ASC_STATE_DIR;
  process.env.ASC_STATE_DIR = dir;
  try {
    await fn();
  } finally {
    if (prev === undefined) delete process.env.ASC_STATE_DIR;
    else process.env.ASC_STATE_DIR = prev;
    await rm(dir, { recursive: true, force: true });
  }
}

test("asc_app_review_preflight: new-app rules surface as NEEDS_USER_CONFIRMATION and block readiness", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    await withMockedAsc([...buildHappyPathHandlers(), ...buildAppContextHandlers()], async () => {
      const result = await ascAppReviewPreflight("io.tmkch.test", "1.0.0");

      // Base checklist is otherwise all-happy-path (except the always-manual privacy questionnaire).
      const recording = result.checks.find((c) => c.id === "review.new-app.physical-device-recording");
      assert.equal(recording?.status, "NEEDS_USER_CONFIRMATION");

      // Conditional checklists (IAP/subscriptions/UGC/accounts) don't apply here.
      const iapCheck = result.checks.find((c) => c.id === "review.iap.sandbox-tested");
      assert.equal(iapCheck?.status, "N/A");
      const ugcCheck = result.checks.find((c) => c.id === "review.ugc.reporting-blocking");
      assert.equal(ugcCheck?.status, "N/A");

      assert.equal(result.readyForSubmission, false);
      assert.ok(result.summary.needsUserConfirmation > 0);

      const pending = getPendingQuestions(result);
      assert.ok(pending.some((q) => q.id === "review.new-app.physical-device-recording"));
    });
  });
});

test("asc_app_review_preflight: answers resolve NEEDS_USER_CONFIRMATION to PASS and persist across calls", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    await withMockedAsc([...buildHappyPathHandlers(), ...buildAppContextHandlers()], async () => {
      const first = await ascAppReviewPreflight("io.tmkch.test", "1.0.0", {
        answers: { "review.new-app.physical-device-recording": "Yes, iPhone 17 / iOS 26." },
      });
      const recording = first.checks.find((c) => c.id === "review.new-app.physical-device-recording");
      assert.equal(recording?.status, "PASS");
      assert.equal(recording?.message, "Yes, iPhone 17 / iOS 26.");
    });

    clearAppCache();
    // Second call, same app+version, no answers supplied — the persisted answer should still apply.
    await withMockedAsc([...buildHappyPathHandlers(), ...buildAppContextHandlers()], async () => {
      const second = await ascAppReviewPreflight("io.tmkch.test", "1.0.0");
      const recording = second.checks.find((c) => c.id === "review.new-app.physical-device-recording");
      assert.equal(recording?.status, "PASS");
    });
  });
});

test("asc_app_review_preflight: conditional checklists activate only when context flags are set", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    await withMockedAsc(
      [...buildHappyPathHandlers(), ...buildAppContextHandlers({ iapCount: 1, subscriptionGroupCount: 0 })],
      async () => {
        const result = await ascAppReviewPreflight("io.tmkch.test", "1.0.0", {
          context: { hasUgc: true },
        });

        const iapCheck = result.checks.find((c) => c.id === "review.iap.sandbox-tested");
        assert.equal(iapCheck?.status, "NEEDS_USER_CONFIRMATION", "has_iap is auto-detected from asc_iap_list");

        const subCheck = result.checks.find((c) => c.id === "review.subscription.sandbox-tested");
        assert.equal(subCheck?.status, "N/A", "no subscription groups exist");

        const ugcCheck = result.checks.find((c) => c.id === "review.ugc.reporting-blocking");
        assert.equal(ugcCheck?.status, "NEEDS_USER_CONFIRMATION", "hasUgc was passed explicitly");

        const accountsCheck = result.checks.find((c) => c.id === "review.accounts.account-deletion");
        assert.equal(accountsCheck?.status, "N/A", "hasAccounts was not passed");
      }
    );
  });
});

test("asc_app_review_preflight: a base FAIL (e.g. missing description) still blocks readiness", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    await withMockedAsc([...buildHappyPathHandlers({ description: "" }), ...buildAppContextHandlers()], async () => {
      const result = await ascAppReviewPreflight("io.tmkch.test", "1.0.0");
      const descriptionCheck = result.checks.find((c) => c.id === "base.description");
      assert.equal(descriptionCheck?.status, "FAIL");
      assert.equal(result.readyForSubmission, false);
      assert.ok(result.summary.fail > 0);
    });
  });
});

test("asc_app_review_preflight: unanswered age rating is FAIL and App Compliance needs confirmation", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    const handlers = [...buildHappyPathHandlers({ ageRating: { sharedLocation: null } }), ...buildAppContextHandlers()];
    await withMockedAsc(handlers, async () => {
      const result = await ascAppReviewPreflight("io.tmkch.test", "1.0.0");
      const ageRating = result.checks.find((c) => c.id === "base.age-rating");
      assert.equal(ageRating?.status, "FAIL");
      assert.match(ageRating?.message ?? "", /sharedLocation/);
      const compliance = result.checks.find((c) => c.id === "base.app-compliance");
      assert.equal(compliance?.status, "NEEDS_USER_CONFIRMATION");
      assert.match(compliance?.message ?? "", /App Compliance/);
    });
  });
});

test("asc_app_review_preflight: App Privacy and App Compliance can be confirmed through answers", async () => {
  clearAppCache();
  await withTempAnswerStore(async () => {
    await withMockedAsc([...buildHappyPathHandlers(), ...buildAppContextHandlers()], async () => {
      const ids = ["base.app-privacy-questionnaire", "base.app-compliance"];
      const answers = Object.fromEntries(ids.map((id) => [id, "Checked in App Store Connect."]));
      const result = await ascAppReviewPreflight("io.tmkch.test", "1.0.0", { answers });
      for (const id of ids) assert.equal(result.checks.find((c) => c.id === id)?.status, "PASS");
    });
  });
});
