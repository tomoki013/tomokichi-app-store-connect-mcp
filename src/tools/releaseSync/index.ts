import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascReleaseSync } from "./service.js";

export function registerReleaseSyncTools(server: McpServer): void {
  server.registerTool(
    "asc_release_sync",
    {
      title: "[Write] Sync .appstore/ SSOT config to App Store Connect",
      description:
        "Write. Reads <projectRoot>/.appstore/appstore.yml + locale files, layers in the user-level global defaults (~/.config/appstore-connect-mcp/defaults.yml — copyright, support/privacy/marketing URL, review contact, release type; an app-specific value always wins), and syncs the App Store version's own attributes (copyright/releaseType/earliestReleaseDate), App Info, version metadata, availability, age rating, review info, pricing, and content rights to App Store Connect — diffing local vs remote first, so unchanged fields are never re-written. Also reports version.format: failed (without blocking other categories) if the version string isn't strict Major.Minor.Patch. One category failing doesn't stop the others. Screenshots and App Privacy are always reported separately (skipped / manual_required) since they aren't covered by this sync. Supports dryRun to preview every change without applying anything.",
      inputSchema: {
        projectRoot: z.string().describe("Absolute path to the app repo containing .appstore/"),
        version: z.string().describe('App Store version string to sync metadata/review into, e.g. "1.1"'),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply any changes"),
      },
    },
    async ({ projectRoot, version, dryRun }) => {
      try {
        return toolJson(await ascReleaseSync(projectRoot, version, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
