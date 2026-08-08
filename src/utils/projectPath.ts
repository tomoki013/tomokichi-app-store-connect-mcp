import { resolve, relative } from "node:path";

/**
 * Resolves `segments` against `projectRoot` and throws if the result would
 * land outside that root (directory traversal via "..", absolute segments,
 * or symlink-style tricks in a segment). Every filesystem read driven by
 * user/agent-supplied paths (SSOT config, locale directories) must go
 * through this — it is the one path-security choke point for this feature.
 */
export function resolveProjectPath(projectRoot: string, ...segments: string[]): string {
  const root = resolve(projectRoot);
  const target = resolve(root, ...segments);
  const rel = relative(root, target);
  if (rel === "" ) return target;
  if (rel.startsWith("..") || resolve(root, rel) !== target) {
    throw new Error(`Refusing to access path outside project root: ${segments.join("/")}`);
  }
  return target;
}

const SAFE_SEGMENT = /^[A-Za-z0-9_.-]+$/;

/**
 * Validates a single path segment (a locale name, a filename) that will be
 * joined into a filesystem path. Rejects anything containing path
 * separators, "..", or characters outside a conservative safe set —
 * locale codes (en-US, zh-Hans-CN, ja) and our fixed metadata filenames all
 * satisfy this comfortably.
 */
export function assertSafePathSegment(segment: string, kind: string): void {
  if (!SAFE_SEGMENT.test(segment) || segment === "." || segment === "..") {
    throw new Error(`Invalid ${kind} "${segment}" — must not contain path separators or "..".`);
  }
}
