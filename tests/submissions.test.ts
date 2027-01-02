import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { buildHappyPathHandlers } from "./helpers/preflightFixtures.js";
import { ascSubmitForReview } from "../src/tools/submissions/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

test("ascSubmitForReview refuses to submit when preflight has a hard failure, without prompting for confirmation", async () => {
  clearAppCache();
  let confirmCalled = false;
  const neverConfirm = async () => {
    confirmCalled = true;
    return true;
  };

  await withMockedAsc(buildHappyPathHandlers({ description: "" }), async () => {
    const result = await ascSubmitForReview("io.tmkch.test", "1.0.0", neverConfirm);
    assert.equal(result.submitted, false);
    assert.match(result.reason ?? "", /Preflight failed/);
    assert.equal(confirmCalled, false, "must never even ask for confirmation on a preflight failure");
  });
});

test("ascSubmitForReview does not submit when the user cancels the confirmation dialog", async () => {
  clearAppCache();
  let postedSubmissionItem = false;

  await withMockedAsc(
    [
      ...buildHappyPathHandlers(),
      (url) =>
        url.includes("/reviewSubmissions?filter") ? { status: 200, body: { data: [] } } : undefined,
      (url, init) => {
        if (url.endsWith("/v1/reviewSubmissionItems") && init?.method === "POST") {
          postedSubmissionItem = true;
          return { status: 201, body: { data: { id: "item1" } } };
        }
        return undefined;
      },
    ],
    async () => {
      const result = await ascSubmitForReview("io.tmkch.test", "1.0.0", async () => false);
      assert.equal(result.submitted, false);
      assert.match(result.reason ?? "", /cancelled/);
      assert.equal(postedSubmissionItem, false);
    }
  );
});

test("ascSubmitForReview submits via the ReviewSubmission API once preflight passes and the user confirms", async () => {
  clearAppCache();
  let createdReviewSubmission = false;
  let addedItem = false;
  let patchedSubmitted = false;

  await withMockedAsc(
    [
      ...buildHappyPathHandlers(),
      (url) => (url.includes("/reviewSubmissions?filter") ? { status: 200, body: { data: [] } } : undefined),
      (url, init) => {
        if (url.endsWith("/v1/reviewSubmissions") && init?.method === "POST") {
          createdReviewSubmission = true;
          return { status: 201, body: { data: { id: "rs1" } } };
        }
        return undefined;
      },
      (url, init) => {
        if (url.endsWith("/v1/reviewSubmissionItems") && init?.method === "POST") {
          addedItem = true;
          return { status: 201, body: { data: { id: "item1" } } };
        }
        return undefined;
      },
      (url, init) => {
        if (url.endsWith("/v1/reviewSubmissions/rs1") && init?.method === "PATCH") {
          patchedSubmitted = JSON.parse(init.body as string).data.attributes.submitted === true;
          return { status: 200, body: { data: { id: "rs1" } } };
        }
        return undefined;
      },
    ],
    async () => {
      const result = await ascSubmitForReview("io.tmkch.test", "1.0.0", async () => true);
      assert.equal(result.submitted, true);
      assert.equal(createdReviewSubmission, true);
      assert.equal(addedItem, true);
      assert.equal(patchedSubmitted, true);
    }
  );
});

test("ascSubmitForReview refuses to submit when a required age rating question is unanswered", async () => {
  clearAppCache();
  await withMockedAsc(buildHappyPathHandlers({ ageRating: { datingAndRelationships: null } }), async () => {
    const result = await ascSubmitForReview("io.tmkch.test", "1.0.0", async () => {
      throw new Error("must not ask for confirmation");
    });
    assert.equal(result.submitted, false);
    assert.match(result.reason ?? "", /Preflight failed \(ageRating\)/);
  });
});
