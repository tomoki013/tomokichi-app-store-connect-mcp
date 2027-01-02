import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { ascAppInfoLocalizationGet } from "../appInfo/service.js";
import { ascMetadataGet } from "../metadata/service.js";
import { ascScreenshotSetsList } from "../screenshots/service.js";
import { ascReviewGet } from "../review/service.js";
import { ascAgeRatingGet, findUnansweredAgeRatingFields } from "../ageRating/service.js";
import { ascPricingGet } from "../pricing/service.js";
import { ascAvailabilityGet } from "../availability/service.js";
import { ascContentRightsGet } from "../contentRights/service.js";
import { ascSubmissionStatus } from "../submissions/service.js";
import { APP_COMPLIANCE, APP_PRIVACY_NUTRITION_LABELS } from "../../asc/unsupportedByPublicApi.js";
import { isValidVersion } from "../../utils/version.js";

export type PreflightStatus = "pass" | "fail" | "warning" | "manual_required";

export interface PreflightCheck {
  name: string;
  status: PreflightStatus;
  message?: string;
}

export interface PreflightResult {
  ready: boolean;
  app: string;
  version: string;
  checks: PreflightCheck[];
}

async function check(name: string, run: () => Promise<PreflightCheck>): Promise<PreflightCheck> {
  try {
    return await run();
  } catch (err) {
    return { name, status: "fail", message: err instanceof Error ? err.message : "Unknown error" };
  }
}

/**
 * Runs a comprehensive readiness check before submitting a version for App
 * Review. This is read-only — it never modifies App Store Connect. See
 * asc_submit_for_review, which runs this internally and refuses to proceed
 * if any check is "fail".
 */
