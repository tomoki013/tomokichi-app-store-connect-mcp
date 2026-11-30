import { recordIncident, type IncidentInput, type RecordIncidentResult } from "../../reviewKnowledge/incidentStore.js";

export interface ReviewIncidentRecordInput {
  app: string;
  /** YYYY-MM-DD, defaults to today. */
  date?: string;
  guideline: string;
  type: string;
  summary: string;
  appleRequested?: string[];
  resolutionStatus?: "pending" | "resolved";
  derivedRuleIds?: string[];
}

function todayIso(): string {
  const iso = new Date().toISOString().slice(0, 10);
  return iso;
}

export async function ascReviewIncidentRecord(input: ReviewIncidentRecordInput): Promise<RecordIncidentResult> {
  const payload: IncidentInput = {
    app: input.app,
    date: input.date ?? todayIso(),
    guideline: input.guideline,
    type: input.type,
    summary: input.summary,
    appleRequested: input.appleRequested ?? [],
    resolutionStatus: input.resolutionStatus ?? "pending",
    derivedRuleIds: input.derivedRuleIds ?? [],
  };
  return recordIncident(payload);
}
