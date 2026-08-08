export interface FieldDiff {
  field: string;
  old: unknown;
  new: unknown;
}

export interface DryRunResult {
  dryRun: true;
  action: string;
  changes: FieldDiff[];
}

/**
 * Builds a uniform "would change" preview for Write tools that support
 * dryRun. Only fields that actually differ from the current value are
 * included, so a dry run of a no-op update returns an empty changes list.
 */
export function buildDryRunResult(
  action: string,
  current: Record<string, unknown>,
  proposed: Record<string, unknown>
): DryRunResult {
  const changes: FieldDiff[] = [];
  for (const [field, newValue] of Object.entries(proposed)) {
    if (newValue === undefined) continue;
    const oldValue = current[field];
    if (oldValue !== newValue) {
      changes.push({ field, old: oldValue, new: newValue });
    }
  }
  return { dryRun: true, action, changes };
}
