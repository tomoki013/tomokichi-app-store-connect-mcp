import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascScreenshotSetsList,
  ascScreenshotUpload,
  ascScreenshotDelete,
  ascScreenshotSetReplace,
  type ScreenshotDisplayType,
} from "./service.js";

const SCREENSHOT_DISPLAY_TYPES = [
  "APP_IPHONE_67",
  "APP_IPHONE_65",
  "APP_IPHONE_61",
  "APP_IPHONE_58",
  "APP_IPHONE_55",
  "APP_IPHONE_47",
  "APP_IPHONE_40",
  "APP_IPHONE_35",
  "APP_IPAD_PRO_3GEN_129",
  "APP_IPAD_PRO_3GEN_11",
  "APP_IPAD_PRO_129",
  "APP_IPAD_105",
  "APP_IPAD_97",
  "APP_WATCH_ULTRA",
  "APP_WATCH_SERIES_10",
  "APP_WATCH_SERIES_7",
  "APP_WATCH_SERIES_4",
  "APP_WATCH_SERIES_3",
  "APP_DESKTOP",
  "APP_APPLE_TV",
  "APP_APPLE_VISION_PRO",
  "IMESSAGE_APP_IPHONE_67",
  "IMESSAGE_APP_IPHONE_65",
  "IMESSAGE_APP_IPHONE_61",
  "IMESSAGE_APP_IPHONE_58",
  "IMESSAGE_APP_IPHONE_55",
  "IMESSAGE_APP_IPHONE_47",
  "IMESSAGE_APP_IPHONE_40",
  "IMESSAGE_APP_IPAD_PRO_3GEN_129",
  "IMESSAGE_APP_IPAD_PRO_3GEN_11",
  "IMESSAGE_APP_IPAD_PRO_129",
  "IMESSAGE_APP_IPAD_105",
  "IMESSAGE_APP_IPAD_97",
] as const;

/**
 * Implemented against Apple's published App Screenshots schema (see
 * service.ts header comment for the exact API reference pages verified).
 */
export function registerScreenshotTools(server: McpServer): void {
  server.registerTool(
    "asc_screenshot_sets_list",
    {
      title: "[Read] List screenshot sets",
      description:
        "Read-only. Lists the App Store screenshot sets (one per device display type, e.g. APP_IPHONE_67) for a version/locale.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().describe('Locale, e.g. "en-US"'),
      },
    },
    async ({ appId, version, locale }) => {
      try {
        return toolJson({ screenshotSets: await ascScreenshotSetsList(appId, version, locale) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_screenshot_upload",
    {
      title: "[Write] Upload a screenshot",
      description:
        "Write. Uploads a local screenshot image file to App Store Connect for a version/locale/display type, creating the screenshot set first if one doesn't already exist for that display type.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().describe('Locale, e.g. "en-US"'),
        screenshotDisplayType: z.enum(SCREENSHOT_DISPLAY_TYPES),
        filePath: z.string().describe("Absolute local path to the screenshot image file"),
      },
    },
    async ({ appId, version, locale, screenshotDisplayType, filePath }) => {
      try {
        return toolJson(
          await ascScreenshotUpload(
            appId,
            version,
            locale,
            screenshotDisplayType as ScreenshotDisplayType,
            filePath
          )
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_screenshot_delete",
    {
      title: "[Destructive/Release] Delete a screenshot",
      description:
        "DESTRUCTIVE. Permanently removes a single screenshot from App Store Connect. Get the screenshot id from asc_screenshot_sets_list results (each set's screenshots) before calling this.",
      inputSchema: {
        screenshotId: z.string().describe("App Store Connect appScreenshot id to delete"),
      },
    },
    async ({ screenshotId }) => {
      try {
        await ascScreenshotDelete(screenshotId);
        return toolJson({ deleted: true, screenshotId });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_screenshot_set_replace",
    {
      title: "[Destructive/Release] Replace all screenshots in a set",
      description:
        "DESTRUCTIVE. Deletes every existing screenshot in a locale/display-type set, then uploads the given files in order (App Store Connect displays them in upload order, so the array order is the display order). Use this instead of manually deleting and re-uploading one at a time. Continues past a single failed file rather than aborting the whole batch — check each entry's `ok` field in the result.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().describe('Locale, e.g. "en-US"'),
        screenshotDisplayType: z.enum(SCREENSHOT_DISPLAY_TYPES),
        filePaths: z
          .array(z.string())
          .min(1)
          .describe("Absolute local paths to the screenshot image files, in the desired display order"),
      },
    },
    async ({ appId, version, locale, screenshotDisplayType, filePaths }) => {
      try {
        return toolJson(
          await ascScreenshotSetReplace(appId, version, locale, screenshotDisplayType as ScreenshotDisplayType, filePaths)
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
