import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { Rule } from "./types.js";
import { checklistsDir } from "./paths.js";

const sourceSchema = z.object({
  type: z.enum(["apple_documentation", "rejection_incident", "tomokichi_policy"]),
  incident_ids: z.array(z.string()).optional(),
  app: z.string().optional(),
  date: z.string().optional(),
});

const verificationSchema = z.object({
  type: z.enum(["user_confirmation", "api_delegate"]),
  api_check: z.string().optional(),
  answerable: z.boolean().optional(),
  question: z.string().optional(),
});

const ruleSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  guideline: z.string().optional(),
  severity: z.enum(["required", "warning"]).default("required"),
  applies_when: z.record(z.string(), z.boolean()).optional(),
  verification: verificationSchema,
  source: sourceSchema,
});

const ruleFileSchema = z.object({
  rules: z.array(ruleSchema),
});

function toRule(raw: z.infer<typeof ruleSchema>): Rule {
  return {
    id: raw.id,
    title: raw.title,
    category: raw.category,
    ...(raw.guideline !== undefined && { guideline: raw.guideline }),
    severity: raw.severity,
    appliesWhen: raw.applies_when ?? {},
    verification: {
      type: raw.verification.type,
      ...(raw.verification.api_check !== undefined && { apiCheck: raw.verification.api_check }),
      ...(raw.verification.answerable !== undefined && { answerable: raw.verification.answerable }),
      ...(raw.verification.question !== undefined && { question: raw.verification.question }),
    },
    source: {
      type: raw.source.type,
      ...(raw.source.incident_ids !== undefined && { incidentIds: raw.source.incident_ids }),
      ...(raw.source.app !== undefined && { app: raw.source.app }),
      ...(raw.source.date !== undefined && { date: raw.source.date }),
    },
  };
}

/**
 * Loads every rule from review-knowledge/checklists/*.yaml. Throws (rather
 * than silently skipping) on a malformed file or a duplicate rule id across
 * files — this is the server's own knowledge base, so a bad edit should
 * fail loudly, not degrade the preflight silently.
 */
export async function loadRules(): Promise<Rule[]> {
  const dir = checklistsDir();
  const entries = await readdir(dir);
  const files = entries.filter((f) => f.endsWith(".yaml") || f.endsWith(".yml")).sort();

  const rules: Rule[] = [];
  const seen = new Map<string, string>();

  for (const file of files) {
    const raw = await readFile(resolve(dir, file), "utf8");
    let parsed: z.infer<typeof ruleFileSchema>;
    try {
      parsed = ruleFileSchema.parse(parseYaml(raw));
    } catch (err) {
      throw new Error(
        `Failed to parse review-knowledge checklist "${file}": ${err instanceof Error ? err.message : String(err)}`
      );
    }
    for (const r of parsed.rules) {
      const existing = seen.get(r.id);
      if (existing) {
        throw new Error(`Duplicate review-knowledge rule id "${r.id}" in "${file}" (already defined in "${existing}").`);
      }
      seen.set(r.id, file);
      rules.push(toRule(r));
    }
  }

  return rules;
}
