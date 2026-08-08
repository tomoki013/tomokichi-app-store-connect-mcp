import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascBuildUpload, ascBuildUploadStatus } from "./service.js";
import type { Platform } from "../../asc/types.js";

const PLATFORMS = ["IOS", "MAC_OS", "TV_OS", "VISION_OS"] as const;

/**
 * Implemented against Apple's published BuildUpload / BuildUploadFile schema
 * (see service.ts header comment for the exact API reference pages used).
 * Screenshot upload is a separate TODO (../screenshots) since it needs its
 * own equivalent verification pass against Apple's app-screenshot schema.
 */
export function registerUploadTools(server: McpServer): void {
  server.registerTool(
    "asc_build_upload",
    {
      title: "[Write] Upload a build to App Store Connect",
      description:
        "Write. Uploads a build binary (.ipa for iOS/tvOS/visionOS, .pkg for macOS) to App Store Connect: creates the upload, sends the file in Apple's required chunks, and commits it with an MD5 checksum. Processing then continues on Apple's servers — poll asc_build_upload_status, then asc_builds_list, to see it finish and become a usable build.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        filePath: z.string().describe("Absolute local path to the .ipa or .pkg file"),
        cfBundleShortVersionString: z.string().describe('Marketing version, e.g. "1.1"'),
        cfBundleVersion: z.string().describe('Build number, e.g. "12"'),
        platform: z.enum(PLATFORMS).default("IOS"),
      },
    },
    async ({ appId, filePath, cfBundleShortVersionString, cfBundleVersion, platform }) => {
      try {
        return toolJson(
          await ascBuildUpload(
            appId,
            filePath,
            cfBundleShortVersionString,
            cfBundleVersion,
            platform as Platform
          )
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_build_upload_status",
    {
      title: "[Read] Get build upload status",
      description:
        "Read-only. Gets the state (AWAITING_UPLOAD, PROCESSING, FAILED, COMPLETE) of a build upload started with asc_build_upload, plus any validation errors/warnings Apple reported.",
      inputSchema: {
        buildUploadId: z.string().describe("The buildUploadId returned by asc_build_upload"),
      },
    },
    async ({ buildUploadId }) => {
      try {
        return toolJson(await ascBuildUploadStatus(buildUploadId));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
