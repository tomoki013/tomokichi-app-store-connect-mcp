import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTools } from "../src/tools/apps/index.js";
import { registerMetadataTools } from "../src/tools/metadata/index.js";
import { registerVersionTools } from "../src/tools/versions/index.js";
import { registerSubmissionTools } from "../src/tools/submissions/index.js";
import { registerReviewTools } from "../src/tools/review/index.js";
import { registerAgeRatingTools } from "../src/tools/ageRating/index.js";
import { registerAvailabilityTools } from "../src/tools/availability/index.js";

interface CapturedTool {
  name: string;
  config: { title?: string; description?: string; inputSchema?: Record<string, z.ZodTypeAny> };
}

function captureTools(register: (server: McpServer) => void): Map<string, CapturedTool> {
  const captured = new Map<string, CapturedTool>();
  const fakeServer = {
    registerTool: (name: string, config: CapturedTool["config"]) => {
      captured.set(name, { name, config });
    },
  };
  register(fakeServer as unknown as McpServer);
  return captured;
}

function schemaFor(tools: Map<string, CapturedTool>, name: string): z.ZodObject<z.ZodRawShape> {
  const tool = tools.get(name);
  assert.ok(tool, `expected tool "${name}" to be registered`);
  assert.ok(tool.config.inputSchema, `expected tool "${name}" to declare an inputSchema`);
  return z.object(tool.config.inputSchema);
}

test("every registered tool has a title and a description", () => {
  const tools = captureTools((s) => {
    registerAppTools(s);
    registerMetadataTools(s);
    registerVersionTools(s);
    registerSubmissionTools(s);
  });
  assert.ok(tools.size > 0);
  for (const { name, config } of tools.values()) {
    assert.ok(config.title && config.title.length > 0, `${name} is missing a title`);
    assert.ok(config.description && config.description.length > 0, `${name} is missing a description`);
  }
});

test("asc_metadata_update requires appId, version, and locale but no metadata field", () => {
  const schema = schemaFor(captureTools(registerMetadataTools), "asc_metadata_update");

  const missingRequired = schema.safeParse({ description: "hello" });
  assert.equal(missingRequired.success, false);

  const validWithNoFields = schema.safeParse({ appId: "io.example.app", version: "1.0", locale: "en-US" });
  assert.equal(validWithNoFields.success, true, "the schema itself allows no fields; the tool handler rejects it at runtime");
});

test("asc_version_create rejects an unknown platform and defaults dryRun to false", () => {
  const schema = schemaFor(captureTools(registerVersionTools), "asc_version_create");

  const badPlatform = schema.safeParse({ appId: "a", versionString: "1.1", platform: "ANDROID" });
  assert.equal(badPlatform.success, false);

  const parsed = schema.parse({ appId: "a", versionString: "1.1" });
  assert.equal(parsed.platform, "IOS");
  assert.equal(parsed.dryRun, false);
});

test("asc_app_get requires appId as a string", () => {
  const schema = schemaFor(captureTools(registerAppTools), "asc_app_get");
  assert.equal(schema.safeParse({}).success, false);
  assert.equal(schema.safeParse({ appId: 123 }).success, false);
  assert.equal(schema.safeParse({ appId: "io.tmkch.colorvia" }).success, true);
});

test("asc_submit_for_review is marked Destructive/Release in its title", () => {
  const tools = captureTools(registerSubmissionTools);
  const tool = tools.get("asc_submit_for_review");
  assert.ok(tool?.config.title?.includes("Destructive"));
});

test("asc_review_update accepts a write-only demoAccountPassword string field", () => {
  const schema = schemaFor(captureTools(registerReviewTools), "asc_review_update");
  const parsed = schema.safeParse({ appId: "a", version: "1.0", demoAccountPassword: "hunter2" });
  assert.equal(parsed.success, true);
  const badType = schema.safeParse({ appId: "a", version: "1.0", demoAccountPassword: 12345 });
  assert.equal(badType.success, false);
});

test("asc_age_rating_update rejects an invalid content-level enum value", () => {
  const schema = schemaFor(captureTools(registerAgeRatingTools), "asc_age_rating_update");
  const bad = schema.safeParse({ appId: "a", violenceRealistic: "SOMETIMES" });
  assert.equal(bad.success, false);
  const good = schema.safeParse({ appId: "a", violenceRealistic: "INFREQUENT" });
  assert.equal(good.success, true);
});

test("asc_age_rating_update accepts sharedLocation and datingAndRelationships as booleans", () => {
  const schema = schemaFor(captureTools(registerAgeRatingTools), "asc_age_rating_update");
  const parsed = schema.parse({ appId: "a", sharedLocation: true, datingAndRelationships: false }) as Record<string, unknown>;
  assert.equal(parsed.sharedLocation, true);
  assert.equal(parsed.datingAndRelationships, false);
  assert.equal(schema.safeParse({ appId: "a", sharedLocation: "NONE" }).success, false);
});

test("asc_age_rating_update accepts every Korea override value in Apple's specification", () => {
  const schema = schemaFor(captureTools(registerAgeRatingTools), "asc_age_rating_update");
  for (const koreaAgeRatingOverride of ["NONE", "ALL", "TWELVE_PLUS", "FIFTEEN_PLUS", "NINETEEN_PLUS"]) {
    assert.equal(schema.safeParse({ appId: "a", koreaAgeRatingOverride }).success, true);
  }
});

test("asc_availability_update requires at least one territory", () => {
  const schema = schemaFor(captureTools(registerAvailabilityTools), "asc_availability_update");
  assert.equal(schema.safeParse({ appId: "a", territories: [] }).success, false);
  assert.equal(schema.safeParse({ appId: "a", territories: ["JPN"] }).success, true);
});
