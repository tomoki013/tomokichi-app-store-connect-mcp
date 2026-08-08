import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascAppInfoLocalizationsList,
  ascAppInfoLocalizationGet,
  ascAppInfoLocalizationCreate,
  ascAppInfoLocalizationUpdate,
} from "./service.js";

const fieldsSchema = {
  name: z.string().optional().describe("App name shown on the App Store"),
  subtitle: z.string().optional(),
  privacyPolicyUrl: z.string().optional(),
  privacyPolicyText: z.string().optional(),
  privacyChoicesUrl: z.string().optional(),
};

export function registerAppInfoTools(server: McpServer): void {
  server.registerTool(
    "asc_app_info_localizations_list",
    {
      title: "[Read] List App Info localizations",
      description:
        "Read-only. Lists app-level localized fields (name, subtitle, privacy policy URL/text, privacy choices URL) for every locale. Distinct from asc_metadata_get, which covers per-version fields like description/keywords.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ localizations: await ascAppInfoLocalizationsList(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_app_info_localization_get",
    {
      title: "[Read] Get one App Info localization",
      description: "Read-only. Gets app-level localized fields for a single locale.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        locale: z.string().describe('Locale, e.g. "en-US"'),
      },
    },
    async ({ appId, locale }) => {
      try {
        return toolJson(await ascAppInfoLocalizationGet(appId, locale));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_app_info_localization_create",
    {
      title: "[Write] Add a new App Info locale",
      description:
        'Write. Creates app-level localized fields (name, subtitle, privacy policy) for a new locale, e.g. adding "ja". Fails if the locale already exists — use asc_app_info_localization_update for existing locales. Supports dryRun.',
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        locale: z.string().describe('New locale to add, e.g. "ja"'),
        ...fieldsSchema,
        dryRun: z.boolean().default(false).describe("Preview only, do not create"),
      },
    },
    async ({ appId, locale, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      try {
        return toolJson(await ascAppInfoLocalizationCreate(appId, locale, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_app_info_localization_update",
    {
      title: "[Write] Update an App Info localization",
      description:
        "Write. Partially updates app-level localized fields (name, subtitle, privacy policy URL/text, privacy choices URL) for an existing locale. Supports dryRun to preview the change as an old → new diff without applying it.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        locale: z.string().describe('Locale to update, e.g. "en-US"'),
        ...fieldsSchema,
        dryRun: z.boolean().default(false).describe("Preview only, do not apply"),
      },
    },
    async ({ appId, locale, dryRun, ...fields }) => {
      const updates = Object.fromEntries(
        Object.entries(fields).filter(([, v]) => v !== undefined)
      );
      if (!dryRun && Object.keys(updates).length === 0) {
        return toolError(new Error("Provide at least one field to update."));
      }
      try {
        return toolJson(await ascAppInfoLocalizationUpdate(appId, locale, updates, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
