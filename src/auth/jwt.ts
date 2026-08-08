import { SignJWT, importPKCS8 } from "jose";
import type { AscCredentials } from "./config.js";
import { readPrivateKey } from "./config.js";

const TOKEN_TTL_SECONDS = 5 * 60;
const REFRESH_MARGIN_SECONDS = 30;
const AUDIENCE = "appstoreconnect-v1";

interface CachedToken {
  token: string;
  expiresAtEpochSeconds: number;
}

const tokenCache = new Map<string, CachedToken>();

/**
 * Validates that the given PEM text is usable as an ES256 (P-256) private key.
 * Throws with a sanitized message (no key material) if it is not.
 */
export async function validatePrivateKeyPem(pem: string): Promise<void> {
  try {
    await importPKCS8(pem, "ES256");
  } catch {
    throw new Error(
      "The private key file is not a valid PKCS#8 EC (ES256/P-256) private key."
    );
  }
}

/**
 * Returns a cached Team API Key JWT for the given credentials if it still has
 * enough lifetime left, otherwise reads the private key, signs, and caches a
 * fresh one. Never logs the token, the key material, or the Authorization
 * header this token will end up in.
 */
export async function getSignedJwt(credentials: AscCredentials): Promise<string> {
  const cacheKey = `${credentials.issuerId}:${credentials.keyId}`;
  const now = Math.floor(Date.now() / 1000);
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAtEpochSeconds - now > REFRESH_MARGIN_SECONDS) {
    return cached.token;
  }

  const pem = await readPrivateKey(credentials);
  const key = await importPKCS8(pem, "ES256");

  const iat = now;
  const exp = now + TOKEN_TTL_SECONDS;

  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: credentials.keyId, typ: "JWT" })
    .setIssuer(credentials.issuerId)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .setAudience(AUDIENCE)
    .sign(key);

  tokenCache.set(cacheKey, { token, expiresAtEpochSeconds: exp });
  return token;
}

export function clearJwtCache(): void {
  tokenCache.clear();
}
