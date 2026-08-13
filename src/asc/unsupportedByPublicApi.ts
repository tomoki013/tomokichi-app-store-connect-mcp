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
