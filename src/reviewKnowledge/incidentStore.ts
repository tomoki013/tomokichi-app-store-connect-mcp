import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { resolve } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { assertSafePathSegment } from "../utils/projectPath.js";
import { incidentsDir, guidelinesDir } from "./paths.js";

export interface IncidentInput {
  app: string;
  /** YYYY-MM-DD */
  date: string;
  guideline: string;
  type: string;
  summary: string;
  appleRequested: string[];
  resolutionStatus: "pending" | "resolved";
  /** Existing review-knowledge rule ids this incident maps to. Never auto-generated. */
  derivedRuleIds: string[];
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "");
}

export function incidentIdFor(input: Pick<IncidentInput, "app" | "date" | "guideline">): string {
  return `${input.date}-${slugify(input.app)}-guideline-${input.guideline}`;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export interface RecordIncidentResult {
  created: boolean;
  id: string;
  path?: string;
  reason?: string;
}

/**
 * Records a new App Review incident as YAML under
 * review-knowledge/incidents/, and links it from the corresponding
 * review-knowledge/guidelines/<guideline>.yaml (creating a skeleton if the
 * guideline hasn't been seen before). Idempotent on id collision — refuses
 * to overwrite an existing incident rather than silently duplicating it
 * (see the Rule dedup principle: incidents and rules are separate, and a
 * repeat of the same app+date+guideline should be corrected by hand, not
 * papered over).
 *
 * This tool never invents new rule YAML files — `derivedRuleIds` must
 * reference rules that already exist in review-knowledge/checklists/, or be
 * left empty until a human/agent authors the rule as a follow-up.
 */
export async function recordIncident(input: IncidentInput): Promise<RecordIncidentResult> {
  assertSafePathSegment(input.guideline, "guideline id");
  const id = incidentIdFor(input);
  assertSafePathSegment(id, "incident id");

  const path = resolve(incidentsDir(), `${id}.yaml`);
  if (await exists(path)) {
    return {
      created: false,
      id,
      reason:
        "An incident with this id is already recorded (same app/date/guideline). " +
        "Edit the existing incident file directly instead of creating a duplicate.",
    };
  }

  const doc = {
    id,
    app: input.app,
    date: input.date,
    guideline: input.guideline,
    type: input.type,
    summary: input.summary,
    apple_requested: input.appleRequested,
    resolution: { status: input.resolutionStatus },
    derived_rules: input.derivedRuleIds,
  };

  await mkdir(incidentsDir(), { recursive: true });
  await writeFile(path, stringifyYaml(doc), "utf8");
  await appendIncidentToGuideline(input.guideline, id);

  return { created: true, id, path };
}

interface GuidelineDoc {
  id: string;
  title?: string;
  summary?: string;
  apple_url?: string;
  incidents?: string[];
}

async function appendIncidentToGuideline(guideline: string, incidentId: string): Promise<void> {
  await mkdir(guidelinesDir(), { recursive: true });
  const path = resolve(guidelinesDir(), `${guideline}.yaml`);

  let doc: GuidelineDoc;
  if (await exists(path)) {
    doc = parseYaml(await readFile(path, "utf8")) as GuidelineDoc;
  } else {
    doc = { id: guideline, title: "TBD — fill in from Apple's guideline text", incidents: [] };
  }

  doc.incidents = [...new Set([...(doc.incidents ?? []), incidentId])];
  await writeFile(path, stringifyYaml(doc), "utf8");
}
