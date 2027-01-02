import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateRule, evaluateRules } from "../src/reviewKnowledge/engine.js";
import type { Rule } from "../src/reviewKnowledge/types.js";
import type { PreflightCheck } from "../src/tools/releasePreflight/service.js";

function makeRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: "test.rule",
    title: "Test rule",
    category: "test",
    severity: "required",
    appliesWhen: {},
    verification: { type: "user_confirmation", question: "Did you do the thing?" },
    source: { type: "tomokichi_policy" },
    ...overrides,
  };
}

test("a rule with no applies_when always applies", () => {
  const result = evaluateRule(makeRule(), {}, {}, new Map());
  assert.equal(result.status, "NEEDS_USER_CONFIRMATION");
  assert.equal(result.message, "Did you do the thing?");
});

test("a rule whose applies_when flag is false/missing in context is N/A", () => {
  const rule = makeRule({ appliesWhen: { has_ugc: true } });
  const result = evaluateRule(rule, {}, {}, new Map());
  assert.equal(result.status, "N/A");
  assert.equal(result.message, undefined);
});

test("a rule whose applies_when flag matches context is evaluated", () => {
  const rule = makeRule({ appliesWhen: { has_ugc: true } });
  const result = evaluateRule(rule, { has_ugc: true }, {}, new Map());
  assert.equal(result.status, "NEEDS_USER_CONFIRMATION");
});

test("an answered user_confirmation rule reports PASS with the answer as the message", () => {
  const rule = makeRule();
  const result = evaluateRule(rule, {}, { "test.rule": "Yes, tested on iPhone 17." }, new Map());
  assert.equal(result.status, "PASS");
  assert.equal(result.message, "Yes, tested on iPhone 17.");
});

test("a blank/whitespace-only answer is still treated as unanswered", () => {
  const rule = makeRule();
  const result = evaluateRule(rule, {}, { "test.rule": "   " }, new Map());
  assert.equal(result.status, "NEEDS_USER_CONFIRMATION");
});

test("api_delegate maps each PreflightStatus to the unified vocabulary", () => {
  const cases: Array<[PreflightCheck["status"], string]> = [
    ["pass", "PASS"],
    ["fail", "FAIL"],
    ["warning", "WARN"],
    ["manual_required", "NEEDS_USER_CONFIRMATION"],
  ];
  for (const [apiStatus, expected] of cases) {
    const rule = makeRule({ verification: { type: "api_delegate", apiCheck: "screenshots" } });
    const apiChecks = new Map<string, PreflightCheck>([["screenshots", { name: "screenshots", status: apiStatus, message: "detail" }]]);
    const result = evaluateRule(rule, {}, {}, apiChecks);
    assert.equal(result.status, expected);
    assert.equal(result.message, "detail");
  }
});

test("an answer resolves manual_required only on an answerable api_delegate rule, and never a fail or warning", () => {
  const cases: Array<[PreflightCheck["status"], boolean, string]> = [
    ["manual_required", true, "PASS"],
    ["manual_required", false, "NEEDS_USER_CONFIRMATION"],
    ["fail", true, "FAIL"],
    ["warning", true, "WARN"],
  ];
  for (const [apiStatus, answerable, expected] of cases) {
    const rule = makeRule({ verification: { type: "api_delegate", apiCheck: "x", answerable } });
    const apiChecks = new Map<string, PreflightCheck>([["x", { name: "x", status: apiStatus }]]);
    assert.equal(evaluateRule(rule, {}, { "test.rule": "Checked." }, apiChecks).status, expected);
  }
});

test("api_delegate with no matching check falls back to NEEDS_USER_CONFIRMATION", () => {
  const rule = makeRule({ verification: { type: "api_delegate", apiCheck: "missingCheck" } });
  const result = evaluateRule(rule, {}, {}, new Map());
  assert.equal(result.status, "NEEDS_USER_CONFIRMATION");
});

test("evaluateRules applies every rule in the list independently", () => {
  const rules = [
    makeRule({ id: "a", appliesWhen: { has_iap: true } }),
    makeRule({ id: "b" }),
  ];
  const results = evaluateRules(rules, { has_iap: false }, { b: "done" }, new Map());
  assert.deepEqual(
    results.map((r) => [r.id, r.status]),
    [
      ["a", "N/A"],
      ["b", "PASS"],
    ]
  );
});
