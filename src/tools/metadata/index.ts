import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import { ascMetadataGet, ascMetadataUpdate, ascMetadataCreateLocale } from "./service.js";

export function registerMetadataTools(server: McpServer): void {
  server.registerTool(
    "asc_metadata_get",
    {
      title: "[Read] Get App Store version metadata",
      description:
        "Read-only. Gets localized App Store metadata (description, keywords, promotional text, what's new, support URL, marketing URL) for a version. Locale must be explicit — returns all locales unless one is given.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().optional().describe('Optional locale to filter to, e.g. "en-US"'),
      },
    },
    async ({ appId, version, locale }) => {
      try {
        return toolJson({ localizations: await ascMetadataGet(appId, version, locale) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_metadata_update",
    {
      title: "[Write] Update App Store version metadata",
      description:
        "Write. Partially updates localized App Store metadata for a version/locale (description, keywords, promotionalText, whatsNew, supportUrl, marketingUrl). Locale is required and must be explicit (e.g. en-US, ja). Supports dryRun to preview the change as an old → new diff without applying it.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().describe('Locale to update, e.g. "en-US"'),
        description: z.string().optional(),
        keywords: z.string().optional(),
        promotionalText: z.string().optional(),
        whatsNew: z.string().optional(),
        supportUrl: z.string().optional(),
        marketingUrl: z.string().optional(),
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, version, locale, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      if (Object.keys(updates).length === 0) {
        return toolError(new Error("Provide at least one metadata field to update."));
      }
      try {
        return toolJson(await ascMetadataUpdate(appId, version, locale, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_metadata_create_locale",
    {
      title: "[Write] Add a new App Store metadata locale",
      description:
        'Write. Creates a new localization for a version, e.g. adding Japanese ("ja") to a version that only has en-US. Fails if the locale already exists — use asc_metadata_update for existing locales. Fields are optional and can be filled in now or later with asc_metadata_update. Supports dryRun.',
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        version: z.string().describe('App Store version string, e.g. "1.1"'),
        locale: z.string().describe('New locale to add, e.g. "ja"'),
        description: z.string().optional(),
        keywords: z.string().optional(),
        promotionalText: z.string().optional(),
        whatsNew: z.string().optional(),
        supportUrl: z.string().optional(),
        marketingUrl: z.string().optional(),
        dryRun: z.boolean().default(false).describe("Preview only, do not create"),
      },
    },
    async ({ appId, version, locale, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      try {
        return toolJson(await ascMetadataCreateLocale(appId, version, locale, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
