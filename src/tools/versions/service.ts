import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { listVersions, resolveVersion } from "../../utils/resolveVersion.js";
import { ascBuildGet } from "../builds/service.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import { AppStoreConnectError } from "../../asc/errors.js";
import { assertValidVersion } from "../../utils/version.js";
import type { AppleResource, AppleVersionAttributes, Platform, VersionSummary } from "../../asc/types.js";

export { listVersions as ascVersionsList, resolveVersion as ascVersionGet };

function toSummary(resource: AppleResource<AppleVersionAttributes>): VersionSummary {
  const a = resource.attributes;
  return {
    id: resource.id,
    versionString: a.versionString,
    platform: a.platform,
    appStoreState: a.appStoreState,
    createdDate: a.createdDate,
    ...(a.copyright !== undefined && { copyright: a.copyright }),
    ...(a.releaseType !== undefined && { releaseType: a.releaseType }),
    ...(a.earliestReleaseDate !== undefined && { earliestReleaseDate: a.earliestReleaseDate }),
  };
}

export type ReleaseType = "MANUAL" | "AFTER_APPROVAL" | "SCHEDULED";

export interface VersionCreateFields {
  copyright?: string;
  releaseType?: ReleaseType;
  earliestReleaseDate?: string;
}

export async function ascVersionCreate(
  appIdentifier: string,
  versionString: string,
  platform: Platform = "IOS",
  fields: VersionCreateFields = {},
  dryRun = false
): Promise<VersionSummary | DryRunResult> {
  assertValidVersion(versionString);

  if (dryRun) {
    return buildDryRunResult("asc_version_create", {}, { versionString, platform, ...fields });
  }

  const app = await resolveApp(appIdentifier);
  const response = await asc.post<{ data: AppleResource<AppleVersionAttributes> }>(
    "/v1/appStoreVersions",
    {
      data: {
        type: "appStoreVersions",
        attributes: { versionString, platform, ...fields },
        relationships: { app: { data: { type: "apps", id: app.id } } },
      },
    }
  );
  return toSummary(response.data);
}

export interface VersionUpdate {
  versionString?: string;
  copyright?: string;
  releaseType?: ReleaseType;
  earliestReleaseDate?: string;
}

export async function ascVersionUpdate(
  appIdentifier: string,
  currentVersionString: string,
  fields: VersionUpdate,
  dryRun = false
): Promise<VersionSummary | DryRunResult> {
  if (fields.versionString !== undefined) {
    assertValidVersion(fields.versionString);
  }

  const version = await resolveVersion(appIdentifier, currentVersionString);

  if (dryRun) {
    return buildDryRunResult(
      "asc_version_update",
      { versionString: version.versionString },
      { ...fields }
    );
  }

  const response = await asc.patch<{ data: AppleResource<AppleVersionAttributes> }>(
    `/v1/appStoreVersions/${version.id}`,
    {
      data: { type: "appStoreVersions", id: version.id, attributes: fields },
    }
  );
  return toSummary(response.data);
}

export async function ascVersionSelectBuild(
  appIdentifier: string,
  versionString: string,
  buildIdentifier: string,
  dryRun = false
): Promise<{ versionString: string; buildId: string } | DryRunResult> {
  const version = await resolveVersion(appIdentifier, versionString);
  const build = await ascBuildGet(appIdentifier, buildIdentifier);

  if (dryRun) {
    return buildDryRunResult(
      "asc_version_select_build",
      { buildId: null },
      { buildId: build.id }
    );
  }

  await asc.patch(`/v1/appStoreVersions/${version.id}/relationships/build`, {
    data: { type: "builds", id: build.id },
  });

  return { versionString: version.versionString, buildId: build.id };
}

export interface VersionEnsureResult {
  version: VersionSummary;
  created: boolean;
}

/**
 * Returns the App Store version if it already exists, otherwise creates it.
 * Saves the agent from having to hand-roll a get→exists?→create sequence
 * (and its conflict handling) on every call site.
 *
 * Race handling: if two callers race to create the same version, the loser's
 * create request will fail against Apple's API (it enforces one version per
 * versionString/platform); on that failure we re-fetch once and return the
 * version the winner created, rather than surfacing a spurious error.
 */
export async function ascVersionEnsure(
  appIdentifier: string,
  versionString: string,
  platform: Platform = "IOS",
  fields: VersionCreateFields = {},
  dryRun = false
): Promise<VersionEnsureResult | DryRunResult> {
  const existing = await resolveVersion(appIdentifier, versionString).catch(() => undefined);
  if (existing) {
    return { version: existing, created: false };
  }

  if (dryRun) {
    const result = await ascVersionCreate(appIdentifier, versionString, platform, fields, true);
    return result as DryRunResult;
  }

  try {
    const created = await ascVersionCreate(appIdentifier, versionString, platform, fields, false);
    return { version: created as VersionSummary, created: true };
  } catch (err) {
    if (err instanceof AppStoreConnectError) {
      const afterRace = await resolveVersion(appIdentifier, versionString).catch(() => undefined);
      if (afterRace) {
        return { version: afterRace, created: false };
      }
    }
    throw err;
  }
}
