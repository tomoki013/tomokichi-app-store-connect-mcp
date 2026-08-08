import { asc } from "../../asc/client.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import type {
  AppleLocalizationAttributes,
  AppleListResponse,
  AppleResource,
  VersionLocalization,
} from "../../asc/types.js";

function toLocalization(resource: AppleResource<AppleLocalizationAttributes>): VersionLocalization {
  const a = resource.attributes;
  return {
    id: resource.id,
    locale: a.locale,
    ...(a.description !== undefined && { description: a.description }),
    ...(a.keywords !== undefined && { keywords: a.keywords }),
    ...(a.promotionalText !== undefined && { promotionalText: a.promotionalText }),
    ...(a.whatsNew !== undefined && { whatsNew: a.whatsNew }),
    ...(a.supportUrl !== undefined && { supportUrl: a.supportUrl }),
    ...(a.marketingUrl !== undefined && { marketingUrl: a.marketingUrl }),
  };
}

export async function ascMetadataGet(
  appIdentifier: string,
  versionString: string,
  locale?: string
): Promise<VersionLocalization[]> {
  const version = await resolveVersion(appIdentifier, versionString);
  const response = await asc.get<AppleListResponse<AppleLocalizationAttributes>>(
    `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`
  );
  const localizations = response.data.map(toLocalization);
  return locale ? localizations.filter((l) => l.locale === locale) : localizations;
}

export interface MetadataUpdate {
  description?: string;
  keywords?: string;
  promotionalText?: string;
  whatsNew?: string;
  supportUrl?: string;
  marketingUrl?: string;
}

/**
 * Creates a new localization for a version, e.g. adding Japanese (ja) to a
 * version that previously only had en-US. Fails with an Apple API error if
 * the locale already exists — use ascMetadataUpdate for existing locales.
 */
export async function ascMetadataCreateLocale(
  appIdentifier: string,
  versionString: string,
  locale: string,
  fields: MetadataUpdate = {},
  dryRun = false
): Promise<VersionLocalization | DryRunResult> {
  if (dryRun) {
    return buildDryRunResult("asc_metadata_create_locale", {}, { locale, ...fields });
  }

  const version = await resolveVersion(appIdentifier, versionString);
  const response = await asc.post<{ data: AppleResource<AppleLocalizationAttributes> }>(
    "/v1/appStoreVersionLocalizations",
    {
      data: {
        type: "appStoreVersionLocalizations",
        attributes: { locale, ...fields },
        relationships: {
          appStoreVersion: { data: { type: "appStoreVersions", id: version.id } },
        },
      },
    }
  );
  return toLocalization(response.data);
}

export async function ascMetadataUpdate(
  appIdentifier: string,
  versionString: string,
  locale: string,
  fields: MetadataUpdate,
  dryRun = false
): Promise<VersionLocalization | DryRunResult> {
  const localizations = await ascMetadataGet(appIdentifier, versionString, locale);
  const target = localizations[0];
  if (!target) {
    throw new Error(
      `App "${appIdentifier}" version "${versionString}" has no localization for locale "${locale}". ` +
        "(There is no metadata-locale-create tool yet — add the locale in App Store Connect first.)"
    );
  }

  if (dryRun) {
    return buildDryRunResult(
      "asc_metadata_update",
      target as unknown as Record<string, unknown>,
      fields as Record<string, unknown>
    );
  }

  const response = await asc.patch<{ data: AppleResource<AppleLocalizationAttributes> }>(
    `/v1/appStoreVersionLocalizations/${target.id}`,
    {
      data: { type: "appStoreVersionLocalizations", id: target.id, attributes: fields },
    }
  );
  return toLocalization(response.data);
}
