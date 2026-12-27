import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascSubscriptionGroupsList,
  ascSubscriptionGroupGet,
  ascSubscriptionGroupCreate,
  ascSubscriptionsList,
  ascSubscriptionGet,
  ascSubscriptionCreate,
  ascSubscriptionGroupLocalizationsList,
  ascSubscriptionGroupLocalizationCreate,
  ascSubscriptionLocalizationsList,
  ascSubscriptionLocalizationCreate,
  ascSubscriptionLocalizationUpdate,
  ascSubscriptionPricePointsList,
  ascSubscriptionPriceUpdate,
  ascSubscriptionReviewScreenshotGet,
  ascSubscriptionReviewScreenshotUpload,
  SUBSCRIPTION_PERIODS,
} from "./service.js";
import { IAP_REVIEW_SUBMISSION_ATTACHMENT } from "../../asc/unsupportedByPublicApi.js";

const ATTACHMENT_NOTE = `Note: ${IAP_REVIEW_SUBMISSION_ATTACHMENT.reason}`;

export function registerSubscriptionTools(server: McpServer): void {
  server.registerTool(
    "asc_subscription_groups_list",
    {
      title: "[Read] List subscription groups",
      description: "Read-only. Lists an app's auto-renewable subscription groups (id, reference name).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ subscriptionGroups: await ascSubscriptionGroupsList(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_group_get",
    {
      title: "[Read] Get a subscription group",
      description: "Read-only. Gets a single subscription group by its App Store Connect id or reference name.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe('Subscription group id or reference name (e.g. "Premium Access")'),
      },
    },
    async ({ appId, groupId }) => {
      try {
        return toolJson({ subscriptionGroup: await ascSubscriptionGroupGet(appId, groupId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_group_create",
    {
      title: "[Write] Create a subscription group",
      description:
        "Write. Creates a new auto-renewable subscription group for an app — the container subscriptions live in (e.g. one group per tier ladder like \"Premium\"). Create at least one subscription inside it with asc_subscription_create next.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        referenceName: z.string().describe("Reference name shown in App Store Connect (not shown to users)"),
      },
    },
    async ({ appId, referenceName }) => {
      try {
        return toolJson({ subscriptionGroup: await ascSubscriptionGroupCreate(appId, referenceName) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscriptions_list",
    {
      title: "[Read] List subscriptions in a group",
      description:
        "Read-only. Lists the auto-renewable subscriptions inside one subscription group (id, name, product id, state, subscription period, family sharable, group level).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
      },
    },
    async ({ appId, groupId }) => {
      try {
        return toolJson({ subscriptions: await ascSubscriptionsList(appId, groupId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_get",
    {
      title: "[Read] Get a subscription",
      description: "Read-only. Gets a single subscription by its App Store Connect id or product id, within one group.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe('Subscription id or product id (e.g. "io.tmkch.app.premium.monthly")'),
      },
    },
    async ({ appId, groupId, subscriptionId }) => {
      try {
        return toolJson({ subscription: await ascSubscriptionGet(appId, groupId, subscriptionId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_create",
    {
      title: "[Write] Create a subscription",
      description:
        `Write. Creates a new auto-renewable subscription inside an existing subscription group. After creating it, use asc_subscription_localization_create to add at least one locale's display name/description, asc_subscription_price_update to set a price per territory, and asc_subscription_review_screenshot_upload to attach the required App Review screenshot, before it can be submitted for review. ${ATTACHMENT_NOTE}`,
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name to create this subscription in"),
        name: z.string().describe("Reference name shown in App Store Connect (not shown to users)"),
        productId: z.string().describe('Unique product id, e.g. "io.tmkch.app.premium.monthly" — cannot be changed later'),
        subscriptionPeriod: z.enum(SUBSCRIPTION_PERIODS).optional().describe("Billing period"),
        familySharable: z.boolean().optional().describe("Whether purchases can be shared via Family Sharing"),
        reviewNote: z.string().optional().describe("Optional note for the App Review team"),
        groupLevel: z.number().int().optional().describe("Service tier level within the group (for upgrade/downgrade ranking); 1 is highest"),
      },
    },
    async ({ appId, groupId, name, productId, subscriptionPeriod, familySharable, reviewNote, groupLevel }) => {
      try {
        return toolJson({
          subscription: await ascSubscriptionCreate(
            appId,
            groupId,
            name,
            productId,
            subscriptionPeriod,
            familySharable,
            reviewNote,
            groupLevel
          ),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_group_localizations_list",
    {
      title: "[Read] List subscription group localizations",
      description: "Read-only. Lists the per-locale display name/custom app name for a subscription group.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        locale: z.string().optional().describe('Optional locale to filter to, e.g. "en-US"'),
      },
    },
    async ({ appId, groupId, locale }) => {
      try {
        return toolJson({ localizations: await ascSubscriptionGroupLocalizationsList(appId, groupId, locale) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_group_localization_create",
    {
      title: "[Write] Add a subscription group localization",
      description:
        "Write. Adds a new locale's display name to a subscription group (shown to customers on the subscription management screen). Fails if that locale already exists.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        locale: z.string().describe('Locale to add, e.g. "en-US"'),
        name: z.string().describe("Display name shown to customers"),
        customAppName: z.string().optional().describe("Optional custom app name shown alongside the group name"),
      },
    },
    async ({ appId, groupId, locale, name, customAppName }) => {
      try {
        return toolJson({
          localization: await ascSubscriptionGroupLocalizationCreate(appId, groupId, locale, name, customAppName),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_localizations_list",
    {
      title: "[Read] List subscription localizations",
      description: "Read-only. Lists the per-locale display name/description for a subscription.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        locale: z.string().optional().describe('Optional locale to filter to, e.g. "en-US"'),
      },
    },
    async ({ appId, groupId, subscriptionId, locale }) => {
      try {
        return toolJson({ localizations: await ascSubscriptionLocalizationsList(appId, groupId, subscriptionId, locale) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_localization_create",
    {
      title: "[Write] Add a subscription localization",
      description:
        "Write. Adds a new locale's display name/description to a subscription (the name/description customers see on the purchase sheet). Fails if that locale already exists — use asc_subscription_localization_update instead.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        locale: z.string().describe('Locale to add, e.g. "en-US"'),
        name: z.string().describe("Display name shown to customers"),
        description: z.string().optional().describe("Description shown to customers"),
      },
    },
    async ({ appId, groupId, subscriptionId, locale, name, description }) => {
      try {
        return toolJson({
          localization: await ascSubscriptionLocalizationCreate(appId, groupId, subscriptionId, locale, name, description),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_localization_update",
    {
      title: "[Write] Update a subscription localization",
      description:
        "Write. Updates the display name and/or description for a locale that already exists on a subscription. Use asc_subscription_localization_create first if the locale doesn't exist yet.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        locale: z.string().describe('Locale to update, e.g. "en-US"'),
        name: z.string().optional().describe("New display name"),
        description: z.string().optional().describe("New description"),
      },
    },
    async ({ appId, groupId, subscriptionId, locale, name, description }) => {
      try {
        return toolJson({
          localization: await ascSubscriptionLocalizationUpdate(appId, groupId, subscriptionId, locale, name, description),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_price_points_list",
    {
      title: "[Read] List available subscription price points",
      description:
        "Read-only. Lists the fixed price tiers Apple offers for a subscription in one territory, cheapest first — subscription prices must be one of these exact values, not an arbitrary decimal. Use this before asc_subscription_price_update to find the right customerPrice.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        territory: z.string().default("USA").describe('Territory code, e.g. "USA" or "JPN"'),
        limit: z.number().int().min(1).max(200).default(50).describe("Max price points to return"),
      },
    },
    async ({ appId, groupId, subscriptionId, territory, limit }) => {
      try {
        return toolJson({ pricePoints: await ascSubscriptionPricePointsList(appId, groupId, subscriptionId, territory, limit) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_price_update",
    {
      title: "[Write] Set a subscription's price in one territory",
      description:
        "Write. Sets a subscription's price to the price point matching customerPrice in one territory. Unlike app/IAP pricing, Apple does NOT auto-equalize subscription prices across territories — call this once per territory that needs a price. customerPrice must exactly match one of Apple's fixed price tiers — use asc_subscription_price_points_list to find valid values first. Supports dryRun to preview without writing.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        customerPrice: z.string().describe('Target customer-facing price in the given territory, e.g. "4.99"'),
        territory: z.string().default("USA").describe("Territory code to set the price in"),
        dryRun: z.boolean().default(false).describe("If true, preview the change without writing it"),
      },
    },
    async ({ appId, groupId, subscriptionId, customerPrice, territory, dryRun }) => {
      try {
        return toolJson(await ascSubscriptionPriceUpdate(appId, groupId, subscriptionId, customerPrice, territory, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_review_screenshot_get",
    {
      title: "[Read] Get a subscription's App Review screenshot",
      description:
        "Read-only. Gets the App Review-only screenshot currently attached to a subscription (not a customer-facing asset — see asc_subscription_review_screenshot_upload). Returns undefined if none has been uploaded yet.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
      },
    },
    async ({ appId, groupId, subscriptionId }) => {
      try {
        return toolJson({ reviewScreenshot: (await ascSubscriptionReviewScreenshotGet(appId, groupId, subscriptionId)) ?? null });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_subscription_review_screenshot_upload",
    {
      title: "[Write] Upload a subscription's App Review screenshot",
      description:
        "Write. Uploads the App Review-only screenshot for a subscription — the image shown to Apple's reviewer pointing at where the subscription appears in the app's UI (separate from any customer-facing App Store listing screenshot and from asc_screenshot_upload). Since only one review screenshot can exist per subscription, calling this again replaces the existing one automatically. Required before a subscription can be submitted for review.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        groupId: z.string().describe("Subscription group id or reference name"),
        subscriptionId: z.string().describe("Subscription id or product id"),
        filePath: z.string().describe("Absolute path to the local screenshot image file"),
      },
    },
    async ({ appId, groupId, subscriptionId, filePath }) => {
      try {
        return toolJson({ reviewScreenshot: await ascSubscriptionReviewScreenshotUpload(appId, groupId, subscriptionId, filePath) });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
