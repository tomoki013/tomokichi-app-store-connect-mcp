import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import { uploadFileChunks, md5OfFile } from "../../utils/fileUpload.js";
import type { AppleListResponse, AppleResource } from "../../asc/types.js";

/**
 * Auto-renewable subscription management (App Store Connect API v1
 * Subscription model — Subscription / SubscriptionGroup /
 * SubscriptionGroupLocalization / SubscriptionLocalization /
 * SubscriptionPrice). Verified field-by-field against
 * developer.apple.com/documentation/appstoreconnectapi and cross-checked
 * against the App Store Connect API's public OpenAPI-generated client
 * models (github.com/hmhv/ASCAPIClient), since this endpoint family is one
 * of the more sparsely documented ones on developer.apple.com itself:
 *
 * - List groups:    GET  /v1/apps/{appId}/subscriptionGroups
 * - Create group:    POST /v1/subscriptionGroups (attributes: referenceName;
 *                    relationships: app, to-one, required)
 * - List subs:       GET  /v1/subscriptionGroups/{groupId}/subscriptions
 * - Create sub:      POST /v1/subscriptions (attributes: name, productId,
 *                    familySharable?, subscriptionPeriod? (ONE_WEEK |
 *                    ONE_MONTH | TWO_MONTHS | THREE_MONTHS | SIX_MONTHS |
 *                    ONE_YEAR), reviewNote?, groupLevel?; relationships:
 *                    group -> subscriptionGroups, to-one, required)
 * - Group localization list/create: GET/POST .../subscriptionGroupLocalizations
 *   (attributes: name, locale, customAppName?; relationships:
 *   subscriptionGroup, to-one, required)
 * - Sub localization list/create/update: GET/POST/PATCH
 *   .../subscriptionLocalizations (attributes: name, locale, description?;
 *   relationships: subscription, to-one, required on create)
 * - Price points:    GET /v1/subscriptions/{id}/pricePoints?filter[territory]=...
 * - Create price:    POST /v1/subscriptionPrices (relationships: subscription,
 *                    territory, subscriptionPricePoint — all to-one,
 *                    required; NOTE: unlike app/IAP pricing, this does NOT
 *                    need the included/local-id workaround — the
 *                    subscriptionPricePoint id is referenced directly here)
 *
 * Review screenshot: SubscriptionAppStoreReviewScreenshot, same
 * chunked-upload pattern as IAP's review screenshot (see
 * ../iap/service.ts) — POST /v1/subscriptionAppStoreReviewScreenshots
 * (relationships.subscription, to-one), upload chunks, PATCH to commit with
 * { uploaded: true, sourceFileChecksum }. Also a to-one relationship (one
 * screenshot per subscription).
 *
 * Note: neither this API nor ReviewSubmissionItem exposes a way to attach a
 * new subscription to a review submission — that step has no public API and
 * must be done in the App Store Connect web UI (see
 * src/asc/unsupportedByPublicApi.ts: IAP_REVIEW_SUBMISSION_ATTACHMENT).
 */

export const SUBSCRIPTION_PERIODS = ["ONE_WEEK", "ONE_MONTH", "TWO_MONTHS", "THREE_MONTHS", "SIX_MONTHS", "ONE_YEAR"] as const;
export type SubscriptionPeriod = (typeof SUBSCRIPTION_PERIODS)[number];

interface AppleSubscriptionGroupAttributes {
  referenceName?: string;
}

export interface SubscriptionGroupSummary {
  id: string;
  referenceName?: string;
}

function toGroupSummary(resource: AppleResource<AppleSubscriptionGroupAttributes>): SubscriptionGroupSummary {
  return {
    id: resource.id,
    ...(resource.attributes.referenceName !== undefined && { referenceName: resource.attributes.referenceName }),
  };
}

export async function ascSubscriptionGroupsList(appIdentifier: string): Promise<SubscriptionGroupSummary[]> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<AppleListResponse<AppleSubscriptionGroupAttributes>>(
    `/v1/apps/${app.id}/subscriptionGroups?limit=200`
  );
  return response.data.map(toGroupSummary);
}

