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
