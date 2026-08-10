import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import type { AppleBuildAttributes, AppleListResponse, AppleResource, BuildSummary } from "../../asc/types.js";

function toSummary(resource: AppleResource<AppleBuildAttributes>): BuildSummary {
  return {
    id: resource.id,
    version: resource.attributes.version,
    uploadedDate: resource.attributes.uploadedDate,
    processingState: resource.attributes.processingState,
    expired: resource.attributes.expired,
    ...(resource.attributes.usesNonExemptEncryption !== undefined && {
      usesNonExemptEncryption: resource.attributes.usesNonExemptEncryption,
    }),
  };
}

export async function ascBuildsList(appIdentifier: string, limit = 10): Promise<BuildSummary[]> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<AppleListResponse<AppleBuildAttributes>>(
    `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=${limit}`
  );
  return response.data.map(toSummary);
}

export async function ascBuildGet(appIdentifier: string, buildId: string): Promise<BuildSummary> {
  const builds = await ascBuildsList(appIdentifier, 200);
  const match = builds.find((b) => b.id === buildId || b.version === buildId);
  if (!match) {
    throw new Error(`App "${appIdentifier}" has no build matching "${buildId}".`);
  }
  return match;
}

export async function ascBuildStatus(
  appIdentifier: string,
  buildId: string
): Promise<{ id: string; processingState: string; expired: boolean }> {
  const build = await ascBuildGet(appIdentifier, buildId);
  return { id: build.id, processingState: build.processingState, expired: build.expired };
}

/**
 * Fetches a build directly by its App Store Connect build resource id, with
 * no app context needed. Used by asc_build_wait, which is handed a bare
 * buildId (e.g. straight from asc_version_select_build or a prior upload).
 */
export async function getBuildById(buildId: string): Promise<BuildSummary> {
  const response = await asc.get<{ data: AppleResource<AppleBuildAttributes> }>(`/v1/builds/${buildId}`);
  return toSummary(response.data);
}

/**
 * Declares export compliance (encryption usage) directly on an already
 * uploaded build, via PATCH /v1/builds/{id} attributes.usesNonExemptEncryption
 * (BuildUpdateRequest, verified against
 * developer.apple.com/documentation/appstoreconnectapi/builds/update).
 * Resolves the same `MISSING_EXPORT_COMPLIANCE` state surfaced by
 * asc_beta_build_status / asc_release_preflight without needing to set
 * ITSAppUsesNonExemptEncryption in Info.plist and re-upload.
 */
export async function ascBuildExportComplianceUpdate(
  appIdentifier: string,
  buildIdentifier: string,
  usesNonExemptEncryption: boolean
): Promise<BuildSummary> {
  const build = await ascBuildGet(appIdentifier, buildIdentifier);
  const response = await asc.patch<{ data: AppleResource<AppleBuildAttributes> }>(`/v1/builds/${build.id}`, {
    data: {
      type: "builds",
      id: build.id,
      attributes: { usesNonExemptEncryption },
    },
  });
  return toSummary(response.data);
}
