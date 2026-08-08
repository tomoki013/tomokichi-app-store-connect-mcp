import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascAppsList, ascAppGet } from "./service.js";

export function registerAppTools(server: McpServer): void {
  server.registerTool(
    "asc_apps_list",
    {
      title: "[Read] List App Store Connect apps",
      description:
        "Read-only. Lists all apps visible to this App Store Connect account: name, bundle id, SKU, primary locale, and App Store Connect app id. Use this to discover which apps exist before calling other tools.",
      inputSchema: {},
    },
    async () => {
      try {
        return toolJson({ apps: await ascAppsList() });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_app_get",
    {
      title: "[Read] Get an App Store Connect app",
      description:
        "Read-only. Gets details for a single app. Identify it by bundle id (e.g. io.tmkch.colorvia), app name (e.g. Colorvia), or numeric App Store Connect app id — you never need to know the numeric id yourself.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ app: await ascAppGet(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