/** Resolves a user-supplied identifier (resource id or referenceName) to a full group summary. */
export async function resolveSubscriptionGroup(
  appIdentifier: string,
  groupIdentifier: string
): Promise<SubscriptionGroupSummary> {
  const groups = await ascSubscriptionGroupsList(appIdentifier);
  const match = groups.find(
    (g) => g.id === groupIdentifier || g.referenceName?.toLowerCase() === groupIdentifier.toLowerCase()
  );
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" has no subscription group matching "${groupIdentifier}". Known groups: ${
        groups.map((g) => g.referenceName).filter(Boolean).join(", ") || "(none)"
      }`
    );
  }
  return match;
}

export async function ascSubscriptionGroupGet(
  appIdentifier: string,
  groupIdentifier: string
): Promise<SubscriptionGroupSummary> {
  return resolveSubscriptionGroup(appIdentifier, groupIdentifier);
}

export async function ascSubscriptionGroupCreate(
  appIdentifier: string,
  referenceName: string
): Promise<SubscriptionGroupSummary> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleSubscriptionGroupAttributes> }>("/v1/subscriptionGroups", {
    data: {
      type: "subscriptionGroups",
      attributes: { referenceName },
      relationships: { app: { data: { type: "apps", id: app.id } } },
    },
  });
  return toGroupSummary(response.data);
}

interface AppleSubscriptionAttributes {
  name?: string;
  productId?: string;
  familySharable?: boolean;
  state?: string;
  subscriptionPeriod?: string;
  reviewNote?: string;
  groupLevel?: number;
}

export interface SubscriptionSummary {
  id: string;
  name?: string;
  productId?: string;
  familySharable?: boolean;
  state?: string;
  subscriptionPeriod?: string;
  groupLevel?: number;
}

function toSubscriptionSummary(resource: AppleResource<AppleSubscriptionAttributes>): SubscriptionSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.name !== undefined && { name: a.name }),
    ...(a.productId !== undefined && { productId: a.productId }),
    ...(a.familySharable !== undefined && { familySharable: a.familySharable }),
    ...(a.state !== undefined && { state: a.state }),
    ...(a.subscriptionPeriod !== undefined && { subscriptionPeriod: a.subscriptionPeriod }),
    ...(a.groupLevel !== undefined && { groupLevel: a.groupLevel }),
  };
}

export async function ascSubscriptionsList(
  appIdentifier: string,
  groupIdentifier: string
): Promise<SubscriptionSummary[]> {
  const group = await resolveSubscriptionGroup(appIdentifier, groupIdentifier);
  const response = await asc.get<AppleListResponse<AppleSubscriptionAttributes>>(
    `/v1/subscriptionGroups/${group.id}/subscriptions?limit=200`
  );
  return response.data.map(toSubscriptionSummary);
}

/** Resolves a user-supplied identifier (resource id or productId) within one subscription group. */
export async function resolveSubscription(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string
): Promise<SubscriptionSummary> {
  const subscriptions = await ascSubscriptionsList(appIdentifier, groupIdentifier);
  const match = subscriptions.find(
    (s) => s.id === subscriptionIdentifier || s.productId?.toLowerCase() === subscriptionIdentifier.toLowerCase()
  );
  if (!match) {
    throw new Error(
      `Subscription group "${groupIdentifier}" has no subscription matching "${subscriptionIdentifier}". Known product ids: ${
        subscriptions.map((s) => s.productId).filter(Boolean).join(", ") || "(none)"
      }`
    );
  }
  return match;
}

export async function ascSubscriptionGet(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string
): Promise<SubscriptionSummary> {
  return resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
}

export async function ascSubscriptionCreate(
  appIdentifier: string,
  groupIdentifier: string,
  name: string,
  productId: string,
  subscriptionPeriod?: SubscriptionPeriod,
  familySharable?: boolean,
  reviewNote?: string,
  groupLevel?: number
): Promise<SubscriptionSummary> {
  const group = await resolveSubscriptionGroup(appIdentifier, groupIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleSubscriptionAttributes> }>("/v1/subscriptions", {
    data: {
      type: "subscriptions",
      attributes: {
        name,
        productId,
        ...(subscriptionPeriod !== undefined && { subscriptionPeriod }),
        ...(familySharable !== undefined && { familySharable }),
        ...(reviewNote !== undefined && { reviewNote }),
        ...(groupLevel !== undefined && { groupLevel }),
      },
      relationships: { group: { data: { type: "subscriptionGroups", id: group.id } } },
    },
  });
  return toSubscriptionSummary(response.data);
}

interface AppleSubscriptionGroupLocalizationAttributes {
  name?: string;
  customAppName?: string;
  locale?: string;
  state?: string;
}

export interface SubscriptionGroupLocalizationSummary {
  id: string;
  name?: string;
  customAppName?: string;
  locale?: string;
  state?: string;
}

function toGroupLocalizationSummary(
  resource: AppleResource<AppleSubscriptionGroupLocalizationAttributes>
): SubscriptionGroupLocalizationSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.name !== undefined && { name: a.name }),
    ...(a.customAppName !== undefined && { customAppName: a.customAppName }),
    ...(a.locale !== undefined && { locale: a.locale }),
    ...(a.state !== undefined && { state: a.state }),
  };
}

export async function ascSubscriptionGroupLocalizationsList(
  appIdentifier: string,
  groupIdentifier: string,
  locale?: string
): Promise<SubscriptionGroupLocalizationSummary[]> {
  const group = await resolveSubscriptionGroup(appIdentifier, groupIdentifier);
  const response = await asc.get<AppleListResponse<AppleSubscriptionGroupLocalizationAttributes>>(
    `/v1/subscriptionGroups/${group.id}/subscriptionGroupLocalizations?limit=50`
  );
  const localizations = response.data.map(toGroupLocalizationSummary);
  return locale ? localizations.filter((l) => l.locale === locale) : localizations;
}

export async function ascSubscriptionGroupLocalizationCreate(
  appIdentifier: string,
  groupIdentifier: string,
  locale: string,
  name: string,
  customAppName?: string
): Promise<SubscriptionGroupLocalizationSummary> {
  const group = await resolveSubscriptionGroup(appIdentifier, groupIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleSubscriptionGroupLocalizationAttributes> }>(
    "/v1/subscriptionGroupLocalizations",
    {
      data: {
        type: "subscriptionGroupLocalizations",
        attributes: { name, locale, ...(customAppName !== undefined && { customAppName }) },
        relationships: { subscriptionGroup: { data: { type: "subscriptionGroups", id: group.id } } },
      },
    }
  );
  return toGroupLocalizationSummary(response.data);
}

interface AppleSubscriptionLocalizationAttributes {
  name?: string;
  description?: string;
  locale?: string;
  state?: string;
}

export interface SubscriptionLocalizationSummary {
  id: string;
  name?: string;
  description?: string;
  locale?: string;
  state?: string;
}

function toSubscriptionLocalizationSummary(
  resource: AppleResource<AppleSubscriptionLocalizationAttributes>
): SubscriptionLocalizationSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.name !== undefined && { name: a.name }),
    ...(a.description !== undefined && { description: a.description }),
    ...(a.locale !== undefined && { locale: a.locale }),
    ...(a.state !== undefined && { state: a.state }),
  };
}

export async function ascSubscriptionLocalizationsList(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  locale?: string
): Promise<SubscriptionLocalizationSummary[]> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
  const response = await asc.get<AppleListResponse<AppleSubscriptionLocalizationAttributes>>(
    `/v1/subscriptions/${subscription.id}/subscriptionLocalizations?limit=50`
  );
  const localizations = response.data.map(toSubscriptionLocalizationSummary);
  return locale ? localizations.filter((l) => l.locale === locale) : localizations;
}

export async function ascSubscriptionLocalizationCreate(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  locale: string,
  name: string,
  description?: string
): Promise<SubscriptionLocalizationSummary> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleSubscriptionLocalizationAttributes> }>(
    "/v1/subscriptionLocalizations",
    {
      data: {
        type: "subscriptionLocalizations",
        attributes: { name, locale, ...(description !== undefined && { description }) },
        relationships: { subscription: { data: { type: "subscriptions", id: subscription.id } } },
      },
    }
  );
  return toSubscriptionLocalizationSummary(response.data);
}

export async function ascSubscriptionLocalizationUpdate(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  locale: string,
  name?: string,
  description?: string
): Promise<SubscriptionLocalizationSummary> {
  const localizations = await ascSubscriptionLocalizationsList(appIdentifier, groupIdentifier, subscriptionIdentifier, locale);
  const target = localizations[0];
  if (!target) {
    throw new Error(
      `Subscription "${subscriptionIdentifier}" has no localization for locale "${locale}" yet — use ` +
        "asc_subscription_localization_create first."
    );
  }
  const response = await asc.patch<{ data: AppleResource<AppleSubscriptionLocalizationAttributes> }>(
    `/v1/subscriptionLocalizations/${target.id}`,
    {
      data: {
        type: "subscriptionLocalizations",
        id: target.id,
        attributes: {
          ...(name !== undefined && { name }),
          ...(description !== undefined && { description }),
        },
      },
    }
  );
  return toSubscriptionLocalizationSummary(response.data);
}

export interface SubscriptionPricePointEntry {
  id: string;
  customerPrice: string;
  proceeds?: string;
}

interface AppleSubscriptionPricePointAttributes {
  customerPrice: string;
  proceeds?: string;
}

export async function ascSubscriptionPricePointsList(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  territory: string,
  limit = 50
): Promise<SubscriptionPricePointEntry[]> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
  const response = await asc.get<AppleListResponse<AppleSubscriptionPricePointAttributes>>(
    `/v1/subscriptions/${subscription.id}/pricePoints?filter[territory]=${encodeURIComponent(territory)}&limit=${limit}`
  );
  return response.data.map((p) => ({
    id: p.id,
    customerPrice: p.attributes.customerPrice,
    ...(p.attributes.proceeds !== undefined && { proceeds: p.attributes.proceeds }),
  }));
}

const MAX_PRICE_POINT_PAGES = 10;

async function findSubscriptionPricePointId(
  subscriptionId: string,
  territory: string,
  targetCustomerPrice: string
): Promise<string> {
  let url: string | undefined =
    `/v1/subscriptions/${subscriptionId}/pricePoints?filter[territory]=${encodeURIComponent(territory)}&limit=200`;
  const target = Number.parseFloat(targetCustomerPrice);

  for (let page = 0; page < MAX_PRICE_POINT_PAGES && url; page++) {
    const response: { data: AppleResource<AppleSubscriptionPricePointAttributes>[]; links?: { next?: string } } =
      await asc.get(url);
    const match = response.data.find((p) => Number.parseFloat(p.attributes.customerPrice) === target);
    if (match) return match.id;
    url = response.links?.next;
  }

  throw new Error(
    `No price point found for customerPrice "${targetCustomerPrice}" in territory "${territory}" ` +
      `(searched up to ${MAX_PRICE_POINT_PAGES * 200} tiers). Use asc_subscription_price_points_list to see available prices.`
  );
}

export interface SubscriptionPriceResult {
  territory: string;
  customerPrice: string;
}

/**
 * Sets a subscription's price in one territory, via a direct
 * POST /v1/subscriptionPrices — unlike app-level and IAP pricing, this
 * endpoint references the subscriptionPricePoint id directly in
 * `relationships` and does NOT need the included/local-id workaround (there
 * is no separate "price schedule" resource for subscriptions; each
 * territory's price is its own SubscriptionPrice). Apple does not
 * auto-equalize subscription prices across territories the way it does for
 * app/IAP pricing — call this once per territory that needs a price.
 */
export async function ascSubscriptionPriceUpdate(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  customerPrice: string,
  territory = "USA",
  dryRun = false
): Promise<SubscriptionPriceResult | DryRunResult> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
  const pricePointId = await findSubscriptionPricePointId(subscription.id, territory, customerPrice);

  if (dryRun) {
    return buildDryRunResult(
      "asc_subscription_price_update",
      {},
      { subscription: subscription.name, productId: subscription.productId, territory, customerPrice }
    );
  }

  await asc.post("/v1/subscriptionPrices", {
    data: {
      type: "subscriptionPrices",
      relationships: {
        subscription: { data: { type: "subscriptions", id: subscription.id } },
        territory: { data: { type: "territories", id: territory } },
        subscriptionPricePoint: { data: { type: "subscriptionPricePoints", id: pricePointId } },
      },
    },
  });

  return { territory, customerPrice };
}

interface AppMediaState {
  state: string;
  errors?: Array<{ errorCode?: string; message?: string }>;
  warnings?: Array<{ errorCode?: string; message?: string }>;
}

interface AppleSubscriptionReviewScreenshotAttributes {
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

export interface SubscriptionReviewScreenshotSummary {
  id: string;
  fileName?: string;
  fileSize?: number;
  assetDeliveryState?: string;
}

function toSubscriptionReviewScreenshotSummary(
  resource: AppleResource<AppleSubscriptionReviewScreenshotAttributes>
): SubscriptionReviewScreenshotSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.fileName !== undefined && { fileName: a.fileName }),
    ...(a.fileSize !== undefined && { fileSize: a.fileSize }),
    ...(a.assetDeliveryState?.state !== undefined && { assetDeliveryState: a.assetDeliveryState.state }),
  };
}

/**
 * Gets the subscription's current App Store review screenshot, if any — a
 * to-one relationship, so at most one exists per subscription. Returns
 * undefined if none has been uploaded yet.
 */
export async function ascSubscriptionReviewScreenshotGet(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string
): Promise<SubscriptionReviewScreenshotSummary | undefined> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);
  const response = await asc.get<{
    data: { relationships?: { appStoreReviewScreenshot?: { data?: { id: string } | null } } };
    included?: Array<{ type: string; id: string; attributes: AppleSubscriptionReviewScreenshotAttributes }>;
  }>(`/v1/subscriptions/${subscription.id}?include=appStoreReviewScreenshot`);
  const screenshotId = response.data.relationships?.appStoreReviewScreenshot?.data?.id;
  if (!screenshotId) return undefined;
  const included = response.included?.find((i) => i.type === "subscriptionAppStoreReviewScreenshots" && i.id === screenshotId);
  return included
    ? toSubscriptionReviewScreenshotSummary(included as AppleResource<AppleSubscriptionReviewScreenshotAttributes>)
    : { id: screenshotId };
}

export async function ascSubscriptionReviewScreenshotDelete(screenshotId: string): Promise<void> {
  await asc.delete(`/v1/subscriptionAppStoreReviewScreenshots/${screenshotId}`);
}

/**
 * Uploads the App Store review-only screenshot for a subscription — the
 * image shown to Apple's reviewer pointing at where the subscription
 * appears in the app's UI. Not a customer-facing asset. Since only one
 * review screenshot can exist per subscription, any existing one is deleted
 * first so this behaves as a replace on re-run.
 */
export async function ascSubscriptionReviewScreenshotUpload(
  appIdentifier: string,
  groupIdentifier: string,
  subscriptionIdentifier: string,
  filePath: string
): Promise<SubscriptionReviewScreenshotSummary> {
  const subscription = await resolveSubscription(appIdentifier, groupIdentifier, subscriptionIdentifier);

  const existing = await ascSubscriptionReviewScreenshotGet(appIdentifier, groupIdentifier, subscriptionIdentifier);
  if (existing) await ascSubscriptionReviewScreenshotDelete(existing.id);

  const fileStat = await stat(filePath);
  const created = await asc.post<{ data: AppleResource<AppleSubscriptionReviewScreenshotAttributes> }>(
    "/v1/subscriptionAppStoreReviewScreenshots",
    {
      data: {
        type: "subscriptionAppStoreReviewScreenshots",
        attributes: { fileName: basename(filePath), fileSize: fileStat.size },
        relationships: { subscription: { data: { type: "subscriptions", id: subscription.id } } },
      },
    }
  );

  const operations = created.data.attributes.uploadOperations ?? [];
  if (operations.length === 0) {
    throw new Error("App Store Connect did not return any upload operations for this review screenshot.");
  }
  await uploadFileChunks(filePath, operations);

  const hash = await md5OfFile(filePath);
  const committed = await asc.patch<{ data: AppleResource<AppleSubscriptionReviewScreenshotAttributes> }>(
    `/v1/subscriptionAppStoreReviewScreenshots/${created.data.id}`,
    {
      data: {
        type: "subscriptionAppStoreReviewScreenshots",
        id: created.data.id,
        attributes: { uploaded: true, sourceFileChecksum: hash },
      },
    }
  );

  return toSubscriptionReviewScreenshotSummary(committed.data);
}
