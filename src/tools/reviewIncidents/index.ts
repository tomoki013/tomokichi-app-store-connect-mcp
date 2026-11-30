import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascReviewIncidentRecord } from "./service.js";

export function registerReviewIncidentTools(server: McpServer): void {
  server.registerTool(
    "asc_review_incident_record",
    {
      title: "[Write] Record an App Review incident",
      description:
        "Write (local only — never touches App Store Connect). Records a real App Review rejection/" +
        "'Information Needed' response as a new file under review-knowledge/incidents/, and links it from " +
        "review-knowledge/guidelines/<guideline>.yaml (creating a skeleton guideline file if new). Idempotent: " +
        "if an incident with the same app+date+guideline already exists, returns created:false instead of " +
        "duplicating it — edit the existing file by hand instead. Does NOT auto-generate new " +
        "review-knowledge/checklists/*.yaml rule files; `derivedRuleIds` should reference rules that already " +
        "exist (add new ones as a manual follow-up once a pattern is confirmed, per the Rule dedup design — " +
        "don't add a new rule for every single incident on the same guideline).",
      inputSchema: {
        app: z.string().describe("App name, as it appears in App Store Connect"),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("YYYY-MM-DD, defaults to today"),
        guideline: z.string().describe('Apple App Review Guideline id, e.g. "2.1"'),
        type: z
          .enum(["Information Needed", "Rejected", "Metadata Rejected", "Other"])
          .describe("The kind of response Apple gave"),
        summary: z.string().describe("Short summary of what Apple asked for or rejected"),
        appleRequested: z
          .array(z.string())
          .optional()
          .describe('Tags for what Apple asked for, e.g. "physical_device_screen_recording"'),
        resolutionStatus: z.enum(["pending", "resolved"]).default("pending"),
        derivedRuleIds: z
          .array(z.string())
          .optional()
          .describe("Existing review-knowledge rule ids this incident maps to"),
      },
    },
    async ({ app, date, guideline, type, summary, appleRequested, resolutionStatus, derivedRuleIds }) => {
      try {
        return toolJson(
          await ascReviewIncidentRecord({
            app,
            guideline,
            type,
            summary,
            resolutionStatus,
            ...(date !== undefined && { date }),
            ...(appleRequested !== undefined && { appleRequested }),
            ...(derivedRuleIds !== undefined && { derivedRuleIds }),
          })
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
