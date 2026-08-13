import { loadReleaseConfig, resolveReviewCredentials } from "../../config/ssotLoader.js";
import { loadGlobalDefaults } from "../../config/globalDefaultsLoader.js";
import { applyGlobalDefaults } from "../../config/mergeDefaults.js";
import type { GlobalDefaults } from "../../config/globalDefaultsSchema.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { isValidVersion } from "../../utils/version.js";
import {
  ascAppInfoLocalizationsList,
  ascAppInfoLocalizationCreate,
  ascAppInfoLocalizationUpdate,
} from "../appInfo/service.js";
import { ascMetadataGet, ascMetadataUpdate, ascMetadataCreateLocale } from "../metadata/service.js";
import { ascAvailabilityGet, ascAvailabilityUpdate } from "../availability/service.js";
import { ascAgeRatingGet, ascAgeRatingUpdate, type AgeRatingUpdate } from "../ageRating/service.js";
import { ascReviewGet, ascReviewUpdate } from "../review/service.js";
import { ascPricingGet, ascPricingSetFree } from "../pricing/service.js";
import { ascContentRightsGet, ascContentRightsUpdate, type ContentRightsDeclaration } from "../contentRights/service.js";
import { ascVersionUpdate, type ReleaseType } from "../versions/service.js";
import type { VersionSummary } from "../../asc/types.js";
import { APP_PRIVACY_NUTRITION_LABELS } from "../../asc/unsupportedByPublicApi.js";

export type SyncAction = "updated" | "unchanged" | "skipped" | "failed" | "manual_required";

export interface SyncItemResult {
  field: string;
  action: SyncAction;
  local?: unknown;
  remote?: unknown;
  message?: string;
}

export interface ReleaseSyncResult {
  app: string;
  version: string;
  dryRun: boolean;
  results: {
    version: SyncItemResult[];
    appInfo: SyncItemResult[];
    metadata: SyncItemResult[];
    availability: SyncItemResult[];
    ageRating: SyncItemResult[];
    review: SyncItemResult[];
    pricing: SyncItemResult[];
    contentRights: SyncItemResult[];
    screenshots: SyncItemResult[];
    appPrivacy: SyncItemResult[];
  };
  summary: Record<SyncAction, number>;
}

function summarize(results: SyncItemResult[][]): Record<SyncAction, number> {
  const summary: Record<SyncAction, number> = {
    updated: 0,
    unchanged: 0,
    skipped: 0,
    failed: 0,
    manual_required: 0,
  };
  for (const group of results) {
    for (const item of group) {
      summary[item.action]++;
    }
  }
  return summary;
}

async function syncAppInfoForLocale(
  appId: string,
  locale: string,
  local: { name: string | undefined; subtitle: string | undefined; privacyPolicyUrl: string | undefined },
  dryRun: boolean
): Promise<SyncItemResult[]> {
  const results: SyncItemResult[] = [];
  const fieldsToCheck = (["name", "subtitle", "privacyPolicyUrl"] as const).filter((f) => local[f] !== undefined);
  if (fieldsToCheck.length === 0) return results;

  let existing;
  try {
    const all = await ascAppInfoLocalizationsList(appId);
    existing = all.find((l) => l.locale === locale);
  } catch (err) {
    return fieldsToCheck.map((f) => ({
      field: `appInfo.${locale}.${f}`,
      action: "failed" as const,
      message: err instanceof Error ? err.message : "Unknown error",
    }));
  }

  const changedFields: Record<string, string> = {};
  for (const field of fieldsToCheck) {
    const localValue = local[field] as string;
    const remoteValue = existing?.[field];
    if (remoteValue === localValue) {
      results.push({ field: `appInfo.${locale}.${field}`, action: "unchanged", local: localValue, remote: remoteValue });
    } else {
      changedFields[field] = localValue;
      results.push({ field: `appInfo.${locale}.${field}`, action: dryRun ? "skipped" : "updated", local: localValue, remote: remoteValue });
    }
  }

  if (Object.keys(changedFields).length === 0 || dryRun) return results;

  try {
    if (existing) {
      await ascAppInfoLocalizationUpdate(appId, locale, changedFields, false);
    } else {
      await ascAppInfoLocalizationCreate(appId, locale, changedFields, false);
    }
  } catch (err) {
    for (const r of results) {
      if (r.action === "updated") {
        r.action = "failed";
        r.message = err instanceof Error ? err.message : "Unknown error";
      }
    }
  }

  return results;
}

