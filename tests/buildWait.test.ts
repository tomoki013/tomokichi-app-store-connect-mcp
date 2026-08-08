import { test } from "node:test";
import assert from "node:assert/strict";
import { pollUntilTerminal, ascBuildWait } from "../src/tools/buildWait/service.js";

test("pollUntilTerminal resolves SUCCESS once the fetched state is terminal-success", async () => {
  let calls = 0;
  const result = await pollUntilTerminal(
    async () => {
      calls++;
      return calls < 3
        ? { state: "PROCESSING", terminalSuccess: false, terminalFailure: false }
        : { state: "VALID", terminalSuccess: true, terminalFailure: false };
    },
    10,
    0.02
  );
  assert.equal(result.outcome, "SUCCESS");
  assert.equal(result.appleState, "VALID");
  assert.equal(calls, 3);
});

test("pollUntilTerminal resolves FAILED with errors once the fetched state is terminal-failure", async () => {
  const result = await pollUntilTerminal(
    async () => ({ state: "FAILED", terminalSuccess: false, terminalFailure: true, errors: ["bad binary"] }),
    10,
    0.02
  );
  assert.equal(result.outcome, "FAILED");
  assert.deepEqual(result.errors, ["bad binary"]);
});

test("pollUntilTerminal resolves TIMEOUT if the deadline passes with no terminal state", async () => {
  const result = await pollUntilTerminal(
    async () => ({ state: "PROCESSING", terminalSuccess: false, terminalFailure: false }),
    0.05,
    0.02
  );
  assert.equal(result.outcome, "TIMEOUT");
  assert.equal(result.appleState, "PROCESSING");
});

test("pollUntilTerminal resolves CANCELLED when the abort signal fires", async () => {
  const controller = new AbortController();
  const promise = pollUntilTerminal(
    async () => ({ state: "PROCESSING", terminalSuccess: false, terminalFailure: false }),
    10,
    0.02,
    controller.signal
  );
  controller.abort();
  const result = await promise;
  assert.equal(result.outcome, "CANCELLED");
});

test("ascBuildWait rejects when both buildId and buildUploadId are given, or neither", async () => {
  await assert.rejects(() => ascBuildWait({}), /exactly one/);
  await assert.rejects(
    () => ascBuildWait({ buildId: "1", buildUploadId: "2" }),
    /exactly one/
  );
});
