import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { getPrimaryAppInfoId } from "../../utils/resolveAppInfo.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import type { AppleResource } from "../../asc/types.js";

/**
 * Age Rating Declarations (App Store Connect API 1.2+, extended through
 * 4.6.1, which added sharedLocation and datingAndRelationships). Verified
 * field-by-field against Apple's OpenAPI specification and
 * developer.apple.com/documentation/appstoreconnectapi/ageratingdeclaration
 * — including that INFREQUENT_OR_MILD/FREQUENT_OR_INTENSE are deprecated in
 * favor of INFREQUENT/FREQUENT, and that ageRatingOverride is deprecated in
 * favor of ageRatingOverrideV2. Reached via GET /v1/appInfos/{id}/ageRatingDeclaration,
 * PATCH /v1/ageRatingDeclarations/{id} (no create endpoint — it's provisioned
 * automatically with the app's appInfo).
 */

const CONTENT_LEVEL_VALUES = ["NONE", "INFREQUENT", "FREQUENT"] as const;
export type ContentLevel = (typeof CONTENT_LEVEL_VALUES)[number];

export const AGE_RATING_CONTENT_FIELDS = [
  "alcoholTobaccoOrDrugUseOrReferences",
  "contests",
  "gamblingSimulated",
  "gunsOrOtherWeapons",
  "medicalOrTreatmentInformation",
  "profanityOrCrudeHumor",
  "sexualContentGraphicAndNudity",
  "sexualContentOrNudity",
  "horrorOrFearThemes",
  "matureOrSuggestiveThemes",
  "violenceCartoonOrFantasy",
  "violenceRealisticProlongedGraphicOrSadistic",
  "violenceRealistic",
] as const;

export const AGE_RATING_BOOLEAN_FIELDS = [
  "advertising",
  "datingAndRelationships",
  "gambling",
  "healthOrWellnessTopics",
  "lootBox",
  "messagingAndChat",
  "parentalControls",
  "ageAssurance",
  "sharedLocation",
  "socialMedia",
  "socialMediaAgeRestricted",
  "unrestrictedWebAccess",
  "userGeneratedContent",
] as const;

/**
 * Every question App Store Connect requires an answer to. The remaining
 * attributes (kidsAgeBand, the overrides, gracRatingClassificationNumber,
 * developerAgeRatingInfoUrl) are optional or conditional and may stay null.
 */
export const AGE_RATING_REQUIRED_FIELDS = [...AGE_RATING_CONTENT_FIELDS, ...AGE_RATING_BOOLEAN_FIELDS] as const;

export const KIDS_AGE_BAND_VALUES = ["FIVE_AND_UNDER", "SIX_TO_EIGHT", "NINE_TO_ELEVEN"] as const;
export const AGE_RATING_OVERRIDE_V2_VALUES = [
  "NONE",
  "NINE_PLUS",
  "THIRTEEN_PLUS",
  "SIXTEEN_PLUS",
  "EIGHTEEN_PLUS",
  "UNRATED",
] as const;
export const KOREA_AGE_RATING_OVERRIDE_VALUES = ["NONE", "ALL", "TWELVE_PLUS", "FIFTEEN_PLUS", "NINETEEN_PLUS"] as const;

type ContentFieldName = (typeof AGE_RATING_CONTENT_FIELDS)[number];
type BooleanFieldName = (typeof AGE_RATING_BOOLEAN_FIELDS)[number];

export interface AgeRatingDeclaration
  extends Partial<Record<ContentFieldName, ContentLevel | null>>,
    Partial<Record<BooleanFieldName, boolean | null>> {
  id: string;
  kidsAgeBand?: (typeof KIDS_AGE_BAND_VALUES)[number] | null;
  ageRatingOverrideV2?: (typeof AGE_RATING_OVERRIDE_V2_VALUES)[number];
  koreaAgeRatingOverride?: (typeof KOREA_AGE_RATING_OVERRIDE_VALUES)[number];
  developerAgeRatingInfoUrl?: string;
}

function toDeclaration(resource: AppleResource<Record<string, unknown>>): AgeRatingDeclaration {
  return { id: resource.id, ...resource.attributes } as AgeRatingDeclaration;
}

/** Required questions with no answer yet. Apple returns null for these; `false` and "NONE" are answers. */
export function findUnansweredAgeRatingFields(declaration: AgeRatingDeclaration): string[] {
  return AGE_RATING_REQUIRED_FIELDS.filter((name) => declaration[name] == null);
}

export async function ascAgeRatingGet(appIdentifier: string): Promise<AgeRatingDeclaration> {
  const app = await resolveApp(appIdentifier);
  const appInfoId = await getPrimaryAppInfoId(app.id);
  const response = await asc.get<{ data: AppleResource<Record<string, unknown>> }>(
    `/v1/appInfos/${appInfoId}/ageRatingDeclaration`
  );
  return toDeclaration(response.data);
}

export type AgeRatingUpdate = Partial<Record<ContentFieldName, ContentLevel>> &
  Partial<Record<BooleanFieldName, boolean>> & {
    kidsAgeBand?: (typeof KIDS_AGE_BAND_VALUES)[number] | null;
    ageRatingOverrideV2?: (typeof AGE_RATING_OVERRIDE_V2_VALUES)[number];
    koreaAgeRatingOverride?: (typeof KOREA_AGE_RATING_OVERRIDE_VALUES)[number];
    developerAgeRatingInfoUrl?: string;
  };

export async function ascAgeRatingUpdate(
  appIdentifier: string,
  fields: AgeRatingUpdate,
  dryRun = false
): Promise<AgeRatingDeclaration | DryRunResult> {
  const current = await ascAgeRatingGet(appIdentifier);

  if (dryRun) {
    return buildDryRunResult(
      "asc_age_rating_update",
      current as unknown as Record<string, unknown>,
      fields as Record<string, unknown>
    );
  }

  const response = await asc.patch<{ data: AppleResource<Record<string, unknown>> }>(
    `/v1/ageRatingDeclarations/${current.id}`,
    { data: { type: "ageRatingDeclarations", id: current.id, attributes: fields } }
  );
  return toDeclaration(response.data);
}
