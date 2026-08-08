import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { getPrimaryAppInfoId } from "../../utils/resolveAppInfo.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import type { AppleListResponse, AppleResource } from "../../asc/types.js";

/**
 * App Info Localizations (App Store Connect API 1.2+): the app-level
 * localized fields (name, subtitle, privacy policy) — distinct from
 * AppStoreVersionLocalization, which holds per-version fields like
 * description/keywords. Verified against
 * developer.apple.com/documentation/appstoreconnectapi/appinfolocalization.
 */

interface AppleAppInfoLocalizationAttributes {
  locale: string;
  name?: string;
  subtitle?: string;
  privacyPolicyUrl?: string;
  privacyPolicyText?: string;
  privacyChoicesUrl?: string;
}

export interface AppInfoLocalization {
  id: string;
  locale: string;
  name?: string;
  subtitle?: string;
  privacyPolicyUrl?: string;
  privacyPolicyText?: string;
  privacyChoicesUrl?: string;
}

function toLocalization(resource: AppleResource<AppleAppInfoLocalizationAttributes>): AppInfoLocalization {
  const a = resource.attributes;
  return {
    id: resource.id,
    locale: a.locale,
    ...(a.name !== undefined && { name: a.name }),
    ...(a.subtitle !== undefined && { subtitle: a.subtitle }),
    ...(a.privacyPolicyUrl !== undefined && { privacyPolicyUrl: a.privacyPolicyUrl }),
    ...(a.privacyPolicyText !== undefined && { privacyPolicyText: a.privacyPolicyText }),
    ...(a.privacyChoicesUrl !== undefined && { privacyChoicesUrl: a.privacyChoicesUrl }),
  };
}

export async function ascAppInfoLocalizationsList(appIdentifier: string): Promise<AppInfoLocalization[]> {
  const app = await resolveApp(appIdentifier);
  const appInfoId = await getPrimaryAppInfoId(app.id);
  const response = await asc.get<AppleListResponse<AppleAppInfoLocalizationAttributes>>(
    `/v1/appInfos/${appInfoId}/appInfoLocalizations?limit=50`
  );
  return response.data.map(toLocalization);
}

export async function ascAppInfoLocalizationGet(
  appIdentifier: string,
  locale: string
): Promise<AppInfoLocalization> {
  const localizations = await ascAppInfoLocalizationsList(appIdentifier);
  const match = localizations.find((l) => l.locale === locale);
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" has no App Info localization for locale "${locale}". Known locales: ${
        localizations.map((l) => l.locale).join(", ") || "(none)"
      }`
    );
  }
  return match;
}

export interface AppInfoLocalizationFields {
  name?: string;
  subtitle?: string;
  privacyPolicyUrl?: string;
  privacyPolicyText?: string;
  privacyChoicesUrl?: string;
}

export async function ascAppInfoLocalizationCreate(
  appIdentifier: string,
  locale: string,
  fields: AppInfoLocalizationFields = {},
  dryRun = false
): Promise<AppInfoLocalization | DryRunResult> {
  if (dryRun) {
    return buildDryRunResult("asc_app_info_localization_create", {}, { locale, ...fields });
  }

  const app = await resolveApp(appIdentifier);
  const appInfoId = await getPrimaryAppInfoId(app.id);
  const response = await asc.post<{ data: AppleResource<AppleAppInfoLocalizationAttributes> }>(
    "/v1/appInfoLocalizations",
    {
      data: {
        type: "appInfoLocalizations",
        attributes: { locale, ...fields },
        relationships: { appInfo: { data: { type: "appInfos", id: appInfoId } } },
      },
    }
  );
  return toLocalization(response.data);
}

export async function ascAppInfoLocalizationUpdate(
  appIdentifier: string,
  locale: string,
  fields: AppInfoLocalizationFields,
  dryRun = false
): Promise<AppInfoLocalization | DryRunResult> {
  const target = await ascAppInfoLocalizationGet(appIdentifier, locale);

  if (dryRun) {
    return buildDryRunResult(
      "asc_app_info_localization_update",
      target as unknown as Record<string, unknown>,
      fields as Record<string, unknown>
    );
  }

  const response = await asc.patch<{ data: AppleResource<AppleAppInfoLocalizationAttributes> }>(
    `/v1/appInfoLocalizations/${target.id}`,
    { data: { type: "appInfoLocalizations", id: target.id, attributes: fields } }
  );
  return toLocalization(response.data);
}
