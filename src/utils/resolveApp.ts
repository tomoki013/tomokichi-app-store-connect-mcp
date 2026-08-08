import { asc } from "../asc/client.js";
import type { AppleAppAttributes, AppleListResponse, AppleResource, AppleSingleResponse, AppSummary } from "../asc/types.js";

function toSummary(resource: AppleResource<AppleAppAttributes>): AppSummary {
  return {
    id: resource.id,
    name: resource.attributes.name,
    bundleId: resource.attributes.bundleId,
    sku: resource.attributes.sku,
    primaryLocale: resource.attributes.primaryLocale,
  };
}

// Process-lifetime cache so agents can refer to apps by bundleId/name without
// re-resolving on every call. Never persisted to disk.
const appCache = new Map<string, AppSummary>();

function cacheApp(app: AppSummary): void {
  appCache.set(app.id, app);
  appCache.set(app.bundleId.toLowerCase(), app);
  appCache.set(app.name.toLowerCase(), app);
}

export async function listApps(): Promise<AppSummary[]> {
  const response = await asc.get<AppleListResponse<AppleAppAttributes>>("/v1/apps?limit=200");
  const apps = response.data.map(toSummary);
  for (const app of apps) cacheApp(app);
  return apps;
}

/**
 * Resolves a user-supplied app identifier — an App Store Connect numeric app
 * id, a bundle id, or an app name — to a full AppSummary. Coding agents
 * should never need to know or hardcode the numeric Apple app id.
 */
export async function resolveApp(identifier: string): Promise<AppSummary> {
  const key = identifier.toLowerCase();
  const cached = appCache.get(key);
  if (cached) return cached;

  if (/^\d+$/.test(identifier)) {
    const response = await asc.get<AppleSingleResponse<AppleAppAttributes>>(`/v1/apps/${identifier}`);
    const app = toSummary(response.data);
    cacheApp(app);
    return app;
  }

  const byBundleId = await asc.get<AppleListResponse<AppleAppAttributes>>(
    `/v1/apps?filter[bundleId]=${encodeURIComponent(identifier)}`
  );
  if (byBundleId.data.length > 0 && byBundleId.data[0]) {
    const app = toSummary(byBundleId.data[0]);
    cacheApp(app);
    return app;
  }

  const all = await listApps();
  const byName = all.find((app) => app.name.toLowerCase() === key);
  if (byName) return byName;

  throw new Error(
    `Could not find an app matching "${identifier}" (tried app id, bundle id, and name).`
  );
}

export function clearAppCache(): void {
  appCache.clear();
}
