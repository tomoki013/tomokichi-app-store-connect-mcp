import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascBuildWait } from "./service.js";

export function registerBuildWaitTools(server: McpServer): void {
  server.registerTool(
    "asc_build_wait",
    {
      title: "[Read] Wait for a build or build upload to finish processing",
      description:
        "Read-only (polls, doesn't change anything). Waits for a build (processingState) or a build upload (BuildUpload state) to reach a terminal state — VALID/COMPLETE (success) or FAILED/INVALID (failure) — polling on an interval up to a timeout. Give exactly one of buildId or buildUploadId. Returns SUCCESS, FAILED, TIMEOUT, or CANCELLED, plus Apple's last-seen state, any errors, and when it was last checked.",
      inputSchema: {
        buildId: z.string().optional().describe("Build id to wait on (mutually exclusive with buildUploadId)"),
        buildUploadId: z
          .string()
          .optional()
          .describe("Build upload id to wait on (mutually exclusive with buildId)"),
        timeoutSeconds: z.number().int().positive().default(1200).describe("Give up after this many seconds"),
        pollIntervalSeconds: z
          .number()
          .int()
          .min(5)
          .default(15)
          .describe("Seconds between checks (minimum 5, to avoid hammering the API)"),
      },
    },
    async ({ buildId, buildUploadId, timeoutSeconds, pollIntervalSeconds }, extra) => {
      try {
        return toolJson(
          await ascBuildWait({
            ...(buildId !== undefined && { buildId }),
            ...(buildUploadId !== undefined && { buildUploadId }),
            timeoutSeconds,
            pollIntervalSeconds,
            ...(extra?.signal !== undefined && { signal: extra.signal }),
          })
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
