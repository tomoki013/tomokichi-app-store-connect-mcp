import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export function toolJson(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

/**
 * Converts a thrown error into a tool error result. Only the error's
 * `message` is surfaced — AppStoreConnectError messages are already in the
 * "HTTP <status> / Reason / Suggestion" shape. Never includes the raw error
 * object, so accidental inclusion of sensitive fields is avoided.
 */
export function toolError(err: unknown): CallToolResult {
  const message = err instanceof Error ? err.message : "Unknown error";
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}
