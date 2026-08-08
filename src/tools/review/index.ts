import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascReviewGet, ascReviewUpdate } from "./service.js";

export function registerReviewTools(server: McpServer): void {
  server.registerTool(
    "asc_review_get",
    {
      title: "[Read] Get App Review information",
      description:
        "Read-only. Gets the reviewer-only info for a version: contact name/phone/email, demo account requirement/name, and review notes. Never returns the demo account password — only whether one is configured (demoAccountConfigured).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
      },
    },
    async ({ appId, version }) => {
      try {
        return toolJson(await ascReviewGet(appId, version));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_review_update",
    {
      title: "[Write] Update App Review information",
      description:
        "Write. Partially updates reviewer-only info: contact name/phone/email, demoAccountRequired, demoAccountName, demoAccountPassword, notes. Password is accepted as write-only input — it is never echoed back in this tool's result, in dryRun output, or in logs. Supports dryRun.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        contactFirstName: z.string().optional(),
        contactLastName: z.string().optional(),
        contactPhone: z.string().optional(),
        contactEmail: z.string().optional(),
        demoAccountRequired: z.boolean().optional(),
        demoAccountName: z.string().optional(),
        demoAccountPassword: z.string().optional().describe("Write-only; never returned by any tool"),
        notes: z.string().optional(),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, version, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      if (!dryRun && Object.keys(updates).length === 0) {
        return toolError(new Error("Provide at least one field to update."));
      }
      try {
        return toolJson(await ascReviewUpdate(appId, version, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
