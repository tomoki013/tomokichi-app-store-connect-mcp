import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import { uploadFileChunks, md5OfFile } from "../../utils/fileUpload.js";
import type {
  AppleInAppPurchaseAttributes,
  AppleInAppPurchaseLocalizationAttributes,
  AppleListResponse,
  AppleResource,
  InAppPurchaseLocalizationSummary,
  InAppPurchaseSummary,
  InAppPurchaseType,
} from "../../asc/types.js";

/**
 * In-App Purchase management (App Store Connect API v2 IAP model —
 * InAppPurchaseV2 / InAppPurchaseLocalizationV2 / InAppPurchasePriceSchedule).
 * Verified field-by-field against developer.apple.com/documentation/appstoreconnectapi,
 * cross-checked against a real existing IAP on this account (io.tmkch.remeet.sharepass):
 *
 * - List:   GET  /v1/apps/{appId}/inAppPurchasesV2
 * - Get:    GET  /v2/inAppPurchases/{id}
 * - Create: POST /v2/inAppPurchases  (InAppPurchaseV2CreateRequest — attributes:
 *           name, productId, inAppPurchaseType, familySharable?, reviewNote?;
 *           relationships: app, to-one, required)
 *
 * Localizations use the OLDER v1 localization resource for read/write, even
 * though it hangs off the v2 IAP for listing — confirmed live (a real
 * localization's own self link is /v1/inAppPurchaseLocalizations/{id}):
 * - List:   GET   /v2/inAppPurchases/{id}/inAppPurchaseLocalizations
 * - Create: POST  /v1/inAppPurchaseLocalizations (attributes: name, locale,
 *           description?; relationships: version -> inAppPurchaseVersions,
 *           to-one, required)
 * - Update: PATCH /v1/inAppPurchaseLocalizations/{id}
 *
 * Apple auto-creates exactly one "inAppPurchaseVersions" resource per IAP the
 * moment it's created (confirmed live) — that's the id every localization
 * must be attached to. There is no tool here to manage IAP versions
 * directly; ascIapVersionId always resolves the (sole) current one.
 *
 * Pricing mirrors the app-level pricing module's pattern (single
 * base-territory manual price, Apple auto-equalizes other currencies):
 * POST /v1/inAppPurchasePriceSchedules with relationships
 * inAppPurchase/baseTerritory/manualPrices. As with AppPriceSchedule (see
 * ../pricing/service.ts), a manualPrices entry cannot reference an
 * inAppPurchasePricePoints id directly — that 409s. It must reference a
 * locally-declared `inAppPurchasePrices` resource in the request's
 * top-level `included` array, which points at the price point via its own
 * `relationships.inAppPurchasePricePoint`.
 *
 * Review screenshot (App Store review-only asset, distinct from any
 * customer-facing screenshot): the InAppPurchaseAppStoreReviewScreenshot
 * resource — confirmed present in the App Store Connect API's public schema
 * (not to be confused with App Privacy, which genuinely has no API). Same
 * chunked-upload pattern as asc_screenshot_upload (see
 * ../screenshots/service.ts): POST /v1/inAppPurchaseAppStoreReviewScreenshots
 * (attributes: fileName, fileSize; relationships: inAppPurchaseV2, to-one,
 * type "inAppPurchases") to reserve the asset and get uploadOperations,
 * upload the chunks, then PATCH to commit with { uploaded: true,
 * sourceFileChecksum }. It's a to-one relationship (one screenshot per IAP)
 * — asc_iap_review_screenshot_upload deletes any existing one first so
 * re-running it behaves like a replace, not an error.
 */

function toSummary(resource: AppleResource<AppleInAppPurchaseAttributes>): InAppPurchaseSummary {
  return {
    id: resource.id,
    ...(resource.attributes.name !== undefined && { name: resource.attributes.name }),
    ...(resource.attributes.productId !== undefined && { productId: resource.attributes.productId }),
    ...(resource.attributes.inAppPurchaseType !== undefined && {
      inAppPurchaseType: resource.attributes.inAppPurchaseType,
    }),
    ...(resource.attributes.state !== undefined && { state: resource.attributes.state }),
    ...(resource.attributes.familySharable !== undefined && {
      familySharable: resource.attributes.familySharable,
    }),
  };
}

function toLocalizationSummary(
  resource: AppleResource<AppleInAppPurchaseLocalizationAttributes>
): InAppPurchaseLocalizationSummary {
  return {
    id: resource.id,
    ...(resource.attributes.name !== undefined && { name: resource.attributes.name }),
    ...(resource.attributes.locale !== undefined && { locale: resource.attributes.locale }),
    ...(resource.attributes.description !== undefined && { description: resource.attributes.description }),
    ...(resource.attributes.state !== undefined && { state: resource.attributes.state }),
  };
}

