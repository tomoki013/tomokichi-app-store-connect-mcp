export interface AppleErrorDetail {
  status?: string;
  code?: string;
  title?: string;
  detail?: string;
}

export interface AppleErrorBody {
  errors?: AppleErrorDetail[];
}

const SUGGESTIONS: Record<number, string> = {
  400: "Check that the request parameters are well-formed.",
  401: "Check ASC_KEY_ID, ASC_ISSUER_ID, and ASC_PRIVATE_KEY_PATH — the credentials may be invalid or the key may have been revoked.",
  403: "The API key does not have permission for this operation. Check the key's role in App Store Connect (Users and Access → Integrations).",
  404: "Verify the app/build/version/locale identifier is correct and belongs to this account.",
  409: "The resource is in a state that does not allow this change. Check its current status before retrying.",
  422: "The request was understood but rejected — check the field names and values against the current App Store Connect API reference.",
  429: "Rate limited by the App Store Connect API. Wait a short while and retry.",
};

function suggestionFor(status: number): string {
  if (SUGGESTIONS[status]) return SUGGESTIONS[status];
  if (status >= 500) return "This is an App Store Connect server-side error. Retry after a short delay.";
  return "Consult the App Store Connect API documentation for this status code.";
}

/**
 * Error thrown for any non-2xx App Store Connect API response. The message
 * is always human- and agent-readable and NEVER includes the JWT, private
 * key material, or the Authorization header — only the HTTP status and
 * Apple's own error title/detail/code.
 */
export class AppStoreConnectError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, body: unknown) {
    const parsed = body as AppleErrorBody | undefined;
    const first = parsed?.errors?.[0];
    const reason = [first?.title, first?.detail].filter(Boolean).join(": ") || "Unknown error";
    const suggestion = suggestionFor(status);

    super(
      `HTTP ${status}\nApp Store Connect operation failed.\nReason: ${reason}\nSuggestion: ${suggestion}`
    );
    this.name = "AppStoreConnectError";
    this.status = status;
    this.code = first?.code;
  }
}

export class AscNetworkError extends Error {
  constructor(cause: unknown) {
    super(
      `Failed to reach the App Store Connect API: ${
        cause instanceof Error ? cause.message : "unknown network error"
      }`
    );
    this.name = "AscNetworkError";
  }
}
