import { asc } from "../../asc/client.js";
import { AppStoreConnectError } from "../../asc/errors.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { buildDryRunResult, type DryRunResult } from "../../utils/dryRun.js";
import type { AppleResource } from "../../asc/types.js";

/**
 * App Store Review Details (App Store Connect API 1.2+): the reviewer-only
 * contact info, demo account, and notes attached to a version. Verified
 * against developer.apple.com/documentation/appstoreconnectapi
 * (AppStoreReviewDetail, type "appStoreReviewDetails"; GET is reached via
 * /v1/appStoreVersions/{id}/appStoreReviewDetail).
 */

interface AppleReviewDetailAttributes {
  contactFirstName?: string;
  contactLastName?: string;
  contactPhone?: string;
  contactEmail?: string;
  demoAccountName?: string;
  demoAccountPassword?: string;
  demoAccountRequired?: boolean;
  notes?: string;
}

/**
 * The read-facing shape. demoAccountPassword is intentionally never included
 * here — not even redacted-but-present — so a GET response can never leak it,
 * regardless of what Apple's API returns internally.
 */
export interface ReviewDetail {
  id: string;
  contactFirstName?: string;
  contactLastName?: string;
  contactPhone?: string;
  contactEmail?: string;
  demoAccountRequired?: boolean;
  demoAccountName?: string;
  demoAccountConfigured: boolean;
  notes?: string;
}

function toReviewDetail(resource: AppleResource<AppleReviewDetailAttributes>): ReviewDetail {
  const a = resource.attributes;
  return {
    id: resource.id,
    ...(a.contactFirstName !== undefined && { contactFirstName: a.contactFirstName }),
    ...(a.contactLastName !== undefined && { contactLastName: a.contactLastName }),
    ...(a.contactPhone !== undefined && { contactPhone: a.contactPhone }),
    ...(a.contactEmail !== undefined && { contactEmail: a.contactEmail }),
    ...(a.demoAccountRequired !== undefined && { demoAccountRequired: a.demoAccountRequired }),
    ...(a.demoAccountName !== undefined && { demoAccountName: a.demoAccountName }),
    demoAccountConfigured: Boolean(a.demoAccountName || a.demoAccountPassword),
    ...(a.notes !== undefined && { notes: a.notes }),
  };
}

async function getOrCreateReviewDetailId(versionId: string): Promise<string> {
  try {
    const response = await asc.get<{ data: AppleResource<AppleReviewDetailAttributes> }>(
      `/v1/appStoreVersions/${versionId}/appStoreReviewDetail`
    );
    return response.data.id;
  } catch (err) {
    if (err instanceof AppStoreConnectError && err.status === 404) {
      const created = await asc.post<{ data: AppleResource<AppleReviewDetailAttributes> }>(
        "/v1/appStoreReviewDetails",
        {
          data: {
            type: "appStoreReviewDetails",
            relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: versionId } } },
          },
        }
      );
      return created.data.id;
    }
    throw err;
  }
}

export async function ascReviewGet(appIdentifier: string, versionString: string): Promise<ReviewDetail> {
  const version = await resolveVersion(appIdentifier, versionString);
  const id = await getOrCreateReviewDetailId(version.id);
  const response = await asc.get<{ data: AppleResource<AppleReviewDetailAttributes> }>(
    `/v1/appStoreReviewDetails/${id}`
  );
  return toReviewDetail(response.data);
}

export interface ReviewDetailUpdate {
  contactFirstName?: string;
  contactLastName?: string;
  contactPhone?: string;
  contactEmail?: string;
  demoAccountRequired?: boolean;
  demoAccountName?: string;
  demoAccountPassword?: string;
  notes?: string;
}

/** Never place raw password values in a dryRun diff — only whether it changes. */
function sanitizeForDryRun(fields: ReviewDetailUpdate): Record<string, unknown> {
  const { demoAccountPassword, ...rest } = fields;
  return {
    ...rest,
    ...(demoAccountPassword !== undefined && { demoAccountPassword: "(new value provided)" }),
  };
}

export async function ascReviewUpdate(
  appIdentifier: string,
  versionString: string,
  fields: ReviewDetailUpdate,
  dryRun = false
): Promise<ReviewDetail | DryRunResult> {
  const current = await ascReviewGet(appIdentifier, versionString);

  if (dryRun) {
    const currentForDiff: Record<string, unknown> = { ...current };
    delete currentForDiff.demoAccountConfigured;
    if (fields.demoAccountPassword !== undefined) {
      currentForDiff.demoAccountPassword = current.demoAccountConfigured
        ? "(configured)"
        : "(not configured)";
    }
    return buildDryRunResult("asc_review_update", currentForDiff, sanitizeForDryRun(fields));
  }

  const response = await asc.patch<{ data: AppleResource<AppleReviewDetailAttributes> }>(
    `/v1/appStoreReviewDetails/${current.id}`,
    { data: { type: "appStoreReviewDetails", id: current.id, attributes: fields } }
  );
  return toReviewDetail(response.data);
}
