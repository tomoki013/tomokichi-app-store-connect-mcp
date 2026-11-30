import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascAppReviewPreflight } from "./service.js";

const contextSchema = z.object({
  hasAccounts: z.boolean().optional().describe("The app has account registration/login"),
  hasUgc: z.boolean().optional().describe("The app hosts user-generated content"),
  usesCamera: z.boolean().optional(),
  usesLocation: z.boolean().optional(),
  usesContacts: z.boolean().optional(),
  usesMicrophone: z.boolean().optional(),
  usesBluetooth: z.boolean().optional(),
  usesAtt: z.boolean().optional().describe("The app uses App Tracking Transparency"),
  hasAdvertising: z.boolean().optional().describe("The app shows third-party ads"),
  regulatedIndustry: z
    .boolean()
    .optional()
    .describe("The app touches a regulated industry or third-party/licensed content"),
});

export function registerAppReviewPreflightTools(server: McpServer): void {
  server.registerTool(
    "asc_app_review_preflight",
    {
      title: "[Write] Run App Review preflight (knowledge base)",
      description:
        "Runs the full App Review preflight: the API-driven Base Checklist (asc_release_preflight, unchanged) " +
        "plus review-knowledge/checklists/*.yaml — new-app-submission checks (seeded from a real Guideline 2.1 " +
        "rejection), and conditional checks for accounts/IAP/subscriptions/UGC/permissions/advertising/regional " +
        "differences, applied only when relevant (auto-detected for new-app-submission/IAP/subscription; pass " +
        "`context` flags for the rest). Each check reports PASS/FAIL/WARN/NEEDS_USER_CONFIRMATION/N-A; " +
        "`readyForSubmission` is true only when there are no FAIL and no NEEDS_USER_CONFIRMATION checks. " +
        "Pass `answers` (ruleId -> answer text) to resolve NEEDS_USER_CONFIRMATION items — once given, an " +
        "answer is persisted locally and won't be asked again on a later call for the same app+version. " +
        "Does not call any App Store Connect write endpoint; the only local write is persisting `answers` to " +
        "disk (~/.config/appstore-connect-mcp/review-answers/).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().default("en-US").describe("Locale to check metadata/screenshots for"),
        context: contextSchema
          .optional()
          .describe("App-feature flags the API can't determine on its own (see tool description)"),
        answers: z
          .record(z.string(), z.string())
          .optional()
          .describe("Answers to NEEDS_USER_CONFIRMATION questions, keyed by check id"),
      },
    },
    async ({ appId, version, locale, context, answers }) => {
      try {
        return toolJson(
          await ascAppReviewPreflight(appId, version, {
            locale,
            ...(context !== undefined && { context }),
            ...(answers !== undefined && { answers }),
          })
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
