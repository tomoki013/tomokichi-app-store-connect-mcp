import type { RouteHandler } from "./mockAsc.js";
import { AGE_RATING_BOOLEAN_FIELDS, AGE_RATING_CONTENT_FIELDS } from "../../src/tools/ageRating/service.js";

/** Every required question answered; optional attributes null, as Apple returns them. */
export const ANSWERED_AGE_RATING: Record<string, unknown> = {
  ...Object.fromEntries(AGE_RATING_CONTENT_FIELDS.map((name) => [name, "NONE"])),
  ...Object.fromEntries(AGE_RATING_BOOLEAN_FIELDS.map((name) => [name, false])),
  kidsAgeBand: null,
  ageRatingOverrideV2: null,
  koreaAgeRatingOverride: null,
  gracRatingClassificationNumber: null,
  developerAgeRatingInfoUrl: null,
};

export const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
export const VERSION = { id: "v1", attributes: { versionString: "1.0.0", platform: "IOS", appStoreState: "PREPARE_FOR_SUBMISSION", createdDate: "2026-01-01" } };

/** Full "everything ready" mock endpoint set for asc_release_preflight / asc_submit_for_review tests. */
export function buildHappyPathHandlers(
  options: {
    description?: string;
    hasScreenshots?: boolean;
    buildMarketingVersion?: string;
    ageRating?: Record<string, unknown>;
  } = {}
): RouteHandler[] {
  const description = options.description ?? "A great app.";
  const hasScreenshots = options.hasScreenshots ?? true;
  const buildMarketingVersion = options.buildMarketingVersion ?? VERSION.attributes.versionString;

  return [
    (url) =>
      url.includes("/v1/builds/build1?include=preReleaseVersion")
        ? {
            status: 200,
            body: {
              data: { relationships: { preReleaseVersion: { data: { id: "prv1" } } } },
              included: [{ type: "preReleaseVersions", id: "prv1", attributes: { version: buildMarketingVersion } }],
            },
          }
        : undefined,
    (url) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined),
    (url) => (url.includes("/appStoreVersions?limit") ? { status: 200, body: { data: [VERSION] } } : undefined),
    (url) =>
      url === `https://api.appstoreconnect.apple.com/v1/appStoreVersions/${VERSION.id}`
        ? { status: 200, body: { data: VERSION } }
        : undefined,
    (url) =>
      url.includes(`/appStoreVersions/${VERSION.id}/relationships/build`)
        ? { status: 200, body: { data: { id: "build1" } } }
        : undefined,
    (url) =>
      url === "https://api.appstoreconnect.apple.com/v1/builds/build1"
        ? { status: 200, body: { data: { attributes: { processingState: "VALID" } } } }
        : undefined,
    (url) =>
      url.includes("/v1/builds/build1?fields")
        ? { status: 200, body: { data: { attributes: { usesNonExemptEncryption: false } } } }
        : undefined,
    (url) => (url.includes("/v1/apps/111/appInfos") ? { status: 200, body: { data: [{ id: "info1" }] } } : undefined),
    (url) =>
      url.includes("/appInfos/info1/appInfoLocalizations")
        ? {
            status: 200,
            body: {
              data: [
                {
                  id: "loc1",
                  attributes: { locale: "en-US", name: "TestApp", subtitle: "A subtitle", privacyPolicyUrl: "https://example.com/privacy" },
                },
              ],
            },
          }
        : undefined,
    (url) =>
      url.includes(`/appStoreVersions/${VERSION.id}/appStoreVersionLocalizations`)
        ? {
            status: 200,
            body: {
              data: [
                { id: "vloc1", attributes: { locale: "en-US", description, keywords: "fun,app", supportUrl: "https://example.com/support" } },
              ],
            },
          }
        : undefined,
    (url) =>
      url.includes(`/appStoreVersionLocalizations/vloc1/appScreenshotSets`)
        ? { status: 200, body: { data: hasScreenshots ? [{ id: "set1", attributes: { screenshotDisplayType: "APP_IPHONE_67" } }] : [] } }
        : undefined,
    (url) =>
      url.includes("/appScreenshotSets/set1/appScreenshots")
        ? { status: 200, body: { data: [{ id: "shot1", attributes: { fileName: "a.png", fileSize: 100 } }] } }
        : undefined,
    (url) =>
      url.includes(`/appStoreVersions/${VERSION.id}/appStoreReviewDetail`)
        ? { status: 200, body: { data: reviewDetail() } }
        : undefined,
    (url) => (url.includes("/appStoreReviewDetails/rd1") ? { status: 200, body: { data: reviewDetail() } } : undefined),
    (url) =>
      url.includes("/appInfos/info1/ageRatingDeclaration")
        ? { status: 200, body: { data: { id: "age1", attributes: { ...ANSWERED_AGE_RATING, ...options.ageRating } } } }
        : undefined,
    (url) => (url.includes("/relationships/appPriceSchedule") ? { status: 200, body: { data: null } } : undefined),
    (url) => (url.includes("/relationships/appAvailabilityV2") ? { status: 200, body: { data: null } } : undefined),
    (url) =>
      url === "https://api.appstoreconnect.apple.com/v1/apps/111"
        ? { status: 200, body: { data: { attributes: { contentRightsDeclaration: "DOES_NOT_USE_THIRD_PARTY_CONTENT" } } } }
        : undefined,
  ];
}

function reviewDetail() {
  return {
    id: "rd1",
    attributes: {
      contactFirstName: "Ada",
      contactLastName: "Lovelace",
      contactPhone: "+1-555-0100",
      contactEmail: "ada@example.com",
      demoAccountRequired: false,
    },
  };
}