export async function ascIapList(appIdentifier: string): Promise<InAppPurchaseSummary[]> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<AppleListResponse<AppleInAppPurchaseAttributes>>(
    `/v1/apps/${app.id}/inAppPurchasesV2?limit=200`
  );
  return response.data.map(toSummary);
}

/**
 * Resolves a user-supplied identifier (App Store Connect resource id or
 * productId, e.g. "io.tmkch.remeet.sharepass") to a full summary.
 */
export async function resolveIap(appIdentifier: string, iapIdentifier: string): Promise<InAppPurchaseSummary> {
  const purchases = await ascIapList(appIdentifier);
  const match = purchases.find(
    (p) => p.id === iapIdentifier || p.productId?.toLowerCase() === iapIdentifier.toLowerCase()
  );
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" has no in-app purchase matching "${iapIdentifier}". Known product ids: ${
        purchases.map((p) => p.productId).filter(Boolean).join(", ") || "(none)"
      }`
    );
  }
  return match;
}

export async function ascIapGet(appIdentifier: string, iapIdentifier: string): Promise<InAppPurchaseSummary> {
  return resolveIap(appIdentifier, iapIdentifier);
}

export async function ascIapCreate(
  appIdentifier: string,
  name: string,
  productId: string,
  inAppPurchaseType: InAppPurchaseType,
  familySharable?: boolean,
  reviewNote?: string
): Promise<InAppPurchaseSummary> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleInAppPurchaseAttributes> }>("/v2/inAppPurchases", {
    data: {
      type: "inAppPurchases",
      attributes: {
        name,
        productId,
        inAppPurchaseType,
        ...(familySharable !== undefined && { familySharable }),
        ...(reviewNote !== undefined && { reviewNote }),
      },
      relationships: {
        app: { data: { type: "apps", id: app.id } },
      },
    },
  });
  return toSummary(response.data);
}

/** Resolves the single inAppPurchaseVersions id Apple auto-creates for an IAP. */
async function ascIapVersionId(iapId: string): Promise<string> {
  const response = await asc.get<AppleListResponse<{ version?: number; state?: string }>>(
    `/v2/inAppPurchases/${iapId}/versions?limit=1`
  );
  const version = response.data[0];
  if (!version) {
    throw new Error(
      `In-app purchase "${iapId}" has no version resource yet — this is unexpected for an already-created IAP.`
    );
  }
  return version.id;
}

export async function ascIapLocalizationsList(
  appIdentifier: string,
  iapIdentifier: string,
  locale?: string
): Promise<InAppPurchaseLocalizationSummary[]> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);
  const response = await asc.get<AppleListResponse<AppleInAppPurchaseLocalizationAttributes>>(
    `/v2/inAppPurchases/${iap.id}/inAppPurchaseLocalizations?limit=50`
  );
  const localizations = response.data.map(toLocalizationSummary);
  return locale ? localizations.filter((l) => l.locale === locale) : localizations;
}

export async function ascIapLocalizationCreate(
  appIdentifier: string,
  iapIdentifier: string,
  locale: string,
  name: string,
  description?: string
): Promise<InAppPurchaseLocalizationSummary> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);
  const versionId = await ascIapVersionId(iap.id);

  const response = await asc.post<{ data: AppleResource<AppleInAppPurchaseLocalizationAttributes> }>(
    "/v1/inAppPurchaseLocalizations",
    {
      data: {
        type: "inAppPurchaseLocalizations",
        attributes: {
          name,
          locale,
          ...(description !== undefined && { description }),
        },
        relationships: {
          version: { data: { type: "inAppPurchaseVersions", id: versionId } },
        },
      },
    }
  );
  return toLocalizationSummary(response.data);
}

export async function ascIapLocalizationUpdate(
  appIdentifier: string,
  iapIdentifier: string,
  locale: string,
  name?: string,
  description?: string
): Promise<InAppPurchaseLocalizationSummary> {
  const localizations = await ascIapLocalizationsList(appIdentifier, iapIdentifier, locale);
  const target = localizations[0];
  if (!target) {
    throw new Error(
      `In-app purchase "${iapIdentifier}" has no localization for locale "${locale}" yet — use ` +
        "asc_iap_localization_create first."
    );
  }

  const response = await asc.patch<{ data: AppleResource<AppleInAppPurchaseLocalizationAttributes> }>(
    `/v1/inAppPurchaseLocalizations/${target.id}`,
    {
      data: {
        type: "inAppPurchaseLocalizations",
        id: target.id,
        attributes: {
          ...(name !== undefined && { name }),
          ...(description !== undefined && { description }),
        },
      },
    }
  );
  return toLocalizationSummary(response.data);
}

export interface IapPricePointEntry {
  id: string;
  customerPrice: string;
  proceeds?: string;
}

interface AppleInAppPurchasePricePointAttributes {
  customerPrice: string;
  proceeds?: string;
}

/**
 * Lists available price points for one territory, cheapest first — use this
 * to see what customerPrice values are actually selectable before calling
 * asc_iap_price_update (IAP price points are a large fixed tier ladder, not
 * an arbitrary decimal).
 */
export async function ascIapPricePointsList(
  appIdentifier: string,
  iapIdentifier: string,
  territory: string,
  limit = 50
): Promise<IapPricePointEntry[]> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);
  const response = await asc.get<AppleListResponse<AppleInAppPurchasePricePointAttributes>>(
    `/v2/inAppPurchases/${iap.id}/pricePoints?filter[territory]=${encodeURIComponent(territory)}&limit=${limit}`
  );
  return response.data.map((p) => ({
    id: p.id,
    customerPrice: p.attributes.customerPrice,
    ...(p.attributes.proceeds !== undefined && { proceeds: p.attributes.proceeds }),
  }));
}

const MAX_PRICE_POINT_PAGES = 10; // up to ~2000 tiers — comfortably covers realistic IAP prices

async function findIapPricePointId(iapId: string, territory: string, targetCustomerPrice: string): Promise<string> {
  let url: string | undefined =
    `/v2/inAppPurchases/${iapId}/pricePoints?filter[territory]=${encodeURIComponent(territory)}&limit=200`;
  const target = Number.parseFloat(targetCustomerPrice);

  for (let page = 0; page < MAX_PRICE_POINT_PAGES && url; page++) {
    const response: { data: AppleResource<AppleInAppPurchasePricePointAttributes>[]; links?: { next?: string } } =
      await asc.get(url);
    const match = response.data.find((p) => Number.parseFloat(p.attributes.customerPrice) === target);
    if (match) return match.id;
    url = response.links?.next;
  }

  throw new Error(
    `No price point found for customerPrice "${targetCustomerPrice}" in territory "${territory}" ` +
      `(searched up to ${MAX_PRICE_POINT_PAGES * 200} tiers). Use asc_iap_price_points_list to see available prices.`
  );
}

export interface IapPricingInfo {
  configured: boolean;
  baseTerritory?: string;
}

async function getIapPriceScheduleBaseTerritory(iapId: string): Promise<string | undefined> {
  try {
    const response = await asc.get<{ data?: { id: string } | null }>(
      `/v1/inAppPurchasePriceSchedules/${iapId}/baseTerritory`
    );
    return response.data?.id ?? undefined;
  } catch {
    return undefined;
  }
}

export async function ascIapPricingGet(appIdentifier: string, iapIdentifier: string): Promise<IapPricingInfo> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);
  const baseTerritory = await getIapPriceScheduleBaseTerritory(iap.id);
  return baseTerritory ? { configured: true, baseTerritory } : { configured: false };
}

/**
 * Sets the IAP's price via a single base-territory manual price point —
 * same shape as ascPricingSetFree for whole-app pricing. Apple equalizes the
 * price to every other territory's currency automatically.
 */
export async function ascIapPriceUpdate(
  appIdentifier: string,
  iapIdentifier: string,
  customerPrice: string,
  baseTerritory = "USA",
  dryRun = false
): Promise<IapPricingInfo | DryRunResult> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);

  if (dryRun) {
    const current = await ascIapPricingGet(appIdentifier, iapIdentifier);
    return buildDryRunResult(
      "asc_iap_price_update",
      current as unknown as Record<string, unknown>,
      { configured: true, baseTerritory, targetCustomerPrice: customerPrice }
    );
  }

  const pricePointId = await findIapPricePointId(iap.id, baseTerritory, customerPrice);

  const localPriceId = "${newprice-0}";
  await asc.post("/v1/inAppPurchasePriceSchedules", {
    data: {
      type: "inAppPurchasePriceSchedules",
      relationships: {
        inAppPurchase: { data: { type: "inAppPurchases", id: iap.id } },
        baseTerritory: { data: { type: "territories", id: baseTerritory } },
        manualPrices: { data: [{ type: "inAppPurchasePrices", id: localPriceId }] },
      },
    },
    included: [
      {
        type: "inAppPurchasePrices",
        id: localPriceId,
        attributes: { startDate: null },
        relationships: {
          inAppPurchasePricePoint: { data: { type: "inAppPurchasePricePoints", id: pricePointId } },
        },
      },
    ],
  });

  return ascIapPricingGet(appIdentifier, iapIdentifier);
}

interface AppMediaState {
  state: string;
  errors?: Array<{ errorCode?: string; message?: string }>;
  warnings?: Array<{ errorCode?: string; message?: string }>;
}

interface AppleIapReviewScreenshotAttributes {
  fileName?: string;
  fileSize?: number;
  sourceFileChecksum?: string;
  assetDeliveryState?: AppMediaState;
  uploadOperations?: Array<{
    url: string;
    method: string;
    offset: number;
    length: number;
    requestHeaders?: Array<{ name: string; value: string }>;
  }>;
}

export interface IapReviewScreenshotSummary {
  id: string;
  fileName?: string;
  fileSize?: number;
  assetDeliveryState?: string;
}

function toReviewScreenshotSummary(
  resource: AppleResource<AppleIapReviewScreenshotAttributes>
): IapReviewScreenshotSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.fileName !== undefined && { fileName: a.fileName }),
    ...(a.fileSize !== undefined && { fileSize: a.fileSize }),
    ...(a.assetDeliveryState?.state !== undefined && { assetDeliveryState: a.assetDeliveryState.state }),
  };
}

/**
 * Gets the IAP's current App Store review screenshot, if any — a to-one
 * relationship, so at most one exists per IAP. Returns undefined if none has
 * been uploaded yet.
 */
export async function ascIapReviewScreenshotGet(
  appIdentifier: string,
  iapIdentifier: string
): Promise<IapReviewScreenshotSummary | undefined> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);
  const response = await asc.get<{
    data: { relationships?: { appStoreReviewScreenshot?: { data?: { id: string } | null } } };
    included?: Array<{ type: string; id: string; attributes: AppleIapReviewScreenshotAttributes }>;
  }>(`/v2/inAppPurchases/${iap.id}?include=appStoreReviewScreenshot`);
  const screenshotId = response.data.relationships?.appStoreReviewScreenshot?.data?.id;
  if (!screenshotId) return undefined;
  const included = response.included?.find((i) => i.type === "inAppPurchaseAppStoreReviewScreenshots" && i.id === screenshotId);
  return included ? toReviewScreenshotSummary(included as AppleResource<AppleIapReviewScreenshotAttributes>) : { id: screenshotId };
}

export async function ascIapReviewScreenshotDelete(screenshotId: string): Promise<void> {
  await asc.delete(`/v1/inAppPurchaseAppStoreReviewScreenshots/${screenshotId}`);
}

/**
 * Uploads the App Store review-only screenshot for an in-app purchase — the
 * image shown to Apple's reviewer pointing at where the purchase appears in
 * the app's UI. This is NOT a customer-facing asset and is unrelated to
 * asc_screenshot_upload (App Store listing screenshots). Since it's a
 * to-one relationship, any existing review screenshot is deleted first so
 * this behaves as a replace on re-run rather than an Apple API error.
 */
export async function ascIapReviewScreenshotUpload(
  appIdentifier: string,
  iapIdentifier: string,
  filePath: string
): Promise<IapReviewScreenshotSummary> {
  const iap = await resolveIap(appIdentifier, iapIdentifier);

  const existing = await ascIapReviewScreenshotGet(appIdentifier, iapIdentifier);
  if (existing) await ascIapReviewScreenshotDelete(existing.id);

  const fileStat = await stat(filePath);
  const created = await asc.post<{ data: AppleResource<AppleIapReviewScreenshotAttributes> }>(
    "/v1/inAppPurchaseAppStoreReviewScreenshots",
    {
      data: {
        type: "inAppPurchaseAppStoreReviewScreenshots",
        attributes: { fileName: basename(filePath), fileSize: fileStat.size },
        relationships: { inAppPurchaseV2: { data: { type: "inAppPurchases", id: iap.id } } },
      },
    }
  );

  const operations = created.data.attributes.uploadOperations ?? [];
  if (operations.length === 0) {
    throw new Error("App Store Connect did not return any upload operations for this review screenshot.");
  }
  await uploadFileChunks(filePath, operations);

  const hash = await md5OfFile(filePath);
  const committed = await asc.patch<{ data: AppleResource<AppleIapReviewScreenshotAttributes> }>(
    `/v1/inAppPurchaseAppStoreReviewScreenshots/${created.data.id}`,
    {
      data: {
        type: "inAppPurchaseAppStoreReviewScreenshots",
        id: created.data.id,
        attributes: { uploaded: true, sourceFileChecksum: hash },
      },
    }
  );

  return toReviewScreenshotSummary(committed.data);
}
