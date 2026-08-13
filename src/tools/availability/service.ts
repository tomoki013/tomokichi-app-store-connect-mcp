import { asc } from "../../asc/client.js";
import { AppStoreConnectError } from "../../asc/errors.js";
import { resolveApp } from "../../utils/resolveApp.js";
import type { AppleListResponse } from "../../asc/types.js";

/**
 * App Availability (App Store Connect API 3.0+, `appAvailabilities` v2 /
 * `territoryAvailabilities`). Verified against
 * developer.apple.com/documentation/appstoreconnectapi/app-availability —
 * including that GET/POST are under /v2/appAvailabilities while PATCH for a
 * single territory is under /v1/territoryAvailabilities (a deliberate,
 * documented version split, not a typo).
 *
 * POST payload shape (fixed from an earlier, incorrect assumption — see git
 * history): a resource-linkage entry inside `relationships.territoryAvailabilities.data`
 * cannot carry an `attributes` object (that's invalid JSON:API and 422s —
 * linkage objects are `{ type, id }` only). Each territory's `available`
 * flag has to live on a full `territoryAvailabilities` resource declared in
 * the request's top-level `included` array, referenced by a locally-declared
 * id, the same included/local-id pattern AppPriceSchedule uses (see
 * ../pricing/service.ts).
 */

interface TerritoryAttributes {
  currency?: string;
}

let territoryCache: string[] | undefined;

async function listAllTerritoryIds(): Promise<string[]> {
  if (territoryCache) return territoryCache;
  const response = await asc.get<AppleListResponse<TerritoryAttributes>>("/v1/territories?limit=200");
  territoryCache = response.data.map((t) => t.id);
  return territoryCache;
}

/**
 * See getPriceScheduleId in ../pricing/service.ts for why a 404 here (on an
 * already-resolved, real app id) is treated as "not configured yet" rather
 * than propagated as an error.
 */
async function getAppAvailabilityId(appId: string): Promise<string | undefined> {
  try {
    const response = await asc.get<{ data?: { id: string } | null }>(
      `/v1/apps/${appId}/relationships/appAvailabilityV2`
    );
    return response.data?.id ?? undefined;
  } catch (err) {
    if (err instanceof AppStoreConnectError && err.status === 404) return undefined;
    throw err;
  }
}

export interface TerritoryAvailabilityEntry {
  territoryId: string;
  available: boolean;
}

export interface AvailabilityInfo {
  configured: boolean;
  availableInNewTerritories?: boolean;
  territories: TerritoryAvailabilityEntry[];
}

interface TerritoryAvailabilityAttributes {
  available: boolean;
}

interface AppAvailabilityV2Attributes {
  availableInNewTerritories?: boolean;
}

export async function ascAvailabilityGet(appIdentifier: string): Promise<AvailabilityInfo> {
  const app = await resolveApp(appIdentifier);
  const availabilityId = await getAppAvailabilityId(app.id);
  if (!availabilityId) {
    return { configured: false, territories: [] };
  }

  const [availability, territoryAvailabilities] = await Promise.all([
    asc.get<{ data: { attributes: AppAvailabilityV2Attributes } }>(`/v2/appAvailabilities/${availabilityId}`),
    asc.get<{ data: Array<{ id: string; attributes: TerritoryAvailabilityAttributes; relationships?: { territory?: { data?: { id: string } } } }> }>(
      `/v2/appAvailabilities/${availabilityId}/territoryAvailabilities?limit=200`
    ),
  ]);

  return {
    configured: true,
    ...(availability.data.attributes.availableInNewTerritories !== undefined && {
      availableInNewTerritories: availability.data.attributes.availableInNewTerritories,
    }),
    territories: territoryAvailabilities.data.map((t) => ({
      territoryId: t.relationships?.territory?.data?.id ?? t.id,
      available: t.attributes.available,
    })),
  };
}

export interface AvailabilityDiffEntry {
  territoryId: string;
  action: "enable" | "disable" | "unchanged";
}

export interface AvailabilityUpdatePreview {
  dryRun: true;
  action: "asc_availability_update";
  note: string;
  changes: AvailabilityDiffEntry[];
}

/**
 * Replaces the app's full territory availability set. Pass `["ALL"]` to
 * expand to every currently active App Store territory (fetched from
 * Apple, never hardcoded). Unknown territory codes are rejected before any
 * write happens.
 */
export async function ascAvailabilityUpdate(
  appIdentifier: string,
  territories: string[],
  availableInNewTerritories = false,
  dryRun = false
): Promise<AvailabilityInfo | AvailabilityUpdatePreview> {
  const allTerritoryIds = await listAllTerritoryIds();
  const allTerritorySet = new Set(allTerritoryIds);

  const expanded = territories.includes("ALL") ? allTerritoryIds : territories;
  const unknown = expanded.filter((t) => !allTerritorySet.has(t));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown territory code(s): ${unknown.join(", ")}. Not present in Apple's current list of active App Store territories.`
    );
  }

  const app = await resolveApp(appIdentifier);

  if (dryRun) {
    const current = await ascAvailabilityGet(appIdentifier);
    const currentEnabled = new Set(current.territories.filter((t) => t.available).map((t) => t.territoryId));
    const targetSet = new Set(expanded);
    const changes: AvailabilityDiffEntry[] = [];
    for (const t of targetSet) {
      if (!currentEnabled.has(t)) changes.push({ territoryId: t, action: "enable" });
    }
    for (const t of currentEnabled) {
      if (!targetSet.has(t)) changes.push({ territoryId: t, action: "disable" });
    }
    return {
      dryRun: true,
      action: "asc_availability_update",
      note:
        "territoryId values are plain ISO territory codes (e.g. \"JPN\", \"USA\"), not opaque resource ids. " +
        "This only changes which countries the app is distributed in — it does not touch pricing " +
        "(see asc_pricing_get / asc_pricing_set_free for that).",
      changes,
    };
  }

  const localIdFor = (territoryId: string) => `\${ta-${territoryId}}`;

  await asc.post("/v2/appAvailabilities", {
    data: {
      type: "appAvailabilities",
      attributes: { availableInNewTerritories },
      relationships: {
        app: { data: { type: "apps", id: app.id } },
        territoryAvailabilities: {
          data: expanded.map((territoryId) => ({ type: "territoryAvailabilities", id: localIdFor(territoryId) })),
        },
      },
    },
    included: expanded.map((territoryId) => ({
      type: "territoryAvailabilities",
      id: localIdFor(territoryId),
      attributes: { available: true },
      relationships: { territory: { data: { type: "territories", id: territoryId } } },
    })),
  });

  return ascAvailabilityGet(appIdentifier);
}
