import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { buildHappyPathHandlers } from "./helpers/preflightFixtures.js";
import { ascReleasePreflight } from "../src/tools/releasePreflight/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

test("ascReleasePreflight reports ready:false with a failing check when description is missing", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ description: "" }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0");
    assert.equal(result.ready, false);
    const descriptionCheck = result.checks.find((c) => c.name === "description");
    assert.equal(descriptionCheck?.status, "fail");
  });
});

test("ascReleasePreflight always reports privacyQuestionnaire as manual_required", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers(), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0");
    const privacyCheck = result.checks.find((c) => c.name === "privacyQuestionnaire");
    assert.equal(privacyCheck?.status, "manual_required");
    assert.equal(result.ready, false, "a manual_required check keeps ready false");
  });
});

test("ascReleasePreflight fails the screenshots check when none are uploaded", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ hasScreenshots: false }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0");
    const screenshotsCheck = result.checks.find((c) => c.name === "screenshots");
    assert.equal(screenshotsCheck?.status, "fail");
  });
});
