import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascPricingGet, ascPricingSetFree } from "./service.js";

export function registerPricingTools(server: McpServer): void {
  server.registerTool(
    "asc_pricing_get",
    {
      title: "[Read] Get app pricing",
      description:
        "Read-only. Gets whether an app's price schedule is configured, its base territory, and whether it's currently free (isFree is null if no schedule is configured yet).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson(await ascPricingGet(appId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_pricing_set_free",
    {
      title: "[Write] Set the app to free",
      description:
        "Write. Sets the app's price to free by scheduling the $0 price point in the base territory (Apple equalizes $0 across all other territories/currencies automatically). Paid price points are not supported by this tool. Supports dryRun.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        baseTerritory: z.string().default("USA").describe("3-letter base territory code"),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, baseTerritory, dryRun }) => {
      try {
        return toolJson(await ascPricingSetFree(appId, baseTerritory, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
