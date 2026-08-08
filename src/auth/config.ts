import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { existsSync } from "node:fs";

export interface AscCredentials {
  keyId: string;
  issuerId: string;
  privateKeyPath: string;
}

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return `${homedir()}${path.slice(1)}`;
  return path;
}

/**
 * Loads a `.env` file from the project root into process.env, if present.
 * Uses Node's built-in loader (no dotenv dependency). Values already set in
 * the environment are not overwritten.
 */
export function loadDotEnvIfPresent(path = ".env"): void {
  if (!existsSync(path)) return;
  process.loadEnvFile(path);
}

/**
 * Reads and validates App Store Connect Team API Key credentials from the
 * environment: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY_PATH. Does not read
 * or return the private key contents — callers use readPrivateKey() for that,
 * only when actually signing a JWT.
 */
export function loadCredentials(env: NodeJS.ProcessEnv = process.env): AscCredentials {
  const keyId = env.ASC_KEY_ID?.trim();
  const issuerId = env.ASC_ISSUER_ID?.trim();
  const rawPath = env.ASC_PRIVATE_KEY_PATH?.trim();

  const missing: string[] = [];
  if (!keyId) missing.push("ASC_KEY_ID");
  if (!issuerId) missing.push("ASC_ISSUER_ID");
  if (!rawPath) missing.push("ASC_PRIVATE_KEY_PATH");

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. ` +
        "Set these to your App Store Connect Team API Key details (see README)."
    );
  }

  return {
    keyId: keyId as string,
    issuerId: issuerId as string,
    privateKeyPath: expandHome(rawPath as string),
  };
}

/**
 * Reads the .p8 private key file referenced by ASC_PRIVATE_KEY_PATH. Never
 * logs the path's contents. Throws a sanitized error (no key material, and
 * no raw filesystem error text that might embed it) if the file is missing
 * or unreadable.
 */
export async function readPrivateKey(credentials: AscCredentials): Promise<string> {
  try {
    const info = await stat(credentials.privateKeyPath);
    if (!info.isFile()) {
      throw new Error("not a file");
    }
    return await readFile(credentials.privateKeyPath, "utf8");
  } catch {
    throw new Error(
      `Could not read private key file at ASC_PRIVATE_KEY_PATH="${credentials.privateKeyPath}". ` +
        "Verify the path exists and is readable (see README)."
    );
  }
}