export async function ascReleasePreflight(
  appIdentifier: string,
  versionString: string,
  locale = "en-US"
): Promise<PreflightResult> {
  const checks: PreflightCheck[] = [];

  const appCheck = await check("app", async () => {
    await resolveApp(appIdentifier);
    return { name: "app", status: "pass" };
  });
  checks.push(appCheck);
  if (appCheck.status !== "pass") {
    return { ready: false, app: appIdentifier, version: versionString, checks };
  }

  const app = await resolveApp(appIdentifier);

  const versionCheck = await check("version", async () => {
    await resolveVersion(appIdentifier, versionString);
    return { name: "version", status: "pass" };
  });
  checks.push(versionCheck);
  if (versionCheck.status !== "pass") {
    return { ready: false, app: app.id, version: versionString, checks };
  }

  const version = await resolveVersion(appIdentifier, versionString);

  checks.push(
    await check("buildSelected", async () => {
      const response = await asc.get<{ data?: { id: string } | null }>(
        `/v1/appStoreVersions/${version.id}/relationships/build`
      );
      if (!response.data?.id) {
        return { name: "buildSelected", status: "fail", message: "No build is attached to this version." };
      }
      return { name: "buildSelected", status: "pass" };
    })
  );

  checks.push(
    await check("buildProcessing", async () => {
      const response = await asc.get<{ data?: { id: string } | null }>(
        `/v1/appStoreVersions/${version.id}/relationships/build`
      );
      const buildId = response.data?.id;
      if (!buildId) {
        return { name: "buildProcessing", status: "fail", message: "No build attached — cannot check processing state." };
      }
      const build = await asc.get<{ data: { attributes: { processingState: string } } }>(`/v1/builds/${buildId}`);
      const state = build.data.attributes.processingState;
      if (state === "VALID") return { name: "buildProcessing", status: "pass" };
      return { name: "buildProcessing", status: "fail", message: `Build processing state is ${state}, not VALID.` };
    })
  );

  checks.push(
    await check("versionFormat", async () => {
      if (!isValidVersion(versionString)) {
        return {
          name: "versionFormat",
          status: "fail",
          message: `Version "${versionString}" is not in Major.Minor.Patch format (e.g. 1.0.0).`,
        };
      }
      return { name: "versionFormat", status: "pass" };
    })
  );

  checks.push(
    await check("versionConsistency", async () => {
      const buildRel = await asc.get<{ data?: { id: string } | null }>(
        `/v1/appStoreVersions/${version.id}/relationships/build`
      );
      const buildId = buildRel.data?.id;
      if (!buildId) {
        return { name: "versionConsistency", status: "fail", message: "No build attached — cannot verify version consistency." };
      }
      const buildResp = await asc.get<{
        data: { relationships?: { preReleaseVersion?: { data?: { id: string } | null } } };
        included?: Array<{ type: string; id: string; attributes: { version: string } }>;
      }>(`/v1/builds/${buildId}?include=preReleaseVersion`);
      const preReleaseId = buildResp.data.relationships?.preReleaseVersion?.data?.id;
      const preRelease = buildResp.included?.find((r) => r.type === "preReleaseVersions" && r.id === preReleaseId);
      const buildVersion = preRelease?.attributes.version;
      if (buildVersion && buildVersion !== version.versionString) {
        return {
          name: "versionConsistency",
          status: "fail",
          message: `VERSION_MISMATCH — App Store Connect version is "${version.versionString}" but the selected build's marketing version is "${buildVersion}".`,
        };
      }
      return { name: "versionConsistency", status: "pass" };
    })
  );

  checks.push(
    await check("appName", async () => {
      const info = await ascAppInfoLocalizationGet(appIdentifier, locale);
      return info.name
        ? { name: "appName", status: "pass" }
        : { name: "appName", status: "fail", message: `No app name set for locale "${locale}".` };
    })
  );

  checks.push(
    await check("subtitle", async () => {
      const info = await ascAppInfoLocalizationGet(appIdentifier, locale);
      return { name: "subtitle", status: info.subtitle ? "pass" : "warning", ...(!info.subtitle && { message: "No subtitle set (optional, but recommended)." }) };
    })
  );

  checks.push(
    await check("privacyPolicyUrl", async () => {
      const info = await ascAppInfoLocalizationGet(appIdentifier, locale);
      return info.privacyPolicyUrl
        ? { name: "privacyPolicyUrl", status: "pass" }
        : { name: "privacyPolicyUrl", status: "fail", message: `No privacy policy URL set for locale "${locale}".` };
    })
  );

  checks.push(
    await check("description", async () => {
      const [meta] = await ascMetadataGet(appIdentifier, versionString, locale);
      return meta?.description
        ? { name: "description", status: "pass" }
        : { name: "description", status: "fail", message: `No description set for locale "${locale}".` };
    })
  );

  checks.push(
    await check("keywords", async () => {
      const [meta] = await ascMetadataGet(appIdentifier, versionString, locale);
      return { name: "keywords", status: meta?.keywords ? "pass" : "warning", ...(!meta?.keywords && { message: "No keywords set (optional, but recommended for discoverability)." }) };
    })
  );

  checks.push(
    await check("supportUrl", async () => {
      const [meta] = await ascMetadataGet(appIdentifier, versionString, locale);
      return meta?.supportUrl
        ? { name: "supportUrl", status: "pass" }
        : { name: "supportUrl", status: "fail", message: `No support URL set for locale "${locale}".` };
    })
  );

  checks.push(
    await check("screenshots", async () => {
      const sets = await ascScreenshotSetsList(appIdentifier, versionString, locale);
      const hasAny = sets.some((s) => s.screenshots.length > 0);
      return hasAny
        ? { name: "screenshots", status: "pass" }
        : { name: "screenshots", status: "fail", message: `No screenshots uploaded for locale "${locale}".` };
    })
  );

  checks.push(
    await check("reviewContact", async () => {
      const review = await ascReviewGet(appIdentifier, versionString);
      const complete = Boolean(
        review.contactFirstName && review.contactLastName && review.contactPhone && review.contactEmail
      );
      return complete
        ? { name: "reviewContact", status: "pass" }
        : { name: "reviewContact", status: "fail", message: "Review contact name/phone/email is incomplete." };
    })
  );

  checks.push(
    await check("demoAccount", async () => {
      const review = await ascReviewGet(appIdentifier, versionString);
      if (!review.demoAccountRequired) return { name: "demoAccount", status: "pass" };
      return review.demoAccountConfigured
        ? { name: "demoAccount", status: "pass" }
        : { name: "demoAccount", status: "fail", message: "demoAccountRequired is true but no demo account is configured." };
    })
  );

  checks.push(
    await check("ageRating", async () => {
      const unanswered = findUnansweredAgeRatingFields(await ascAgeRatingGet(appIdentifier));
      if (unanswered.length > 0) {
        return {
          name: "ageRating",
          status: "fail",
          message: `Unanswered age rating questions: ${unanswered.join(", ")}. Decide each answer, then set it with asc_age_rating_update.`,
        };
      }
      return { name: "ageRating", status: "pass" };
    })
  );

  checks.push(
    await check("pricing", async () => {
      const pricing = await ascPricingGet(appIdentifier);
      return pricing.configured
        ? { name: "pricing", status: "pass" }
        : { name: "pricing", status: "warning", message: "No price schedule configured yet." };
    })
  );

  checks.push(
    await check("availability", async () => {
      const availability = await ascAvailabilityGet(appIdentifier);
      const anyEnabled = availability.territories.some((t) => t.available);
      return availability.configured && anyEnabled
        ? { name: "availability", status: "pass" }
        : { name: "availability", status: "warning", message: "No territories are configured/enabled yet." };
    })
  );

  checks.push(
    await check("contentRights", async () => {
      const rights = await ascContentRightsGet(appIdentifier);
      return rights.contentRightsDeclaration
        ? { name: "contentRights", status: "pass" }
        : { name: "contentRights", status: "warning", message: "No content rights declaration set yet." };
    })
  );

  checks.push(
    await check("exportCompliance", async () => {
      const buildRel = await asc.get<{ data?: { id: string } | null }>(
        `/v1/appStoreVersions/${version.id}/relationships/build`
      );
      const buildId = buildRel.data?.id;
      if (!buildId) {
        return { name: "exportCompliance", status: "manual_required", message: "No build attached yet." };
      }
      try {
        const build = await asc.get<{ data: { attributes: { usesNonExemptEncryption?: boolean } } }>(
          `/v1/builds/${buildId}?fields[builds]=usesNonExemptEncryption`
        );
        const value = build.data.attributes.usesNonExemptEncryption;
        if (value === undefined) {
          return {
            name: "exportCompliance",
            status: "manual_required",
            message: "Not set on the build yet. Use asc_build_export_compliance_update to set it directly.",
          };
        }
        return { name: "exportCompliance", status: "pass", message: `usesNonExemptEncryption: ${value}` };
      } catch {
        return { name: "exportCompliance", status: "manual_required", message: "Could not be detected from the API." };
      }
    })
  );

  checks.push({
    name: "privacyQuestionnaire",
    status: "manual_required",
    message: APP_PRIVACY_NUTRITION_LABELS.reason,
  });

  checks.push({ name: "appCompliance", status: "manual_required", message: APP_COMPLIANCE.reason });

  checks.push(
    await check("submissionState", async () => {
      const status = await ascSubmissionStatus(appIdentifier, versionString);
      if (status.submittedForReview) {
        return { name: "submissionState", status: "warning", message: `Already submitted: ${status.appStoreState}.` };
      }
      return { name: "submissionState", status: "pass", message: status.appStoreState };
    })
  );

  const ready = checks.every((c) => c.status === "pass");
  return { ready, app: app.id, version: version.versionString, checks };
}

export function summarizePreflightForHuman(result: PreflightResult): string {
  return result.checks
    .map((c) => {
      const mark = c.status === "pass" ? "✓" : c.status === "warning" ? "⚠" : c.status === "manual_required" ? "◇" : "✗";
      return `${mark} ${c.name}${c.message ? ` — ${c.message}` : ""}`;
    })
    .join("\n");
}

