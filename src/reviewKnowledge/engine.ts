import type { PreflightCheck, PreflightStatus } from "../tools/releasePreflight/service.js";
import type { CheckResult, CheckStatus, Rule } from "./types.js";

const API_STATUS_MAP: Record<PreflightStatus, CheckStatus> = {
  pass: "PASS",
  fail: "FAIL",
  warning: "WARN",
  manual_required: "NEEDS_USER_CONFIRMATION",
};

function appliesTo(rule: Rule, context: Record<string, boolean>): boolean {
  for (const [key, expected] of Object.entries(rule.appliesWhen)) {
    if ((context[key] ?? false) !== expected) return false;
  }
  return true;
}

export function evaluateRule(
  rule: Rule,
  context: Record<string, boolean>,
  answers: Record<string, string>,
  apiChecks: Map<string, PreflightCheck>
): CheckResult {
  const base = {
    id: rule.id,
    title: rule.title,
    category: rule.category,
    source: rule.source,
    ...(rule.guideline !== undefined && { guideline: rule.guideline }),
  };

  if (!appliesTo(rule, context)) {
    return { ...base, status: "N/A" };
  }

  const answer = answers[rule.id]?.trim();

  if (rule.verification.type === "api_delegate") {
    const delegated = rule.verification.apiCheck ? apiChecks.get(rule.verification.apiCheck) : undefined;
    if (!delegated) {
      return {
        ...base,
        status: "NEEDS_USER_CONFIRMATION",
        message: `No matching asc_release_preflight check found for "${rule.verification.apiCheck ?? "(unset)"}".`,
      };
    }
    if (delegated.status === "manual_required" && rule.verification.answerable && answer) {
      return { ...base, status: "PASS", message: answer };
    }
    return {
      ...base,
      status: API_STATUS_MAP[delegated.status],
      ...(delegated.message !== undefined && { message: delegated.message }),
    };
  }

  // user_confirmation
  if (answer) {
    return { ...base, status: "PASS", message: answer };
  }
  return {
    ...base,
    status: "NEEDS_USER_CONFIRMATION",
    ...(rule.verification.question !== undefined && { message: rule.verification.question }),
  };
}

export function evaluateRules(
  rules: Rule[],
  context: Record<string, boolean>,
  answers: Record<string, string>,
  apiChecks: Map<string, PreflightCheck>
): CheckResult[] {
  return rules.map((rule) => evaluateRule(rule, context, answers, apiChecks));
}
