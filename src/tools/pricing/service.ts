import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";

/**
 * App pricing (App Store Connect API 2.3+, AppPriceSchedule / AppPricePointV3).
 * Verified against developer.apple.com/documentation/appstoreconnectapi
 * (AppPriceSchedule, AppPriceScheduleCreateRequest, AppPricePointV3).
 *
 * Scope note: this module deliberately covers FREE pricing fully and
 * reliably, per the project brief's priority. Paid price-point management
 * is NOT exposed as a tool yet — the App Price Schedule API has had several
 * documented behavior changes/bugs on Apple's developer forums, and a
 * half-correct paid-pricing tool is worse than none. ascPricingSetFree's
 * shape (a manualPrices entry is a bare `{ type: "appPrices", id }` pointing
 * directly at an AppPricePointV3 id) is inferred from Apple's schema — there
 * is no separate AppPrice creation endpoint — so if this id-reuse assumption
 * is ever wrong, Apple's API will reject it with a clear validation error
 * rather than silently mispricing the app.
 */

interface AppPricePointAttributes {
  customerPrice: string;
  proceeds?: string;
}

interface AppPriceScheduleRelationshipRef {
  data?: { id: string } | null;
}

export interface PricingInfo {
  configured: boolean;
  baseTerritory?: string;
  isFree: boolean | null;
  manualPriceCount: number;
}

async function getPriceScheduleId(appId: string): Promise<string | undefined> {
  const response = await asc.get<{ data?: { id: string } | null }>(
    `/v1/apps/${appId}/relationships/appPriceSchedule`
  );
  return response.data?.id ?? undefined;
}

export async function ascPricingGet(appIdentifier: string): Promise<PricingInfo> {
  const app = await resolveApp(appIdentifier);
  const scheduleId = await getPriceScheduleId(app.id);
  if (!scheduleId) {
    return { configured: false, isFree: null, manualPriceCount: 0 };
  }

  const [baseTerritory, manualPrices] = await Promise.all([
    asc.get<{ data?: { id: string } | null }>(`/v1/appPriceSchedules/${scheduleId}/relationships/baseTerritory`),
    asc.get<{
      data: Array<{ id: string; relationships?: { appPricePoint?: AppPriceScheduleRelationshipRef } }>;
      included?: Array<{ type: string; id: string; attributes: AppPricePointAttributes }>;
    }>(`/v1/appPriceSchedules/${scheduleId}/manualPrices?include=appPricePoint&limit=200`),
  ]);

  const pricePointsById = new Map<string, AppPricePointAttributes>();
  for (const inc of manualPrices.included ?? []) {
    if (inc.type === "appPricePoints") pricePointsById.set(inc.id, inc.attributes);
  }

  const customerPrices = manualPrices.data
    .map((p) => {
      const pointId = p.relationships?.appPricePoint?.data?.id;
      return pointId ? pricePointsById.get(pointId)?.customerPrice : undefined;
    })
    .filter((p): p is string => p !== undefined);

  const isFree =
    customerPrices.length > 0 ? customerPrices.every((p) => Number.parseFloat(p) === 0) : null;

  return {
    configured: true,
    ...(baseTerritory.data?.id !== undefined && { baseTerritory: baseTerritory.data.id }),
    isFree,
    manualPriceCount: manualPrices.data.length,
  };
}

async function findFreePricePointId(appId: string, territory: string): Promise<string> {
  const response = await asc.get<{
    data: Array<{ id: string; attributes: AppPricePointAttributes }>;
  }>(`/v1/apps/${appId}/appPricePoints?filter[territory]=${territory}&limit=200`);

  const free = response.data.find((p) => Number.parseFloat(p.attributes.customerPrice) === 0);
  if (!free) {
    throw new Error(`Could not find a free (customerPrice 0) price point for territory "${territory}".`);
  }
  return free.id;
}

/**
 * Sets the app to free by creating a price schedule whose only manual price
 * is the $0 price point in the base territory. Apple equalizes $0 to $0 in
 * every other currency automatically, so a single-territory manual price is
 * sufficient — no per-territory enumeration needed for the free case.
 */
export async function ascPricingSetFree(
  appIdentifier: string,
  baseTerritory = "USA",
  dryRun = false
): Promise<PricingInfo | DryRunResult> {
  if (dryRun) {
    const current = await ascPricingGet(appIdentifier);
    return buildDryRunResult(
      "asc_pricing_set_free",
      current as unknown as Record<string, unknown>,
      { isFree: true, baseTerritory }
    );
  }

  const app = await resolveApp(appIdentifier);
  const freePricePointId = await findFreePricePointId(app.id, baseTerritory);

  await asc.post("/v1/appPriceSchedules", {
    data: {
      type: "appPriceSchedules",
      relationships: {
        app: { data: { type: "apps", id: app.id } },
        baseTerritory: { data: { type: "territories", id: baseTerritory } },
        manualPrices: { data: [{ type: "appPrices", id: freePricePointId }] },
      },
    },
  });

  return ascPricingGet(appIdentifier);
}
