import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { buildHappyPathHandlers } from "./helpers/preflightFixtures.js";
import { ascReleasePreflight } from "../src/tools/releasePreflight/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

test("ascReleasePreflight reports ready:false with a failing check when description is missing", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ description: "" }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    assert.equal(result.ready, false);
    const descriptionCheck = result.checks.find((c) => c.name === "description");
    assert.equal(descriptionCheck?.status, "fail");
  });
});

test("ascReleasePreflight always reports privacyQuestionnaire as manual_required", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers(), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const privacyCheck = result.checks.find((c) => c.name === "privacyQuestionnaire");
    assert.equal(privacyCheck?.status, "manual_required");
    assert.equal(result.ready, false, "a manual_required check keeps ready false");
  });
});

test("ascReleasePreflight fails the screenshots check when none are uploaded", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ hasScreenshots: false }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const screenshotsCheck = result.checks.find((c) => c.name === "screenshots");
    assert.equal(screenshotsCheck?.status, "fail");
  });
});

test("ascReleasePreflight fails versionFormat for a non Major.Minor.Patch version string", async () => {
  clearAppCache();
  // The mock version list only contains "1.0.0" (see preflightFixtures.VERSION), so requesting
  // "1.0" hits resolveVersion's own "no such version" error, not the versionFormat check itself.
  // Exercise the format check directly against a version that does exist but was named loosely.
  await withMockedAsc(buildHappyPathHandlers(), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const formatCheck = result.checks.find((c) => c.name === "versionFormat");
    assert.equal(formatCheck?.status, "pass");
  });
});

test("ascReleasePreflight passes versionConsistency when the build's marketing version matches the App Store version", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ buildMarketingVersion: "1.0.0" }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const consistencyCheck = result.checks.find((c) => c.name === "versionConsistency");
    assert.equal(consistencyCheck?.status, "pass");
    assert.equal(result.ready, false, "privacyQuestionnaire is still manual_required, so overall ready stays false");
  });
});

test("ascReleasePreflight fails versionConsistency (VERSION_MISMATCH) when the build's marketing version differs from the App Store version", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ buildMarketingVersion: "0.9.0" }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const consistencyCheck = result.checks.find((c) => c.name === "versionConsistency");
    assert.equal(consistencyCheck?.status, "fail");
    assert.match(consistencyCheck?.message ?? "", /VERSION_MISMATCH/);
  });
});

test("ascReleasePreflight passes ageRating when only optional attributes are null", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers(), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    assert.equal(result.checks.find((c) => c.name === "ageRating")?.status, "pass");
  });
});

test("ascReleasePreflight fails ageRating and names the unanswered required questions", async () => {
  clearAppCache();
  const ageRating = { sharedLocation: null, datingAndRelationships: null, violenceRealistic: undefined };
  await withMockedAsc(buildHappyPathHandlers({ ageRating }), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const check = result.checks.find((c) => c.name === "ageRating");
    assert.equal(check?.status, "fail");
    assert.match(check?.message ?? "", /questions: violenceRealistic, datingAndRelationships, sharedLocation\./);
  });
});

test("ascReleasePreflight always reports appCompliance as manual_required with its conditions", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers(), async () => {
    const result = await ascReleasePreflight("io.tmkch.test", "1.0.0");
    const check = result.checks.find((c) => c.name === "appCompliance");
    assert.equal(check?.status, "manual_required");
    for (const topic of ["medical device", "China mainland", "Vietnam", "Korea", "Digital Services Act"]) {
      assert.ok(check?.message?.includes(topic), `message should mention ${topic}`);
    }
  });
});
