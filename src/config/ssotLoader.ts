import { readFile, readdir } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { resolveProjectPath, assertSafePathSegment } from "../utils/projectPath.js";
import { ssotSchema, type SsotConfig } from "./ssotSchema.js";

const LOCALE_FIELD_FILES = {
  name: "name.txt",
  subtitle: "subtitle.txt",
  description: "description.txt",
  keywords: "keywords.txt",
  promotionalText: "promotional_text.txt",
  whatsNew: "whats_new.txt",
} as const;

export interface LocaleContent {
  name?: string;
  subtitle?: string;
  description?: string;
  keywords?: string;
  promotionalText?: string;
  whatsNew?: string;
}

export interface ReleaseConfig {
  config: SsotConfig;
  locales: Record<string, LocaleContent>;
}

async function readLocaleFile(appstoreDir: string, locale: string, fileName: string): Promise<string | undefined> {
  try {
    const path = resolveProjectPath(appstoreDir, locale, fileName);
    const content = await readFile(path, "utf8");
    return content.trim();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

async function loadLocale(appstoreDir: string, locale: string): Promise<LocaleContent> {
  const entries = await Promise.all(
    Object.entries(LOCALE_FIELD_FILES).map(async ([field, fileName]) => {
      const value = await readLocaleFile(appstoreDir, locale, fileName);
      return [field, value] as const;
    })
  );
  const content: LocaleContent = {};
  for (const [field, value] of entries) {
    if (value !== undefined) {
      (content as Record<string, string>)[field] = value;
    }
  }
  return content;
}

/**
 * Loads `<projectRoot>/.appstore/appstore.yml` plus every `<locale>/*.txt`
 * beneath it. All filesystem access is confined to that directory via
 * resolveProjectPath/assertSafePathSegment — this is the only place this
 * server reads files outside of its own repo, so path handling here is
 * deliberately paranoid (see utils/projectPath.ts).
 */
export async function loadReleaseConfig(projectRoot: string): Promise<ReleaseConfig> {
  const appstoreDir = resolveProjectPath(projectRoot, ".appstore");
  const configPath = resolveProjectPath(appstoreDir, "appstore.yml");

  let raw: string;
  try {
    raw = await readFile(configPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `No .appstore/appstore.yml found under "${projectRoot}". Create one to use SSOT-based sync (see README).`
      );
    }
    throw err;
  }

  const parsed = ssotSchema.safeParse(parseYaml(raw));
  if (!parsed.success) {
    throw new Error(`Invalid .appstore/appstore.yml: ${parsed.error.message}`);
  }

  let dirEntries: string[];
  try {
    dirEntries = await readdir(appstoreDir, { withFileTypes: true }).then((entries) =>
      entries.filter((e) => e.isDirectory()).map((e) => e.name)
    );
  } catch {
    dirEntries = [];
  }

  const locales: Record<string, LocaleContent> = {};
  for (const locale of dirEntries) {
    assertSafePathSegment(locale, "locale directory name");
    locales[locale] = await loadLocale(appstoreDir, locale);
  }

  return { config: parsed.data, locales };
}

/**
 * Resolves the review demo-account credentials for a loaded config from
 * environment variables — kept separate from loadReleaseConfig's return
 * value so a resolved password is never accidentally embedded in a config
 * object that later gets JSON.stringify'd into a tool result or log line.
 */
export function resolveReviewCredentials(config: SsotConfig): { username?: string; password?: string } {
  const usernameEnv = config.review?.usernameEnv;
  const passwordEnv = config.review?.passwordEnv;
  return {
    ...(usernameEnv && process.env[usernameEnv] !== undefined && { username: process.env[usernameEnv] }),
    ...(passwordEnv && process.env[passwordEnv] !== undefined && { password: process.env[passwordEnv] }),
  };
}
