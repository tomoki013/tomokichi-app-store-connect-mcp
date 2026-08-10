import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { confirmDestructiveAction } from "../../security/confirm.js";
import { ascReleasePreflight, summarizePreflightForHuman } from "../releasePreflight/service.js";
import type { AppleResource, AppleVersionAttributes, ReviewStatus } from "../../asc/types.js";

const SUBMITTED_STATES = new Set([
  "WAITING_FOR_REVIEW",
  "IN_REVIEW",
  "PENDING_DEVELOPER_RELEASE",
  "PROCESSING_FOR_APP_STORE",
  "REJECTED",
  "READY_FOR_SALE",
]);

export async function ascSubmissionStatus(
  appIdentifier: string,
  versionString: string
): Promise<ReviewStatus> {
  const version = await resolveVersion(appIdentifier, versionString);
  const response = await asc.get<{ data: AppleResource<AppleVersionAttributes> }>(
    `/v1/appStoreVersions/${version.id}`
  );
  const state = response.data.attributes.appStoreState;
  return {
    versionString: response.data.attributes.versionString,
    appStoreState: state,
    submittedForReview: SUBMITTED_STATES.has(state),
  };
}

export interface SubmitForReviewResult {
  submitted: boolean;
  reason?: string;
  preflightSummary?: string;
}

interface ReviewSubmissionAttributes {
  state: string;
  platform?: string;
}

/**
 * Finds an existing, still-open (not COMPLETE/CANCELING) ReviewSubmission for
 * this app so repeated submit attempts don't pile up duplicate submissions,
 * or creates a new one.
 */
async function getOrCreateOpenReviewSubmission(appId: string): Promise<string> {
  const existing = await asc.get<{ data: Array<AppleResource<ReviewSubmissionAttributes>> }>(
    `/v1/apps/${appId}/reviewSubmissions?filter[state]=READY_FOR_REVIEW&limit=1`
  );
  const open = existing.data[0];
  if (open) return open.id;

  const created = await asc.post<{ data: AppleResource<ReviewSubmissionAttributes> }>(
    "/v1/reviewSubmissions",
    {
      data: {
        type: "reviewSubmissions",
        relationships: { app: { data: { type: "apps", id: appId } } },
      },
    }
  );
  return created.data.id;
}

/**
 * Submits an App Store version for review, using the current ReviewSubmission
 * API (App Store Connect API 1.7+ — reviewSubmissions/reviewSubmissionItems;
 * the older appStoreVersionSubmissions endpoint this used previously is
 * superseded). Verified against
 * developer.apple.com/documentation/appstoreconnectapi/review-submissions.
 *
 * This is the highest-risk write this server performs. It:
 *   1. Always runs asc_release_preflight first and refuses to proceed if any
 *      check is "fail".
 *   2. ALWAYS requires an explicit, interactive macOS confirmation dialog,
 *      showing the preflight summary, before doing anything. An agent
 *      invoking this tool can never cause a submission on its own — only a
 *      human clicking "Submit" can.
 */
export async function ascSubmitForReview(
  appIdentifier: string,
  versionString: string,
  /** Injectable for tests only — real callers always use the default, which shows a real macOS dialog. */
  confirmFn: typeof confirmDestructiveAction = confirmDestructiveAction
): Promise<SubmitForReviewResult> {
  const app = await resolveApp(appIdentifier);
  const version = await resolveVersion(appIdentifier, versionString);

  const preflight = await ascReleasePreflight(appIdentifier, versionString);
  const preflightSummary = summarizePreflightForHuman(preflight);

  const hardFails = preflight.checks.filter((c) => c.status === "fail");
  if (hardFails.length > 0) {
    return {
      submitted: false,
      reason: `Preflight failed (${hardFails.map((c) => c.name).join(", ")}). Run asc_release_preflight for details.`,
      preflightSummary,
    };
  }

  const dialogMessage = [
    `Submit ${app.name} to App Review?`,
    "",
    `Version ${version.versionString}`,
    `Bundle ID: ${app.bundleId}`,
    "",
    preflightSummary,
  ].join("\n");

  const confirmed = await confirmFn(dialogMessage);
  if (!confirmed) {
    return { submitted: false, reason: "User cancelled the confirmation dialog.", preflightSummary };
  }

  const reviewSubmissionId = await getOrCreateOpenReviewSubmission(app.id);

  await asc.post("/v1/reviewSubmissionItems", {
    data: {
      type: "reviewSubmissionItems",
      relationships: {
        reviewSubmission: { data: { type: "reviewSubmissions", id: reviewSubmissionId } },
        appStoreVersion: { data: { type: "appStoreVersions", id: version.id } },
      },
    },
  });

  await asc.patch(`/v1/reviewSubmissions/${reviewSubmissionId}`, {
    data: {
      type: "reviewSubmissions",
      id: reviewSubmissionId,
      attributes: { submitted: true },
    },
  });

  return { submitted: true, preflightSummary };
}

// States in which a ReviewSubmission can still be withdrawn. Verified
// against developer.apple.com/documentation/appstoreconnectapi/reviewsubmission
// (ReviewSubmission.Attributes.state) — COMPLETE/COMPLETING/CANCELING are
// excluded since there is nothing left to cancel (already done or already
// canceling).
const CANCELABLE_STATES = new Set(["READY_FOR_REVIEW", "WAITING_FOR_REVIEW", "IN_REVIEW", "UNRESOLVED_ISSUES"]);

export interface ReviewSubmissionCancelResult {
  canceled: boolean;
  reason?: string;
  reviewSubmissionId?: string;
  previousState?: string;
}

/**
 * Withdraws (cancels) the app's currently open ReviewSubmission, via
 * PATCH /v1/reviewSubmissions/{id} { attributes: { canceled: true } } — the
 * documented inverse of the `submitted: true` transition used by
 * asc_submit_for_review (ReviewSubmissionUpdateRequest.Data.Attributes has a
 * `canceled` boolean alongside `submitted`). Unlike submitting, canceling a
 * submission is fully reversible (the app can simply be re-submitted), so
 * this does not require the interactive confirmation dialog that
 * asc_submit_for_review does.
 */
export async function ascReviewSubmissionCancel(appIdentifier: string): Promise<ReviewSubmissionCancelResult> {
  const app = await resolveApp(appIdentifier);

  const list = await asc.get<{ data: Array<AppleResource<ReviewSubmissionAttributes>> }>(
    `/v1/apps/${app.id}/reviewSubmissions?limit=10`
  );
  const open = list.data.find((s) => CANCELABLE_STATES.has(s.attributes.state));
  if (!open) {
    return {
      canceled: false,
      reason: "No open review submission found to cancel (nothing in READY_FOR_REVIEW/WAITING_FOR_REVIEW/IN_REVIEW/UNRESOLVED_ISSUES).",
    };
  }

  await asc.patch(`/v1/reviewSubmissions/${open.id}`, {
    data: {
      type: "reviewSubmissions",
      id: open.id,
      attributes: { canceled: true },
    },
  });

  return { canceled: true, reviewSubmissionId: open.id, previousState: open.attributes.state };
}
