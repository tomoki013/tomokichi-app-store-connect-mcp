import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { globalDefaultsSchema, type GlobalDefaults } from "./globalDefaultsSchema.js";

/**
 * Same directory convention as the `.p8` private key
 * (`ASC_PRIVATE_KEY_PATH`, see src/auth/config.ts): a fixed, non-repo,
 * user-level location, overridable via env var for tests/alternate setups.
 */
export function globalDefaultsPath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.ASC_GLOBAL_DEFAULTS_PATH?.trim();
  return override && override.length > 0 ? override : join(homedir(), ".config", "appstore-connect-mcp", "defaults.yml");
}

/**
 * Loads the optional user-level defaults file. Missing file → `{}` (this
 * layer is entirely opt-in; every field is optional even when present) so a
 * developer who hasn't set one up yet sees no behavior change.
 */
export async function loadGlobalDefaults(path: string = globalDefaultsPath()): Promise<GlobalDefaults> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }

  const parsed = globalDefaultsSchema.safeParse(parseYaml(raw));
  if (!parsed.success) {
    throw new Error(`Invalid global defaults file at "${path}": ${parsed.error.message}`);
  }
  return parsed.data;
}
