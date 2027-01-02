export type CheckStatus = "PASS" | "FAIL" | "WARN" | "NEEDS_USER_CONFIRMATION" | "N/A";

export type RuleSourceType = "apple_documentation" | "rejection_incident" | "tomokichi_policy";

export interface RuleSource {
  type: RuleSourceType;
  incidentIds?: string[];
  app?: string;
  date?: string;
}

export type RuleVerificationType = "user_confirmation" | "api_delegate";

export interface RuleVerification {
  type: RuleVerificationType;
  /** Required when type is "api_delegate" — the check `name` in PreflightResult.checks to delegate to. */
  apiCheck?: string;
  /**
   * api_delegate only: a manual_required result can be resolved by a recorded
   * answer. Set it only where no API exists, so a human check is the only
   * possible evidence. Never resolves a fail or warning.
   */
  answerable?: boolean;
  /** Required when type is "user_confirmation" — the question to surface to the user. */
  question?: string;
}

export type RuleSeverity = "required" | "warning";

export interface Rule {
  id: string;
  title: string;
  category: string;
  guideline?: string;
  severity: RuleSeverity;
  /** Flag name -> required value. Empty object means the rule always applies. */
  appliesWhen: Record<string, boolean>;
  verification: RuleVerification;
  source: RuleSource;
}

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  category: string;
  guideline?: string;
  message?: string;
  source: RuleSource;
}
