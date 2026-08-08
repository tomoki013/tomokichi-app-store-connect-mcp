import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";

/**
 * Content Rights is a direct attribute on the App resource itself
 * (`contentRightsDeclaration`), not a separate resource — verified against
 * developer.apple.com/documentation/appstoreconnectapi/appupdaterequest.
 */

export type ContentRightsDeclaration = "DOES_NOT_USE_THIRD_PARTY_CONTENT" | "USES_THIRD_PARTY_CONTENT";

export interface ContentRightsInfo {
  contentRightsDeclaration?: ContentRightsDeclaration;
}

export async function ascContentRightsGet(appIdentifier: string): Promise<ContentRightsInfo> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<{ data: { attributes: ContentRightsInfo } }>(`/v1/apps/${app.id}`);
  const value = response.data.attributes.contentRightsDeclaration;
  return { ...(value !== undefined && { contentRightsDeclaration: value }) };
}

export async function ascContentRightsUpdate(
  appIdentifier: string,
  contentRightsDeclaration: ContentRightsDeclaration,
  dryRun = false
): Promise<ContentRightsInfo | DryRunResult> {
  const app = await resolveApp(appIdentifier);

  if (dryRun) {
    const current = await ascContentRightsGet(appIdentifier);
    return buildDryRunResult(
      "asc_content_rights_update",
      current as unknown as Record<string, unknown>,
      { contentRightsDeclaration }
    );
  }

  const response = await asc.patch<{ data: { attributes: ContentRightsInfo } }>(`/v1/apps/${app.id}`, {
    data: { type: "apps", id: app.id, attributes: { contentRightsDeclaration } },
  });
  const value = response.data.attributes.contentRightsDeclaration;
  return { ...(value !== undefined && { contentRightsDeclaration: value }) };
}
