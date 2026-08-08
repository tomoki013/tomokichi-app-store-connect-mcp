import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascContentRightsGet, ascContentRightsUpdate } from "./service.js";

const VALUES = ["DOES_NOT_USE_THIRD_PARTY_CONTENT", "USES_THIRD_PARTY_CONTENT"] as const;

export function registerContentRightsTools(server: McpServer): void {
  server.registerTool(
    "asc_content_rights_get",
    {
      title: "[Read] Get content rights declaration",
      description:
        "Read-only. Gets whether the app declares it uses third-party content requiring rights (contentRightsDeclaration).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson(await ascContentRightsGet(appId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_content_rights_update",
    {
      title: "[Write] Update content rights declaration",
      description:
        "Write. Sets whether the app uses third-party content requiring rights. Supports dryRun to preview the change.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        contentRightsDeclaration: z.enum(VALUES),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, contentRightsDeclaration, dryRun }) => {
      try {
        return toolJson(await ascContentRightsUpdate(appId, contentRightsDeclaration, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