async function syncMetadataForLocale(
  appId: string,
  version: string,
  locale: string,
  local: {
    description: string | undefined;
    keywords: string | undefined;
    promotionalText: string | undefined;
    whatsNew: string | undefined;
    supportUrl: string | undefined;
    marketingUrl: string | undefined;
  },
  dryRun: boolean
): Promise<SyncItemResult[]> {
  const results: SyncItemResult[] = [];
  const fieldsToCheck = (["description", "keywords", "promotionalText", "whatsNew", "supportUrl", "marketingUrl"] as const).filter(
    (f) => local[f] !== undefined
  );
  if (fieldsToCheck.length === 0) return results;

  let existing;
  try {
    const matches = await ascMetadataGet(appId, version, locale);
    existing = matches[0];
  } catch (err) {
    return fieldsToCheck.map((f) => ({
      field: `metadata.${locale}.${f}`,
      action: "failed" as const,
      message: err instanceof Error ? err.message : "Unknown error",
    }));
  }

  const changedFields: Record<string, string> = {};
  for (const field of fieldsToCheck) {
    const localValue = local[field] as string;
    const remoteValue = existing?.[field];
    if (remoteValue === localValue) {
      results.push({ field: `metadata.${locale}.${field}`, action: "unchanged", local: localValue, remote: remoteValue });
    } else {
      changedFields[field] = localValue;
      results.push({ field: `metadata.${locale}.${field}`, action: dryRun ? "skipped" : "updated", local: localValue, remote: remoteValue });
    }
  }

  if (Object.keys(changedFields).length === 0 || dryRun) return results;

  try {
    if (existing) {
      await ascMetadataUpdate(appId, version, locale, changedFields, false);
    } else {
      await ascMetadataCreateLocale(appId, version, locale, changedFields, false);
    }
  } catch (err) {
    for (const r of results) {
      if (r.action === "updated") {
        r.action = "failed";
        r.message = err instanceof Error ? err.message : "Unknown error";
      }
    }
  }

  return results;
}

