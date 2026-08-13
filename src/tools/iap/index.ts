import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toolError, toolJson } from "../../utils/mcpResult.js";
import {
  ascIapList,
  ascIapGet,
  ascIapCreate,
  ascIapLocalizationsList,
  ascIapLocalizationCreate,
  ascIapLocalizationUpdate,
  ascIapPricePointsList,
  ascIapPricingGet,
  ascIapPriceUpdate,
  ascIapReviewScreenshotGet,
  ascIapReviewScreenshotUpload,
} from "./service.js";

const IAP_TYPE_DESCRIPTION =
  'In-app purchase type: "CONSUMABLE" (used up and re-purchasable), "NON_CONSUMABLE" (permanent, e.g. remove-ads), or "NON_RENEWING_SUBSCRIPTION". Auto-renewable subscriptions are not supported by this tool — they use a separate subscription-group API.';

export function registerIapTools(server: McpServer): void {
  server.registerTool(
    "asc_iap_list",
    {
      title: "[Read] List in-app purchases",
      description:
        "Read-only. Lists an app's in-app purchases (id, name, product id, type, review state, family sharable).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
      },
    },
    async ({ appId }) => {
      try {
        return toolJson({ inAppPurchases: await ascIapList(appId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_get",
    {
      title: "[Read] Get an in-app purchase",
      description: "Read-only. Gets a single in-app purchase by its App Store Connect id or product id.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe('In-app purchase id or product id (e.g. "io.tmkch.app.removeads")'),
      },
    },
    async ({ appId, iapId }) => {
      try {
        return toolJson({ inAppPurchase: await ascIapGet(appId, iapId) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_create",
    {
      title: "[Write] Create an in-app purchase",
      description:
        "Write. Creates a new in-app purchase product for an app. After creating it, use asc_iap_localization_create to add at least one locale's display name/description, asc_iap_price_update to set a price, and asc_iap_review_screenshot_upload to attach the required App Review screenshot, before it can be submitted for review. Note: a newly-created IAP must also be manually selected for review in App Store Connect's web UI (version page → \"In-App Purchases and Subscriptions\") before asc_submit_for_review — there is no public API for that attachment step; Apple will otherwise reject the submission (typically HTTP 409).",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        name: z.string().describe("Reference name shown in App Store Connect (not shown to users)"),
        productId: z.string().describe('Unique product id, e.g. "io.tmkch.app.removeads" — cannot be changed later'),
        inAppPurchaseType: z.enum(["CONSUMABLE", "NON_CONSUMABLE", "NON_RENEWING_SUBSCRIPTION"]).describe(IAP_TYPE_DESCRIPTION),
        familySharable: z.boolean().optional().describe("Whether purchases can be shared via Family Sharing (NON_CONSUMABLE only)"),
        reviewNote: z.string().optional().describe("Optional note for the App Review team"),
      },
    },
    async ({ appId, name, productId, inAppPurchaseType, familySharable, reviewNote }) => {
      try {
        return toolJson({
          inAppPurchase: await ascIapCreate(appId, name, productId, inAppPurchaseType, familySharable, reviewNote),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_localizations_list",
    {
      title: "[Read] List in-app purchase localizations",
      description: "Read-only. Lists the per-locale display name/description for an in-app purchase.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        locale: z.string().optional().describe('Optional locale to filter to, e.g. "en-US"'),
      },
    },
    async ({ appId, iapId, locale }) => {
      try {
        return toolJson({ localizations: await ascIapLocalizationsList(appId, iapId, locale) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_localization_create",
    {
      title: "[Write] Add an in-app purchase localization",
      description:
        "Write. Adds a new locale's display name/description to an in-app purchase (the name customers see on the purchase sheet). Fails if that locale already exists — use asc_iap_localization_update instead.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        locale: z.string().describe('Locale to add, e.g. "en-US"'),
        name: z.string().describe("Display name shown to customers"),
        description: z.string().optional().describe("Description shown to customers"),
      },
    },
    async ({ appId, iapId, locale, name, description }) => {
      try {
        return toolJson({
          localization: await ascIapLocalizationCreate(appId, iapId, locale, name, description),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_localization_update",
    {
      title: "[Write] Update an in-app purchase localization",
      description:
        "Write. Updates the display name and/or description for a locale that already exists on an in-app purchase. Use asc_iap_localization_create first if the locale doesn't exist yet.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        locale: z.string().describe('Locale to update, e.g. "en-US"'),
        name: z.string().optional().describe("New display name"),
        description: z.string().optional().describe("New description"),
      },
    },
    async ({ appId, iapId, locale, name, description }) => {
      try {
        return toolJson({
          localization: await ascIapLocalizationUpdate(appId, iapId, locale, name, description),
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_price_points_list",
    {
      title: "[Read] List available in-app purchase price points",
      description:
        "Read-only. Lists the fixed price tiers Apple offers for an in-app purchase in one territory, cheapest first — IAP prices must be one of these exact values, not an arbitrary decimal. Use this before asc_iap_price_update to find the right customerPrice.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        territory: z.string().default("USA").describe('Territory code, e.g. "USA" or "JPN"'),
        limit: z.number().int().min(1).max(200).default(50).describe("Max price points to return"),
      },
    },
    async ({ appId, iapId, territory, limit }) => {
      try {
        return toolJson({ pricePoints: await ascIapPricePointsList(appId, iapId, territory, limit) });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_pricing_get",
    {
      title: "[Read] Get an in-app purchase's pricing status",
      description: "Read-only. Reports whether an in-app purchase has a price schedule configured yet, and its base territory.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
      },
    },
    async ({ appId, iapId }) => {
      try {
        return toolJson(await ascIapPricingGet(appId, iapId));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_price_update",
    {
      title: "[Write] Set an in-app purchase's price",
      description:
        "Write. Sets an in-app purchase's price to the price point matching customerPrice in the given base territory (Apple then auto-equalizes the price to every other territory's currency). customerPrice must exactly match one of Apple's fixed price tiers — use asc_iap_price_points_list to find valid values first. Supports dryRun to preview without writing.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        customerPrice: z.string().describe('Target customer-facing price in the base territory, e.g. "0.99"'),
        baseTerritory: z.string().default("USA").describe("Base territory code Apple equalizes other prices from"),
        dryRun: z.boolean().default(false).describe("If true, preview the change without writing it"),
      },
    },
    async ({ appId, iapId, customerPrice, baseTerritory, dryRun }) => {
      try {
        return toolJson(await ascIapPriceUpdate(appId, iapId, customerPrice, baseTerritory, dryRun));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_review_screenshot_get",
    {
      title: "[Read] Get an in-app purchase's App Review screenshot",
      description:
        "Read-only. Gets the App Review-only screenshot currently attached to an in-app purchase (not a customer-facing asset — see asc_iap_review_screenshot_upload). Returns undefined if none has been uploaded yet.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
      },
    },
    async ({ appId, iapId }) => {
      try {
        return toolJson({ reviewScreenshot: (await ascIapReviewScreenshotGet(appId, iapId)) ?? null });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "asc_iap_review_screenshot_upload",
    {
      title: "[Write] Upload an in-app purchase's App Review screenshot",
      description:
        "Write. Uploads the App Review-only screenshot for an in-app purchase — the image shown to Apple's reviewer pointing at where the purchase appears in the app's UI (App Store Connect calls this the \"Review Screenshot\"; it is separate from any customer-facing App Store listing screenshot and from asc_screenshot_upload). Since only one review screenshot can exist per IAP, calling this again replaces the existing one automatically. Required before an in-app purchase can be submitted for review.",
      inputSchema: {
        appId: z.string().describe("Bundle id, app name, or App Store Connect app id"),
        iapId: z.string().describe("In-app purchase id or product id"),
        filePath: z.string().describe("Absolute path to the local screenshot image file"),
      },
    },
    async ({ appId, iapId, filePath }) => {
      try {
        return toolJson({ reviewScreenshot: await ascIapReviewScreenshotUpload(appId, iapId, filePath) });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
