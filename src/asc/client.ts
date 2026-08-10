import { loadCredentials } from "../auth/config.js";
import { getSignedJwt } from "../auth/jwt.js";
import { AppStoreConnectError, AscNetworkError } from "./errors.js";

const BASE_URL = "https://api.appstoreconnect.apple.com";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function authHeader(): Promise<string> {
  const credentials = loadCredentials();
  const token = await getSignedJwt(credentials);
  return `Bearer ${token}`;
}

const RETRYABLE_GET_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_GET_RETRIES = 2; // up to 3 total attempts
const RETRY_BACKOFF_MS = [500, 1500];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Low-level transport, intentionally NOT exposed as an MCP tool — tools only
 * ever call the typed functions in tools/<domain>/service.ts, never this
 * directly with agent-supplied method/path/body. That keeps Claude Code from
 * ever issuing an arbitrary request against the account.
 *
 * Only GET requests are retried (on 429 / transient 5xx, with backoff) —
 * POST/PATCH/DELETE are never retried automatically, since a blind retry on
 * a write could double-create a resource if the first attempt actually
 * succeeded server-side but the response was lost.
 */
async function request<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
  const url = path.startsWith("http") ? path : `${BASE_URL}${path}`;
  const headers: Record<string, string> = {
    Authorization: await authHeader(),
    Accept: "application/json",
  };

  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let attempt = 0;
  for (;;) {
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      throw new AscNetworkError(err);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    const json = text.length > 0 ? JSON.parse(text) : undefined;

    if (!response.ok) {
      if (method === "GET" && RETRYABLE_GET_STATUSES.has(response.status) && attempt < MAX_GET_RETRIES) {
        await sleep(RETRY_BACKOFF_MS[attempt] ?? RETRY_BACKOFF_MS[RETRY_BACKOFF_MS.length - 1] ?? 1500);
        attempt++;
        continue;
      }
      throw new AppStoreConnectError(response.status, json);
    }

    return json as T;
  }
}

export const asc = {
  get: <T = unknown>(path: string): Promise<T> => request<T>("GET", path),
  post: <T = unknown>(path: string, body: unknown): Promise<T> => request<T>("POST", path, body),
  patch: <T = unknown>(path: string, body: unknown): Promise<T> => request<T>("PATCH", path, body),
  // `body` is optional because most DELETEs target a resource by path alone,
  // but relationship-linkage removals (e.g. DELETE .../relationships/betaTesters)
  // require a JSON:API body identifying which linked member(s) to remove.
  delete: (path: string, body?: unknown): Promise<void> => request<void>("DELETE", path, body).then(() => undefined),
};

/** Exposed only for unit tests exercising request construction/error parsing. */
export const __internal = { request };
