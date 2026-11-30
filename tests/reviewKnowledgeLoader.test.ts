import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRules } from "../src/reviewKnowledge/ruleLoader.js";

test("loadRules loads the real review-knowledge/checklists/*.yaml without error", async () => {
  const rules = await loadRules();
  assert.ok(rules.length > 0);
  const ids = rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "rule ids must be unique");
  assert.ok(ids.includes("review.new-app.physical-device-recording"));
  assert.ok(ids.includes("base.screenshots"));
});

test("loadRules throws on a duplicate rule id across files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "review-knowledge-dup-"));
  const checklistsDir = join(dir, "checklists");
  await mkdir(checklistsDir, { recursive: true });
  await writeFile(
    join(checklistsDir, "a.yaml"),
    "rules:\n  - id: dup.rule\n    title: A\n    category: test\n    verification: { type: user_confirmation, question: q }\n    source: { type: tomokichi_policy }\n"
  );
  await writeFile(
    join(checklistsDir, "b.yaml"),
    "rules:\n  - id: dup.rule\n    title: B\n    category: test\n    verification: { type: user_confirmation, question: q }\n    source: { type: tomokichi_policy }\n"
  );

  const prev = process.env.ASC_REVIEW_KNOWLEDGE_DIR;
  process.env.ASC_REVIEW_KNOWLEDGE_DIR = dir;
  try {
    await assert.rejects(() => loadRules(), /Duplicate review-knowledge rule id "dup.rule"/);
  } finally {
    if (prev === undefined) delete process.env.ASC_REVIEW_KNOWLEDGE_DIR;
    else process.env.ASC_REVIEW_KNOWLEDGE_DIR = prev;
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadRules throws with a helpful message on a malformed checklist file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "review-knowledge-bad-"));
  const checklistsDir = join(dir, "checklists");
  await mkdir(checklistsDir, { recursive: true });
  await writeFile(join(checklistsDir, "bad.yaml"), "rules:\n  - id: missing-required-fields\n");

  const prev = process.env.ASC_REVIEW_KNOWLEDGE_DIR;
  process.env.ASC_REVIEW_KNOWLEDGE_DIR = dir;
  try {
    await assert.rejects(() => loadRules(), /Failed to parse review-knowledge checklist "bad.yaml"/);
  } finally {
    if (prev === undefined) delete process.env.ASC_REVIEW_KNOWLEDGE_DIR;
    else process.env.ASC_REVIEW_KNOWLEDGE_DIR = prev;
    await rm(dir, { recursive: true, force: true });
  }
});
