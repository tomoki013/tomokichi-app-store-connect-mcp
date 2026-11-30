import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// src/reviewKnowledge/paths.ts and dist/reviewKnowledge/paths.js sit at the
// same depth under the package root, so "../../" resolves correctly from
// either the source or the built copy. ASC_REVIEW_KNOWLEDGE_DIR overrides
// this — used by tests so they never write into this repo's real
// review-knowledge/ directory.
function reviewKnowledgeRoot(): string {
  const override = process.env.ASC_REVIEW_KNOWLEDGE_DIR?.trim();
  if (override) return resolve(override);
  const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
  return resolve(packageRoot, "review-knowledge");
}

export function checklistsDir(): string {
  return resolve(reviewKnowledgeRoot(), "checklists");
}

export function incidentsDir(): string {
  return resolve(reviewKnowledgeRoot(), "incidents");
}

export function guidelinesDir(): string {
  return resolve(reviewKnowledgeRoot(), "guidelines");
}