async function syncAvailability(appId: string, territories: string[] | undefined, dryRun: boolean): Promise<SyncItemResult[]> {
  if (!territories || territories.length === 0) return [];
  try {
    const current = await ascAvailabilityGet(appId);
    const currentEnabled = new Set(current.territories.filter((t) => t.available).map((t) => t.territoryId));
    const targetSet = new Set(territories);
    const results: SyncItemResult[] = [];
    let anyChange = false;
    for (const t of targetSet) {
      if (!currentEnabled.has(t)) {
        results.push({ field: `availability.${t}`, action: dryRun ? "skipped" : "updated", local: true, remote: false });
        anyChange = true;
      } else {
        results.push({ field: `availability.${t}`, action: "unchanged", local: true, remote: true });
      }
    }
    for (const t of currentEnabled) {
      if (!targetSet.has(t)) {
        results.push({ field: `availability.${t}`, action: dryRun ? "skipped" : "updated", local: false, remote: true });
        anyChange = true;
      }
    }
    if (anyChange && !dryRun) {
      try {
        await ascAvailabilityUpdate(appId, territories, false, false);
      } catch (err) {
        for (const r of results) {
          if (r.action === "updated") {
            r.action = "failed";
            r.message = err instanceof Error ? err.message : "Unknown error";
          }
        }
      }
    }
    return results;
  } catch (err) {
    return [{ field: "availability", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
  }
}

async function syncAgeRating(appId: string, local: Record<string, unknown> | undefined, dryRun: boolean): Promise<SyncItemResult[]> {
  if (!local || Object.keys(local).length === 0) return [];
  try {
    const current = await ascAgeRatingGet(appId);
    const changed: Record<string, unknown> = {};
    const results: SyncItemResult[] = [];
    for (const [field, localValue] of Object.entries(local)) {
      const remoteValue = (current as unknown as Record<string, unknown>)[field];
      if (remoteValue === localValue) {
        results.push({ field: `ageRating.${field}`, action: "unchanged", local: localValue, remote: remoteValue });
      } else {
        changed[field] = localValue;
        results.push({ field: `ageRating.${field}`, action: dryRun ? "skipped" : "updated", local: localValue, remote: remoteValue });
      }
    }
    if (Object.keys(changed).length > 0 && !dryRun) {
      try {
        await ascAgeRatingUpdate(appId, changed as AgeRatingUpdate, false);
      } catch (err) {
        for (const r of results) {
          if (r.action === "updated") {
            r.action = "failed";
            r.message = err instanceof Error ? err.message : "Unknown error";
          }
        }
      }
    }
    return results;
  } catch (err) {
    return [{ field: "ageRating", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
  }
}

async function syncReview(
  appId: string,
  version: string,
  local: {
    signInRequired?: boolean;
    contactFirstName?: string;
    contactLastName?: string;
    contactPhone?: string;
    contactEmail?: string;
    notes?: string;
  } | undefined,
  credentials: { username?: string; password?: string },
  dryRun: boolean
): Promise<SyncItemResult[]> {
  if (!local && credentials.username === undefined && credentials.password === undefined) return [];
  try {
    const current = await ascReviewGet(appId, version);
    const results: SyncItemResult[] = [];
    const changed: Record<string, unknown> = {};

    const staticFields: Array<[string, unknown]> = [
      ["contactFirstName", local?.contactFirstName],
      ["contactLastName", local?.contactLastName],
      ["contactPhone", local?.contactPhone],
      ["contactEmail", local?.contactEmail],
      ["notes", local?.notes],
      ...(local?.signInRequired !== undefined ? [["demoAccountRequired", local.signInRequired] as [string, unknown]] : []),
    ];
    for (const [field, localValue] of staticFields) {
      if (localValue === undefined) continue;
      const remoteValue = (current as unknown as Record<string, unknown>)[field];
      if (remoteValue === localValue) {
        results.push({ field: `review.${field}`, action: "unchanged", local: localValue, remote: remoteValue });
      } else {
        changed[field] = localValue;
        results.push({ field: `review.${field}`, action: dryRun ? "skipped" : "updated", local: localValue, remote: remoteValue });
      }
    }

    if (credentials.username !== undefined) {
      const unchanged = current.demoAccountName === credentials.username;
      changed.demoAccountName = credentials.username;
      results.push({
        field: "review.demoAccountName",
        action: unchanged ? "unchanged" : dryRun ? "skipped" : "updated",
      });
      if (unchanged) delete changed.demoAccountName;
    }
    if (credentials.password !== undefined) {
      // Password value is never compared or displayed — always (re)applied if provided.
      changed.demoAccountPassword = credentials.password;
      results.push({ field: "review.demoAccountPassword", action: dryRun ? "skipped" : "updated" });
    }

    if (Object.keys(changed).length > 0 && !dryRun) {
      try {
        await ascReviewUpdate(appId, version, changed, false);
      } catch (err) {
        for (const r of results) {
          if (r.action === "updated") {
            r.action = "failed";
            r.message = err instanceof Error ? err.message : "Unknown error";
          }
        }
      }
    }
    return results;
  } catch (err) {
    return [{ field: "review", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
  }
}

async function syncPricing(appId: string, pricingType: "FREE" | undefined, dryRun: boolean): Promise<SyncItemResult[]> {
  if (pricingType !== "FREE") return [];
  try {
    const current = await ascPricingGet(appId);
    if (current.isFree === true) {
      return [{ field: "pricing.type", action: "unchanged", local: "FREE", remote: "FREE" }];
    }
    if (dryRun) {
      return [{ field: "pricing.type", action: "skipped", local: "FREE", remote: current.isFree }];
    }
    try {
      await ascPricingSetFree(appId, "USA", false);
      return [{ field: "pricing.type", action: "updated", local: "FREE", remote: current.isFree }];
    } catch (err) {
      return [{ field: "pricing.type", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
    }
  } catch (err) {
    return [{ field: "pricing", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
  }
}

async function syncContentRights(
  appId: string,
  declaration: ContentRightsDeclaration | undefined,
  dryRun: boolean
): Promise<SyncItemResult[]> {
  if (!declaration) return [];
  try {
    const current = await ascContentRightsGet(appId);
    if (current.contentRightsDeclaration === declaration) {
      return [{ field: "contentRights.declaration", action: "unchanged", local: declaration, remote: current.contentRightsDeclaration }];
    }
    if (dryRun) {
      return [{ field: "contentRights.declaration", action: "skipped", local: declaration, remote: current.contentRightsDeclaration }];
    }
    try {
      await ascContentRightsUpdate(appId, declaration, false);
      return [{ field: "contentRights.declaration", action: "updated", local: declaration, remote: current.contentRightsDeclaration }];
    } catch (err) {
      return [{ field: "contentRights.declaration", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
    }
  } catch (err) {
    return [{ field: "contentRights", action: "failed", message: err instanceof Error ? err.message : "Unknown error" }];
  }
}

/**
 * Syncs the App Store version's own attributes (copyright, releaseType,
 * earliestReleaseDate) plus a format check on the version string itself.
 * The format check never blocks the rest of the sync (an already-existing,
 * loosely-formatted version is a pre-existing-data problem, not something
 * this sync can safely rewrite) — it's surfaced so it isn't missed, and
 * asc_release_preflight is what actually blocks submission on it.
 */
async function syncVersion(
  appId: string,
  versionString: string,
  current: VersionSummary,
  local: { copyright?: string; releaseType?: ReleaseType; earliestReleaseDate?: string },
  dryRun: boolean
): Promise<SyncItemResult[]> {
  const results: SyncItemResult[] = [];

  results.push(
    isValidVersion(versionString)
      ? { field: "version.format", action: "unchanged", message: "Major.Minor.Patch" }
      : {
          field: "version.format",
          action: "failed",
          message: `"${versionString}" is not in Major.Minor.Patch format (e.g. 1.0.0). Not auto-corrected — fix the source.`,
        }
  );

  const fieldsToCheck = (["copyright", "releaseType", "earliestReleaseDate"] as const).filter(
    (f) => local[f] !== undefined
  );
  if (fieldsToCheck.length === 0) return results;

  const changed: Record<string, unknown> = {};
  for (const field of fieldsToCheck) {
    const localValue = local[field];
    const remoteValue = current[field];
    if (remoteValue === localValue) {
      results.push({ field: `version.${field}`, action: "unchanged", local: localValue, remote: remoteValue });
    } else {
      changed[field] = localValue;
      results.push({ field: `version.${field}`, action: dryRun ? "skipped" : "updated", local: localValue, remote: remoteValue });
    }
  }

  if (Object.keys(changed).length === 0 || dryRun) return results;

  try {
    await ascVersionUpdate(appId, versionString, changed, false);
  } catch (err) {
    for (const r of results) {
      if (r.action === "updated") {
        r.action = "failed";
        r.message = err instanceof Error ? err.message : "Unknown error";
      }
    }
  }
  return results;
}

/**
 * Syncs an app repo's `.appstore/` SSOT config to App Store Connect. Diffs
 * local vs remote first — fields that already match are never re-written.
 * Each category is independent: one category failing doesn't stop the
 * others. Screenshots and App Privacy are always reported as
 * skipped/manual_required (see field messages) — the SSOT format doesn't
 * define screenshot sources, and App Privacy has no public API (see
 * asc/unsupportedByPublicApi.ts).
 */
export async function ascReleaseSync(
  projectRoot: string,
  version: string,
  dryRun = false,
  /** Injectable for tests only — real callers always use the default file-backed loader. */
  globalDefaults?: GlobalDefaults
): Promise<ReleaseSyncResult> {
  const { config: appConfig, locales } = await loadReleaseConfig(projectRoot);
  const defaults = globalDefaults ?? (await loadGlobalDefaults());
  const config = applyGlobalDefaults(appConfig, defaults);
  const appId = config.app.bundleId;

  const currentVersion = await resolveVersion(appId, version); // fail fast with a clear error if the version doesn't exist yet

  const versionResults = await syncVersion(
    appId,
    version,
    currentVersion,
    {
      ...(config.release?.copyright !== undefined && { copyright: config.release.copyright }),
      ...(config.release?.type !== undefined && { releaseType: config.release.type }),
      ...(config.release?.earliestReleaseDate !== undefined && { earliestReleaseDate: config.release.earliestReleaseDate }),
    },
    dryRun
  );

  const appInfoResults = (
    await Promise.all(
      Object.entries(locales).map(([locale, content]) =>
        syncAppInfoForLocale(
          appId,
          locale,
          { name: content.name, subtitle: content.subtitle, privacyPolicyUrl: config.metadata?.privacyPolicyUrl },
          dryRun
        )
      )
    )
  ).flat();

  const metadataResults = (
    await Promise.all(
      Object.entries(locales).map(([locale, content]) =>
        syncMetadataForLocale(
          appId,
          version,
          locale,
          {
            description: content.description,
            keywords: content.keywords,
            promotionalText: content.promotionalText,
            whatsNew: content.whatsNew,
            supportUrl: config.metadata?.supportUrl,
            marketingUrl: config.metadata?.marketingUrl,
          },
          dryRun
        )
      )
    )
  ).flat();

  const availabilityResults = await syncAvailability(appId, config.availability?.territories, dryRun);
  const ageRatingResults = await syncAgeRating(appId, config.ageRating, dryRun);
  const credentials = resolveReviewCredentials(config);
  const reviewResults = await syncReview(
    appId,
    version,
    config.review
      ? {
          ...(config.review.signInRequired !== undefined && { signInRequired: config.review.signInRequired }),
          ...(config.review.contactFirstName !== undefined && { contactFirstName: config.review.contactFirstName }),
          ...(config.review.contactLastName !== undefined && { contactLastName: config.review.contactLastName }),
          ...(config.review.contactPhone !== undefined && { contactPhone: config.review.contactPhone }),
          ...(config.review.contactEmail !== undefined && { contactEmail: config.review.contactEmail }),
          ...(config.review.notes !== undefined && { notes: config.review.notes }),
        }
      : undefined,
    credentials,
    dryRun
  );
  const pricingResults = await syncPricing(appId, config.pricing?.type, dryRun);
  const contentRightsResults = await syncContentRights(appId, config.contentRights?.declaration, dryRun);

  const screenshotsResults: SyncItemResult[] = [
    {
      field: "screenshots",
      action: "skipped",
      message:
        "Screenshot sync is not implemented — the .appstore/ SSOT format doesn't define screenshot sources yet. Use asc_screenshot_upload directly.",
    },
  ];
  const appPrivacyResults: SyncItemResult[] = [
    { field: "appPrivacy", action: "manual_required", message: APP_PRIVACY_NUTRITION_LABELS.reason },
  ];

  const results = {
    version: versionResults,
    appInfo: appInfoResults,
    metadata: metadataResults,
    availability: availabilityResults,
    ageRating: ageRatingResults,
    review: reviewResults,
    pricing: pricingResults,
    contentRights: contentRightsResults,
    screenshots: screenshotsResults,
    appPrivacy: appPrivacyResults,
  };

  return {
    app: appId,
    version,
    dryRun,
    results,
    summary: summarize(Object.values(results)),
  };
}
