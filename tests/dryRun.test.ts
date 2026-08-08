import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDryRunResult } from "../src/utils/dryRun.js";

test("buildDryRunResult only reports fields that actually change", () => {
  const result = buildDryRunResult(
    "asc_metadata_update",
    { description: "old desc", keywords: "same" },
    { description: "new desc", keywords: "same", promotionalText: undefined }
  );
  assert.equal(result.dryRun, true);
  assert.equal(result.action, "asc_metadata_update");
  assert.deepEqual(result.changes, [{ field: "description", old: "old desc", new: "new desc" }]);
});

test("buildDryRunResult reports an empty changes list for a no-op update", () => {
  const result = buildDryRunResult("asc_version_update", { versionString: "1.0" }, {});
  assert.deepEqual(result.changes, []);
});

test("buildDryRunResult treats a missing current field as undefined -> new", () => {
  const result = buildDryRunResult("asc_version_select_build", {}, { buildId: "42" });
  assert.deepEqual(result.changes, [{ field: "buildId", old: undefined, new: "42" }]);
});
