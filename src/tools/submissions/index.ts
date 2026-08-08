import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascSubmissionStatus, ascSubmitForReview } from "./service.js";

export function registerSubmissionTools(server: McpServer): void {
  server.registerTool(
    "asc_submission_status",
    {
      title: "[Read] Get App Review submission status",
      description:
        "Read-only. Gets the App Store review state for a version (e.g. PREPARE_FOR_SUBMISSION, WAITING_FOR_REVIEW, IN_REVIEW, REJECTED, READY_FOR_SALE) and whether it has been submitted.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
      },
    },
    async ({ appId, version }) => {
      try {
        return toolJson(await ascSubmissionStatus(appId, version));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_submit_for_review",
    {
      title: "[Destructive/Release] Submit an App Store version for review",
      description:
        "DESTRUCTIVE / RELEASE-CLASS. Submits a version for App Review via the current ReviewSubmission API — this changes real, public-facing App Store state and cannot be trivially undone. Always runs asc_release_preflight first and refuses to proceed if any check fails. Always shows a native macOS confirmation dialog (with the preflight summary) to the human user and never submits silently just because it was called; it only proceeds if the human explicitly clicks Submit.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
      },
    },
    async ({ appId, version }) => {
      try {
        return toolJson(await ascSubmitForReview(appId, version));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
