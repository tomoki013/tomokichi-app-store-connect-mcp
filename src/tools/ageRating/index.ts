import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascAgeRatingGet,
  ascAgeRatingUpdate,
  AGE_RATING_CONTENT_FIELDS,
  AGE_RATING_BOOLEAN_FIELDS,
  KIDS_AGE_BAND_VALUES,
  AGE_RATING_OVERRIDE_V2_VALUES,
  KOREA_AGE_RATING_OVERRIDE_VALUES,
} from "./service.js";

const contentLevel = z
  .enum(["NONE", "INFREQUENT", "FREQUENT"])
  .describe("NONE, INFREQUENT, or FREQUENT (the older *_OR_MILD/*_OR_INTENSE values are deprecated)");

const contentFieldsSchema = Object.fromEntries(
  AGE_RATING_CONTENT_FIELDS.map((name) => [name, contentLevel.optional()])
);
const booleanFieldsSchema = Object.fromEntries(
  AGE_RATING_BOOLEAN_FIELDS.map((name) => [name, z.boolean().optional()])
);

const updateInputSchema = {
  appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
  ...contentFieldsSchema,
  ...booleanFieldsSchema,
  kidsAgeBand: z.enum(KIDS_AGE_BAND_VALUES).nullable().optional(),
  ageRatingOverrideV2: z.enum(AGE_RATING_OVERRIDE_V2_VALUES).optional(),
  koreaAgeRatingOverride: z.enum(KOREA_AGE_RATING_OVERRIDE_VALUES).optional(),
  developerAgeRatingInfoUrl: z.string().optional(),
  dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
};

export function registerAgeRatingTools(server: McpServer): void {
  server.registerTool(
    "asc_age_rating_get",
    {
      title: "[Read] Get age rating declaration",
      description:
        "Read-only. Gets the current App Store age rating questionnaire answers for an app (content descriptors, Kids Age Band, age rating overrides).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson(await ascAgeRatingGet(appId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_age_rating_update",
    {
      title: "[Write] Update age rating declaration",
      description:
        "Write. Partially updates the age rating questionnaire for an app using Apple's current field set and enum values (content descriptors are NONE/INFREQUENT/FREQUENT). Supports dryRun to preview the change as an old → new diff without applying it.",
      inputSchema: updateInputSchema,
    },
    async ({ appId, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      if (!dryRun && Object.keys(updates).length === 0) {
        return toolError(new Error("Provide at least one field to update."));
      }
      try {
        return toolJson(await ascAgeRatingUpdate(appId, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
