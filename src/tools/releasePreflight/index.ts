import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascReleasePreflight } from "./service.js";

export function registerReleasePreflightTools(server: McpServer): void {
  server.registerTool(
    "asc_release_preflight",
    {
      title: "[Read] Check App Review readiness",
      description:
        "Read-only. Runs a comprehensive readiness check before submitting a version for App Review: app/version/build existence, build processing/selection, version format (strict Major.Minor.Patch) and version consistency (the selected build's marketing version must match the App Store Connect version — fails with a VERSION_MISMATCH message otherwise), app name/subtitle/description/keywords/support URL/privacy policy URL, screenshots, review contact/demo account, age rating (fails and names every required question still unanswered), pricing, availability, content rights, export compliance (if detectable), the App Privacy questionnaire (always manual_required — no public API), the App Compliance page (always manual_required — regulated medical device, China mainland, Vietnam, Korea and EU DSA declarations), and current submission state. Each check reports pass/fail/warning/manual_required; `ready` is true only if every check passes.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().default("en-US").describe("Locale to check metadata/screenshots for"),
      },
    },
    async ({ appId, version, locale }) => {
      try {
        return toolJson(await ascReleasePreflight(appId, version, locale));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
