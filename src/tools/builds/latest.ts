import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import type { AppleBuildAttributes, AppleResource } from "../../asc/types.js";

interface PreReleaseVersionAttributes {
  version: string;
  platform: string;
}

interface BuildWithPreRelease {
  id: string;
  attributes: AppleBuildAttributes;
  relationships?: {
    preReleaseVersion?: { data?: { id: string } | null };
  };
}

interface BuildsIncludeResponse {
  data: BuildWithPreRelease[];
  included?: Array<AppleResource<PreReleaseVersionAttributes> & { type: string }>;
}

export interface LatestBuildInfo {
  version?: string;
  platform?: string;
  latestBuildNumber: number | null;
  suggestedNextBuildNumber: number;
  matchingBuildCount: number;
}

/**
 * Finds the highest build number (CFBundleVersion) uploaded for an app,
 * optionally scoped to a marketing version and/or platform (matched via each
 * build's preReleaseVersion relationship — the TestFlight pre-release track
 * a build belongs to). Non-numeric build numbers are ignored for the max
 * calculation but still counted in matchingBuildCount.
 */
export async function ascBuildLatest(
  appIdentifier: string,
  version?: string,
  platform?: string
): Promise<LatestBuildInfo> {
  const app = await resolveApp(appIdentifier);
  const response = await asc.get<BuildsIncludeResponse>(
    `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=200&include=preReleaseVersion`
  );

  const preReleaseById = new Map<string, PreReleaseVersionAttributes>();
  for (const included of response.included ?? []) {
    if (included.type === "preReleaseVersions") {
      preReleaseById.set(included.id, included.attributes);
    }
  }

  const matching = response.data.filter((build) => {
    if (!version && !platform) return true;
    const preReleaseId = build.relationships?.preReleaseVersion?.data?.id;
    const preRelease = preReleaseId ? preReleaseById.get(preReleaseId) : undefined;
    if (version && preRelease?.version !== version) return false;
    if (platform && preRelease?.platform !== platform) return false;
    return true;
  });

  const numericBuildNumbers = matching
    .map((b) => Number.parseInt(b.attributes.version, 10))
    .filter((n) => Number.isFinite(n));

  const latestBuildNumber = numericBuildNumbers.length > 0 ? Math.max(...numericBuildNumbers) : null;

  return {
    ...(version !== undefined && { version }),
    ...(platform !== undefined && { platform }),
    latestBuildNumber,
    suggestedNextBuildNumber: latestBuildNumber !== null ? latestBuildNumber + 1 : 1,
    matchingBuildCount: matching.length,
  };
}
