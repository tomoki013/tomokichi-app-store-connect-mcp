/** Strict Major.Minor.Patch — no leading zeros, no "v" prefix, no pre-release/build suffixes. */
export const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const DEFAULT_INITIAL_VERSION = "1.0.0";

export function isValidVersion(version: string): boolean {
  return VERSION_PATTERN.test(version);
}

/**
 * Throws on anything that isn't strict Major.Minor.Patch. Never rewrites the
 * input (e.g. "1.0" is never coerced to "1.0.0") — an auto-correction would
 * silently paper over a real mismatch between the project, the build, and
 * App Store Connect. The caller must fix the input at its source.
 */
export function assertValidVersion(version: string): void {
  if (!isValidVersion(version)) {
    throw new Error(`Invalid marketing version: "${version}"\n\nExpected Major.Minor.Patch format.\nExample: 1.0.0`);
  }
}

export type VersionBumpType = "major" | "minor" | "patch";

/** Pure semver-style bump. Throws via assertValidVersion if `version` isn't Major.Minor.Patch. */
export function incrementVersion(version: string, type: VersionBumpType): string {
  assertValidVersion(version);
  const [major, minor, patch] = version.split(".").map(Number) as [number, number, number];
  switch (type) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
  }
}
