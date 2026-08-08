export interface AppleResource<Attrs> {
  id: string;
  attributes: Attrs;
}

export interface AppleListResponse<Attrs> {
  data: Array<AppleResource<Attrs>>;
}

export interface AppleSingleResponse<Attrs> {
  data: AppleResource<Attrs>;
}

// -- Apps -------------------------------------------------------------------

export interface AppleAppAttributes {
  name: string;
  bundleId: string;
  sku: string;
  primaryLocale: string;
}

export interface AppSummary {
  id: string;
  name: string;
  bundleId: string;
  sku: string;
  primaryLocale: string;
}

// -- Builds -------------------------------------------------------------------

export interface AppleBuildAttributes {
  version: string;
  uploadedDate: string;
  processingState: string;
  expired: boolean;
}

export interface BuildSummary {
  id: string;
  version: string;
  uploadedDate: string;
  processingState: string;
  expired: boolean;
}

// -- App Store Versions -------------------------------------------------------

export interface AppleVersionAttributes {
  versionString: string;
  platform: string;
  appStoreState: string;
  createdDate: string;
  copyright?: string;
  releaseType?: string;
  earliestReleaseDate?: string;
}

export interface VersionSummary {
  id: string;
  versionString: string;
  platform: string;
  appStoreState: string;
  createdDate: string;
  copyright?: string;
  releaseType?: string;
  earliestReleaseDate?: string;
}

export type Platform = "IOS" | "MAC_OS" | "TV_OS" | "VISION_OS";

// -- Metadata / Localizations --------------------------------------------------

export interface AppleLocalizationAttributes {
  locale: string;
  description?: string;
  keywords?: string;
  promotionalText?: string;
  whatsNew?: string;
  supportUrl?: string;
  marketingUrl?: string;
}

export interface VersionLocalization {
  id: string;
  locale: string;
  description?: string;
  keywords?: string;
  promotionalText?: string;
  whatsNew?: string;
  supportUrl?: string;
  marketingUrl?: string;
}

// -- TestFlight -----------------------------------------------------------------

export interface AppleBetaGroupAttributes {
  name: string;
  isInternalGroup: boolean;
  publicLinkEnabled: boolean;
  publicLinkLimit?: number;
}

export interface BetaGroupSummary {
  id: string;
  name: string;
  isInternalGroup: boolean;
  publicLinkEnabled: boolean;
}

export interface AppleBetaBuildLocalizationAttributes {
  locale: string;
  whatsNew?: string;
}

export interface BetaBuildLocalizationSummary {
  id: string;
  locale: string;
  whatsNew?: string;
}

// -- Submissions ------------------------------------------------------------

export interface ReviewStatus {
  versionString: string;
  appStoreState: string;
  submittedForReview: boolean;
}
