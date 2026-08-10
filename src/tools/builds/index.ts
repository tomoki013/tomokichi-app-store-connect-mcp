import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascBuildsList, ascBuildGet, ascBuildStatus, ascBuildExportComplianceUpdate } from "./service.js";
import { ascBuildLatest } from "./latest.js";

export function registerBuildTools(server: McpServer): void {
  server.registerTool(
    "asc_builds_list",
    {
      title: "[Read] List builds",
      description:
        "Read-only. Lists uploaded builds for an app (build id, version/build number, upload date, processing state, whether it has expired), most recent first.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        limit: z.number().int().min(1).max(200).default(10).describe("Max builds to return"),
      },
    },
    async ({ appId, limit }) => {
      try {
        return toolJson({ builds: await ascBuildsList(appId, limit) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_build_get",
    {
      title: "[Read] Get a build",
      description: "Read-only. Gets a single build by its App Store Connect build id or version/build number.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
      },
    },
    async ({ appId, buildId }) => {
      try {
        return toolJson({ build: await ascBuildGet(appId, buildId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_build_status",
    {
      title: "[Read] Get build processing status",
      description:
        "Read-only. Gets just the processing state (e.g. PROCESSING, VALID, INVALID, FAILED) and expiration flag for a build — use this to poll after an upload.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
      },
    },
    async ({ appId, buildId }) => {
      try {
        return toolJson(await ascBuildStatus(appId, buildId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_build_latest",
    {
      title: "[Read] Get the latest build number",
      description:
        "Read-only. Finds the highest build number (CFBundleVersion) already uploaded for an app — optionally scoped to a marketing version and/or platform — and suggests the next one. Use this before an Xcode MCP build/archive step to decide what build number to set, since this server never writes to the Xcode project itself.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().optional().describe('Marketing version to scope to, e.g. "1.1"'),
        platform: z.string().optional().describe('Platform to scope to, e.g. "IOS"'),
      },
    },
    async ({ appId, version, platform }) => {
      try {
        return toolJson(await ascBuildLatest(appId, version, platform));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_build_export_compliance_update",
    {
      title: "[Write] Set a build's export compliance (encryption) declaration",
      description:
        "Write. Declares whether an already-uploaded build uses non-exempt encryption, directly via the App Store Connect API — resolves the MISSING_EXPORT_COMPLIANCE state reported by asc_beta_build_status / asc_release_preflight without rebuilding and re-uploading. Pass usesNonExemptEncryption:false for apps that don't use encryption beyond what Apple exempts (equivalent to Info.plist's ITSAppUsesNonExemptEncryption=false); pass true if the app does use non-exempt encryption (you are then responsible for any required export documentation).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
        usesNonExemptEncryption: z
          .boolean()
          .describe("Whether the build uses non-exempt encryption"),
      },
    },
    async ({ appId, buildId, usesNonExemptEncryption }) => {
      try {
        return toolJson({ build: await ascBuildExportComplianceUpdate(appId, buildId, usesNonExemptEncryption) });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
