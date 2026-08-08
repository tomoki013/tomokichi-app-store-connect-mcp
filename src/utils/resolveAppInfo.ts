import { asc } from "../asc/client.js";
import type { AppleListResponse } from "../asc/types.js";

/**
 * Resolves an app's primary appInfo resource id (the app-level metadata
 * container that name/subtitle/age rating/content rights hang off of).
 * Apps normally have exactly one appInfo, or one plus a pending-edit copy —
 * this takes the first, matching Apple's own documented examples.
 */
export async function getPrimaryAppInfoId(appId: string): Promise<string> {
  const response = await asc.get<AppleListResponse<Record<string, unknown>>>(`/v1/apps/${appId}/appInfos`);
  const appInfo = response.data[0];
  if (!appInfo) {
    throw new Error("App has no appInfo resource.");
  }
  return appInfo.id;
}
