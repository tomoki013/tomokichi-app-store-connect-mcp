import { resolveApp } from "../../utils/resolveApp.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { ascReleasePreflight } from "../releasePreflight/service.js";
import type { PreflightCheck } from "../releasePreflight/service.js";
import { loadRules } from "../../reviewKnowledge/ruleLoader.js";
import { buildAppContext, type AppReviewContextInput } from "../../reviewKnowledge/appContext.js";
import { loadAnswers, saveAnswers } from "../../reviewKnowledge/answerStore.js";
import { evaluateRules } from "../../reviewKnowledge/engine.js";
import type { CheckResult, CheckStatus } from "../../reviewKnowledge/types.js";

export interface AppReviewPreflightOptions {
  locale?: string;
  /** App-feature flags that can't be derived from the API — see AppReviewContextInput. */
  context?: AppReviewContextInput;
  /**
   * Answers to NEEDS_USER_CONFIRMATION questions, keyed by rule id. Merged
   * with, and then persisted on top of, previously-recorded answers for
   * this app+version (see src/reviewKnowledge/answerStore.ts) — an answer
   * given once is not asked again on a later call.
   */
  answers?: Record<string, string>;
}

export interface AppReviewPreflightSummary {
  pass: number;
  fail: number;
  warn: number;
  needsUserConfirmation: number;
  notApplicable: number;
}

export interface AppReviewPreflightResult {
  app: string;
  appId: string;
  version: string;
  readyForSubmission: boolean;
  summary: AppReviewPreflightSummary;
  checks: CheckResult[];
}

function summarize(checks: CheckResult[]): AppReviewPreflightSummary {
  const summary: AppReviewPreflightSummary = { pass: 0, fail: 0, warn: 0, needsUserConfirmation: 0, notApplicable: 0 };
  const key: Record<CheckStatus, keyof AppReviewPreflightSummary> = {
    PASS: "pass",
    FAIL: "fail",
    WARN: "warn",
    NEEDS_USER_CONFIRMATION: "needsUserConfirmation",
    "N/A": "notApplicable",
  };
  for (const check of checks) {
    summary[key[check.status]] += 1;
  }
  return summary;
}

/**
 * Runs the full App Review preflight: the API-driven Base Checklist
 * (asc_release_preflight, unchanged) plus the review-knowledge rule engine
 * (review-knowledge/checklists/*.yaml — new-app / accounts / purchases /
 * subscriptions / ugc / permissions / advertising / regional). Everything
 * the public API can answer is delegated to asc_release_preflight; anything
 * it can't is either auto-detected from app state (new app submission,
 * has IAP, has subscription) or returned as NEEDS_USER_CONFIRMATION.
 *
 * Read-only against App Store Connect. The only local write is persisting
 * `answers` to disk so they don't have to be re-supplied next time (see
 * src/reviewKnowledge/answerStore.ts).
 */
export async function ascAppReviewPreflight(
  appIdentifier: string,
  versionString: string,
  options: AppReviewPreflightOptions = {}
): Promise<AppReviewPreflightResult> {
  const app = await resolveApp(appIdentifier);
  const version = await resolveVersion(appIdentifier, versionString);

  const [baseResult, rules, storedAnswers] = await Promise.all([
    ascReleasePreflight(appIdentifier, versionString, options.locale ?? "en-US"),
    loadRules(),
    loadAnswers(app.id, version.versionString),
  ]);

  const apiChecks = new Map<string, PreflightCheck>(baseResult.checks.map((c) => [c.name, c]));
  const context = await buildAppContext(appIdentifier, versionString, options.context ?? {});
  const mergedAnswers = { ...storedAnswers, ...(options.answers ?? {}) };

  const checks = evaluateRules(rules, context, mergedAnswers, apiChecks);

  // Only persist answers that were actually used by a rule that applied —
  // keeps the store from accumulating stale/irrelevant entries.
  const usedAnswerIds = new Set(
    checks.filter((c) => c.status !== "N/A").map((c) => c.id)
  );
  const answersToPersist: Record<string, string> = {};
  for (const [id, value] of Object.entries(mergedAnswers)) {
    if (usedAnswerIds.has(id) && value.trim()) answersToPersist[id] = value;
  }
  await saveAnswers(app.id, version.versionString, answersToPersist);

  const summary = summarize(checks);
  const readyForSubmission = summary.fail === 0 && summary.needsUserConfirmation === 0;

  return {
    app: app.name,
    appId: app.id,
    version: version.versionString,
    readyForSubmission,
    summary,
    checks,
  };
}

export interface PendingQuestion {
  id: string;
  question: string;
}

/** The subset of checks still needing a human answer, for a confirmation-flow prompt. */
export function getPendingQuestions(result: AppReviewPreflightResult): PendingQuestion[] {
  return result.checks
    .filter((c) => c.status === "NEEDS_USER_CONFIRMATION")
    .map((c) => ({ id: c.id, question: c.message ?? c.title }));
}

const STATUS_MARK: Record<CheckStatus, string> = {
  PASS: "✓",
  FAIL: "✗",
  WARN: "!",
  NEEDS_USER_CONFIRMATION: "?",
  "N/A": "-",
};

export function summarizeAppReviewPreflightForHuman(result: AppReviewPreflightResult): string {
  const lines = [`App Review Preflight — ${result.app} ${result.version}`, ""];
  for (const status of ["FAIL", "NEEDS_USER_CONFIRMATION", "WARN", "PASS"] as CheckStatus[]) {
    const inStatus = result.checks.filter((c) => c.status === status);
    if (inStatus.length === 0) continue;
    lines.push(status);
    for (const c of inStatus) {
      lines.push(`${STATUS_MARK[status]} ${c.title}${c.message ? ` — ${c.message}` : ""}`);
    }
    lines.push("");
  }
  lines.push(`Result: ${result.readyForSubmission ? "READY FOR SUBMISSION" : "NOT READY FOR SUBMISSION"}`);
  return lines.join("\n");
}
