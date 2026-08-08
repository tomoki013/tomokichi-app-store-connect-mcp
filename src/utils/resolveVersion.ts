import { asc } from "../asc/client.js";
import { resolveApp } from "./resolveApp.js";
import type { AppleListResponse, AppleVersionAttributes, VersionSummary } from "../asc/types.js";

function toSummary(resource: { id: string; attributes: AppleVersionAttributes }): VersionSummary {
  return {
    id: resource.id,
    versionString: resource.attributes.versionString,
    platform: resource.attributes.platform,
    appStoreState: resource.attributes.appStoreState,
    createdDate: resource.attributes.createdDate,
  };
}

export async function listVersions(appIdentifier: string): Promise<VersionSummary[]> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<AppleListResponse<AppleVersionAttributes>>(
    `/v1/apps/${app.id}/appStoreVersions?limit=200`
  );
  return response.data.map(toSummary);
}

export async function resolveVersion(
  appIdentifier: string,
  versionString: string
): Promise<VersionSummary> {
  const versions = await listVersions(appIdentifier);
  const match = versions.find((v) => v.versionString === versionString);
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" has no App Store version "${versionString}". Known versions: ${
        versions.map((v) => v.versionString).join(", ") || "(none)"
      }`
    );
  }
  return match;
}
