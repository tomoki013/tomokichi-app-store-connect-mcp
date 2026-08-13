import type { SsotConfig } from "./ssotSchema.js";
import type { GlobalDefaults } from "./globalDefaultsSchema.js";

/**
 * Layers a per-app SSOT config over the user-level global defaults: an
 * app-specified value always wins; an unset app value falls back to the
 * matching global default. Deliberately excludes App Privacy (never
 * defaulted globally — it depends on each app's own SDKs/data collection,
 * see CLAUDE.md "Global and App固有設定を分離する") and screenshots/IAP/age
 * rating, which have no global equivalent.
 */
export function applyGlobalDefaults(config: SsotConfig, defaults: GlobalDefaults): SsotConfig {
  return {
    ...config,
    release: {
      ...config.release,
      copyright: config.release?.copyright ?? defaults.metadata?.copyright,
      type: config.release?.type ?? defaults.release?.type,
    },
    metadata: {
      ...config.metadata,
      supportUrl: config.metadata?.supportUrl ?? defaults.metadata?.supportUrl,
      privacyPolicyUrl: config.metadata?.privacyPolicyUrl ?? defaults.metadata?.privacyPolicyUrl,
      marketingUrl: config.metadata?.marketingUrl ?? defaults.metadata?.marketingUrl,
    },
    review: {
      ...config.review,
      contactFirstName: config.review?.contactFirstName ?? defaults.review?.contactFirstName,
      contactLastName: config.review?.contactLastName ?? defaults.review?.contactLastName,
      contactEmail: config.review?.contactEmail ?? defaults.review?.contactEmail,
      contactPhone: config.review?.contactPhone ?? defaults.review?.contactPhone,
    },
  };
}
