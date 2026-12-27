import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascSubmissionStatus, ascSubmitForReview, ascReviewSubmissionCancel } from "./service.js";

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
        "DESTRUCTIVE / RELEASE-CLASS. Submits a version for App Review via the current ReviewSubmission API — this changes real, public-facing App Store state and cannot be trivially undone. Always runs asc_release_preflight first and refuses to proceed only if a check is status 'fail' (a 'warning' or 'manual_required' check, e.g. the App Privacy questionnaire, does not block submission — Apple's own submission validation is the backstop for those). Always shows a native macOS confirmation dialog (with the preflight summary) to the human user and never submits silently just because it was called; it only proceeds if the human explicitly clicks Submit. Note: Apple can still reject the submission itself (e.g. HTTP 409 'cannot be reviewed') for reasons this preflight cannot detect via public API — such as a newly-created subscription/IAP not yet attached for review, which currently has no API and must be done in the App Store Connect web UI.",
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

  server.registerTool(
    "asc_review_submission_cancel",
    {
      title: "[Write] Withdraw an App Review submission",
      description:
        "Write. Cancels the app's currently open review submission (state READY_FOR_REVIEW, WAITING_FOR_REVIEW, IN_REVIEW, or UNRESOLVED_ISSUES) via the ReviewSubmission API's `canceled` transition — the inverse of asc_submit_for_review. Asks for confirmation in a macOS dialog. The app can be re-submitted afterward with asc_submit_for_review, but joins Apple's queue again. Returns canceled:false with a reason if there's no open submission to cancel.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson(await ascReviewSubmissionCancel(appId));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
