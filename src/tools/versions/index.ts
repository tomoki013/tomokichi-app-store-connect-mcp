import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascVersionsList,
  ascVersionGet,
  ascVersionCreate,
  ascVersionUpdate,
  ascVersionSelectBuild,
  ascVersionEnsure,
} from "./service.js";
import type { Platform } from "../../asc/types.js";
import type { ReleaseType } from "./service.js";

const PLATFORMS = ["IOS", "MAC_OS", "TV_OS", "VISION_OS"] as const;
const RELEASE_TYPES = ["MANUAL", "AFTER_APPROVAL", "SCHEDULED"] as const;

const versionCreateFieldsSchema = {
  copyright: z.string().optional(),
  releaseType: z.enum(RELEASE_TYPES).optional(),
  earliestReleaseDate: z
    .string()
    .optional()
    .describe("ISO 8601 date-time, only meaningful with releaseType SCHEDULED"),
};

export function registerVersionTools(server: McpServer): void {
  server.registerTool(
    "asc_versions_list",
    {
      title: "[Read] List App Store versions",
      description:
        "Read-only. Lists all App Store versions for an app (version string, platform, App Store review state, created date, copyright, releaseType, earliestReleaseDate).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ versions: await ascVersionsList(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_version_get",
    {
      title: "[Read] Get an App Store version",
      description: "Read-only. Gets a single App Store version by its version string.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
      },
    },
    async ({ appId, version }) => {
      try {
        return toolJson({ version: await ascVersionGet(appId, version) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_version_create",
    {
      title: "[Write] Create a new App Store version",
      description:
        'Write. Creates a new App Store Version for an app, e.g. "prepare 1.1 for review". Optionally sets copyright, releaseType (MANUAL/AFTER_APPROVAL/SCHEDULED), and earliestReleaseDate. This does not submit anything for review. Supports dryRun to preview without creating.',
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        versionString: z.string().describe('Version number, e.g. "1.1"'),
        platform: z.enum(PLATFORMS).default("IOS").describe("Platform for the new version"),
        ...versionCreateFieldsSchema,
        dryRun: z.boolean().default(false).describe("Preview only, do not create"),
      },
    },
    async ({ appId, versionString, platform, dryRun, ...fields }) => {
      const cleanFields = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      try {
        return toolJson(
          await ascVersionCreate(appId, versionString, platform as Platform, cleanFields, dryRun)
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_version_update",
    {
      title: "[Write] Update an App Store version",
      description:
        "Write. Partially updates an existing App Store version: versionString, copyright, releaseType (MANUAL/AFTER_APPROVAL/SCHEDULED), earliestReleaseDate. Supports dryRun to preview the change as an old → new diff without applying it.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('Current version string identifying the version, e.g. "1.1"'),
        versionString: z.string().optional().describe("New version string"),
        ...versionCreateFieldsSchema,
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, version, dryRun, ...fields }) => {
      const cleanFields = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      if (!dryRun && Object.keys(cleanFields).length === 0) {
        return toolError(new Error("Provide at least one field to update."));
      }
      try {
        return toolJson(await ascVersionUpdate(appId, version, cleanFields, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_version_select_build",
    {
      title: "[Write] Attach a build to an App Store version",
      description:
        "Write. Sets which uploaded build an App Store version will ship. Supports dryRun to preview without applying.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        buildId: z.string().describe("Build id or build/version number to attach"),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, version, buildId, dryRun }) => {
      try {
        return toolJson(await ascVersionSelectBuild(appId, version, buildId, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_version_ensure",
    {
      title: "[Write] Ensure an App Store version exists",
      description:
        "Write. Returns the App Store version if it already exists, or creates it if not — saving the agent from a manual get/exists-check/create/conflict sequence. Returns { version, created }. Supports dryRun.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        versionString: z.string().describe('Version number, e.g. "1.1"'),
        platform: z.enum(PLATFORMS).default("IOS"),
        ...versionCreateFieldsSchema,
        dryRun: z.boolean().default(false).describe("Preview only, do not create"),
      },
    },
    async ({ appId, versionString, platform, dryRun, ...fields }) => {
      const cleanFields = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      try {
        return toolJson(
          await ascVersionEnsure(
            appId,
            versionString,
            platform as Platform,
            cleanFields as { releaseType?: ReleaseType; copyright?: string; earliestReleaseDate?: string },
            dryRun
          )
        );
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
