import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// Persisted preflight-question answers, so a Preflight Session's answers
// don't have to be re-supplied on every call. Keyed by app id + version,
// stored outside any git working tree (same convention as credentials —
// see src/auth/config.ts). ASC_STATE_DIR overrides the base directory —
// used by tests so they never touch a real user's home directory.
function storeDir(): string {
  const base = process.env.ASC_STATE_DIR?.trim() || join(homedir(), ".config", "appstore-connect-mcp");
  return join(base, "review-answers");
}

function keyFor(appId: string, versionString: string): string {
  return `${appId}__${versionString}`.replace(/[^A-Za-z0-9_.-]/g, "_");
}

export async function loadAnswers(appId: string, versionString: string): Promise<Record<string, string>> {
  try {
    const raw = await readFile(join(storeDir(), `${keyFor(appId, versionString)}.json`), "utf8");
    return JSON.parse(raw) as Record<string, string>;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

export async function saveAnswers(
  appId: string,
  versionString: string,
  answers: Record<string, string>
): Promise<void> {
  const dir = storeDir();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${keyFor(appId, versionString)}.json`), JSON.stringify(answers, null, 2));
}
