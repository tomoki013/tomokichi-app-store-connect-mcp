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
