/**
 * Things that are genuinely impossible to automate through the public App
 * Store Connect API today. Do not build pseudo-implementations for these —
 * surfacing them as explicit manual/unsupported markers (used by
 * asc_release_preflight) is the correct behavior, not a gap to paper over.
 */
export const APP_PRIVACY_NUTRITION_LABELS = {
  manualRequired: true,
  reason:
    "App Privacy Nutrition Labels (data collection / tracking responses) have no documented public App Store Connect API endpoint. Set these manually in App Store Connect under App Privacy.",
} as const;

/**
 * The App Compliance page (Apps > app > General > App Compliance, added
 * 2026-11-16). Checked against Apple's OpenAPI specification 4.6.1: no path
 * or schema covers it. The one related attribute is
 * ageRatingDeclarations.gracRatingClassificationNumber (Korea), which cannot
 * say whether the number is needed. Conditions are from Apple's App Store
 * Connect Help: reference/app-information/app-and-compliance-information,
 * and manage-compliance-information/*.
 */
export const APP_COMPLIANCE = {
  manualRequired: true,
  reason: [
    "The App Compliance page has no public App Store Connect API. Check it manually in App Store Connect (app > General > App Compliance) for each case that applies:",
    "Regulated medical device: available in the EU/EEA, UK or US, and either in the Health & Fitness or Medical category or with medicalOrTreatmentInformation FREQUENT.",
    "China mainland: available there and needs an ICP filing, is a game, has book/magazine, religious or news content, offers AI-generation or synthetic services, or has features needing a Security Assessment (e.g. end-to-end encrypted messaging). Existing apps must be verified by 2027-01-31 to stay available there.",
    "Vietnam: a game available there (game license).",
    "Korea: available there and rated KR-19 by GRAC, a Casino game rated 17+, or a Games/Entertainment app with frequent simulated gambling, sexual content, alcohol/tobacco/drug or realistic violence content (GRAC number).",
    "EU Digital Services Act: available in the EU (trader status).",
  ].join(" "),
} as const;

/**
 * Verified against the App Store Connect API's public schema: neither
 * ReviewSubmissionItem nor AppStoreVersion exposes a relationship to
 * inAppPurchases/subscriptions (ReviewSubmissionItem's create relationships
 * are limited to appStoreVersion / appCustomProductPageVersion /
 * appStoreVersionExperiment(V2) / appEvent). A newly-created IAP or
 * subscription that requires its first review has no API path to be
 * attached to a review submission — it must be selected manually in the App
 * Store Connect web UI (the version page's "In-App Purchases and
 * Subscriptions" section) before submitting. asc_submit_for_review cannot
 * detect or fix this: Apple will reject the submission itself, typically
 * with an HTTP 409 whose `errors` array names the unreviewed IAP/subscription
 * (see AppStoreConnectError.errors in src/asc/errors.ts).
 */
export const IAP_REVIEW_SUBMISSION_ATTACHMENT = {
  manualRequired: true,
  reason:
    "Attaching a new (not-yet-reviewed) in-app purchase or subscription to a review submission has no public App Store Connect API — do this manually in App Store Connect on the version's page (\"In-App Purchases and Subscriptions\") before calling asc_submit_for_review.",
} as const;
