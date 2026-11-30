import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { ascReviewIncidentRecord } from "../src/tools/reviewIncidents/service.js";

async function withTempKnowledgeDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "review-knowledge-incidents-"));
  const prev = process.env.ASC_REVIEW_KNOWLEDGE_DIR;
  process.env.ASC_REVIEW_KNOWLEDGE_DIR = dir;
  try {
    await fn(dir);
  } finally {
    if (prev === undefined) delete process.env.ASC_REVIEW_KNOWLEDGE_DIR;
    else process.env.ASC_REVIEW_KNOWLEDGE_DIR = prev;
    await rm(dir, { recursive: true, force: true });
  }
}

test("asc_review_incident_record writes an incident file and links it from the guideline file", async () => {
  await withTempKnowledgeDir(async (dir) => {
    const result = await ascReviewIncidentRecord({
      app: "TestApp",
      date: "2026-08-14",
      guideline: "2.1",
      type: "Information Needed",
      summary: "Needed more detail on core flow.",
      appleRequested: ["physical_device_screen_recording"],
      derivedRuleIds: ["review.new-app.physical-device-recording"],
    });

    assert.equal(result.created, true);
    assert.equal(result.id, "2026-08-14-testapp-guideline-2.1");

    const incidentRaw = await readFile(join(dir, "incidents", `${result.id}.yaml`), "utf8");
    const incident = parseYaml(incidentRaw) as Record<string, unknown>;
    assert.equal(incident["app"], "TestApp");
    assert.equal(incident["guideline"], "2.1");
    assert.deepEqual(incident["apple_requested"], ["physical_device_screen_recording"]);

    const guidelineRaw = await readFile(join(dir, "guidelines", "2.1.yaml"), "utf8");
    const guideline = parseYaml(guidelineRaw) as { incidents: string[] };
    assert.ok(guideline.incidents.includes(result.id));
  });
});

test("asc_review_incident_record refuses to duplicate an existing incident id", async () => {
  await withTempKnowledgeDir(async () => {
    const input = {
      app: "TestApp",
      date: "2026-08-14",
      guideline: "2.1",
      type: "Information Needed",
      summary: "first",
    };
    const first = await ascReviewIncidentRecord(input);
    assert.equal(first.created, true);

    const second = await ascReviewIncidentRecord({ ...input, summary: "second (should not overwrite)" });
    assert.equal(second.created, false);
    assert.equal(second.id, first.id);
  });
});

test("asc_review_incident_record defaults date to today when omitted", async () => {
  await withTempKnowledgeDir(async () => {
    const result = await ascReviewIncidentRecord({
      app: "TestApp",
      guideline: "2.3.3",
      type: "Rejected",
      summary: "some rejection",
    });
    const today = new Date().toISOString().slice(0, 10);
    assert.ok(result.id.startsWith(today));
  });
});
