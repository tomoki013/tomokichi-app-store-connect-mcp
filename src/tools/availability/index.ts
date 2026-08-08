import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascAvailabilityGet, ascAvailabilityUpdate } from "./service.js";

export function registerAvailabilityTools(server: McpServer): void {
  server.registerTool(
    "asc_availability_get",
    {
      title: "[Read] Get App Store availability",
      description:
        "Read-only. Gets which App Store territories an app is currently available in.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson(await ascAvailabilityGet(appId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_availability_update",
    {
      title: "[Write] Update App Store availability",
      description:
        'Write. Replaces the full set of territories an app is available in. Use 3-letter territory codes (e.g. "JPN", "USA", "GBR", "CAN") or the literal "ALL" to expand to every currently active App Store territory (fetched live from Apple). Unknown codes are rejected before any change is made. Supports dryRun to preview enable/disable changes per territory.',
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        territories: z
          .array(z.string())
          .min(1)
          .describe('Territory codes, e.g. ["JPN","USA"], or ["ALL"]'),
        availableInNewTerritories: z
          .boolean()
          .default(false)
          .describe("Whether the app should automatically become available in territories Apple adds later"),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, territories, availableInNewTerritories, dryRun }) => {
      try {
        return toolJson(
          await ascAvailabilityUpdate(appId, territories, availableInNewTerritories, dryRun)
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
