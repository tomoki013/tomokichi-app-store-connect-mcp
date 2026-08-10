import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascBetaGroupsList,
  ascBetaGroupAddBuild,
  ascBetaBuildLocalizationGet,
  ascBetaBuildLocalizationUpdate,
  ascBetaBuildStatus,
  ascBetaTestersList,
  ascBetaTesterAdd,
  ascBetaTesterRemove,
} from "./service.js";

export function registerTestFlightTools(server: McpServer): void {
  server.registerTool(
    "asc_beta_groups_list",
    {
      title: "[Read] List TestFlight beta groups",
      description:
        "Read-only. Lists TestFlight beta tester groups for an app (e.g. \"Internal Testers\"), including whether each is the internal group and whether public link sharing is enabled.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ betaGroups: await ascBetaGroupsList(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_group_add_build",
    {
      title: "[Write] Add a build to a TestFlight group",
      description:
        "Write. Adds an already-uploaded build to a TestFlight beta group, making it available to that group's testers. The build must already exist in App Store Connect (see asc_builds_list) — this tool does not upload builds. Does NOT apply to the internal testers group: internal groups automatically get every valid build as soon as it finishes processing, so Apple rejects explicit build assignment to them with a 422 — that's expected, not an error to fix.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        group: z.string().describe('Beta group name (e.g. "Internal Testers") or its id'),
        buildId: z.string().describe("Build id or build/version number"),
      },
    },
    async ({ appId, group, buildId }) => {
      try {
        return toolJson(await ascBetaGroupAddBuild(appId, group, buildId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_build_localization_get",
    {
      title: "[Read] Get TestFlight \"What to Test\" notes",
      description:
        "Read-only. Gets the per-locale TestFlight \"What to Test\" notes for a build. Returns all locales unless a specific one is given.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
        locale: z.string().optional().describe('Optional locale to filter to, e.g. "en-US"'),
      },
    },
    async ({ appId, buildId, locale }) => {
      try {
        return toolJson({
          localizations: await ascBetaBuildLocalizationGet(appId, buildId, locale),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_build_localization_update",
    {
      title: '[Write] Update TestFlight "What to Test" notes',
      description:
        'Write. Updates the "What to Test" notes shown to testers for a build/locale. The localization must already exist for that locale (Apple creates these automatically after processing) — use asc_beta_build_localization_get to check first.',
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
        locale: z.string().describe('Locale to update, e.g. "en-US"'),
        whatsNew: z.string().describe("What to Test notes shown to testers"),
      },
    },
    async ({ appId, buildId, locale, whatsNew }) => {
      try {
        return toolJson(await ascBetaBuildLocalizationUpdate(appId, buildId, locale, whatsNew));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_testers_list",
    {
      title: "[Read] List TestFlight beta testers",
      description:
        "Read-only. Lists beta testers for an app, optionally scoped to one beta group and/or filtered by email. Shows each tester's name, email, invite type (EMAIL/PUBLIC_LINK), and state (e.g. INVITED, ACCEPTED).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        group: z
          .string()
          .optional()
          .describe('Optional beta group name (e.g. "Internal Testers") or id to scope the list to'),
        email: z.string().optional().describe("Optional exact email address to filter to"),
      },
    },
    async ({ appId, group, email }) => {
      try {
        return toolJson({ betaTesters: await ascBetaTestersList(appId, group, email) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_tester_add",
    {
      title: "[Write] Invite/add a beta tester to a TestFlight group",
      description:
        "Write. Adds a tester by email to a TestFlight beta group, sending them an invite email if they're new. Works for both internal and external groups (unlike builds, testers ARE explicitly assigned to groups — this is not affected by the internal-group build restriction). If the email already exists as a tester on this account (from another app/group), it's linked to this group rather than re-invited.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        group: z.string().describe('Beta group name (e.g. "Internal Testers") or its id'),
        email: z.string().describe("Tester's email address"),
        firstName: z.string().optional().describe("Tester's first name (only used when creating a new tester)"),
        lastName: z.string().optional().describe("Tester's last name (only used when creating a new tester)"),
      },
    },
    async ({ appId, group, email, firstName, lastName }) => {
      try {
        return toolJson(await ascBetaTesterAdd(appId, group, email, firstName, lastName));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_tester_remove",
    {
      title: "[Write] Remove a beta tester from a TestFlight group",
      description:
        "Write. Removes a tester (by email) from one beta group, revoking their access to that group's builds. Does not delete the tester account-wide — if they're in other groups/apps, those are unaffected.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        group: z.string().describe('Beta group name (e.g. "Internal Testers") or its id'),
        email: z.string().describe("Tester's email address"),
      },
    },
    async ({ appId, group, email }) => {
      try {
        return toolJson(await ascBetaTesterRemove(appId, group, email));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_beta_build_status",
    {
      title: "[Read] Get TestFlight build status",
      description:
        "Read-only. Gets a build's processing state plus its internal/external TestFlight beta review state, for checking whether a build is ready to distribute to testers.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        buildId: z.string().describe("Build id or build/version number"),
      },
    },
    async ({ appId, buildId }) => {
      try {
        return toolJson(await ascBetaBuildStatus(appId, buildId));
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
