import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidVersion, assertValidVersion, incrementVersion } from "../src/utils/version.js";

test("isValidVersion accepts strict Major.Minor.Patch", () => {
  for (const v of ["1.0.0", "1.2.3", "10.20.30", "0.0.1"]) {
    assert.equal(isValidVersion(v), true, v);
  }
});

test("isValidVersion rejects anything not strict Major.Minor.Patch", () => {
  for (const v of ["1.0", "1", "v1.0.0", "1.0-beta", "1.0.0-beta", "01.0.0", "1.0.0.0", ""]) {
    assert.equal(isValidVersion(v), false, v);
  }
});

test("assertValidVersion throws a descriptive, non-corrective error for an invalid version", () => {
  assert.throws(() => assertValidVersion("1.0"), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /Invalid marketing version: "1\.0"/);
    assert.match(err.message, /Major\.Minor\.Patch/);
    assert.match(err.message, /1\.0\.0/);
    return true;
  });
});

test("assertValidVersion does not throw for a valid version", () => {
  assert.doesNotThrow(() => assertValidVersion("2.4.7"));
});

test("incrementVersion bumps patch/minor/major correctly", () => {
  assert.equal(incrementVersion("1.2.3", "patch"), "1.2.4");
  assert.equal(incrementVersion("1.2.3", "minor"), "1.3.0");
  assert.equal(incrementVersion("1.2.3", "major"), "2.0.0");
});

test("incrementVersion resets lower components", () => {
  assert.equal(incrementVersion("1.2.3", "minor"), "1.3.0");
  assert.equal(incrementVersion("1.2.3", "major"), "2.0.0");
});

test("incrementVersion rejects an invalid input version instead of guessing", () => {
  assert.throws(() => incrementVersion("1.2", "patch"), /Invalid marketing version/);
});
