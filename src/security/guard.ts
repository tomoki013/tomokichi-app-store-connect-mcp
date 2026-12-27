import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { toolError, toolJson } from "../utils/mcpResult.js";
import { confirmDestructiveAction } from "./confirm.js";

type Args = Record<string, unknown>;

interface Guarded {
  /** The affirmative button. It names the effect, so a hurried click still reads it. */
  button: string;
  /** Only ask when this call has the high-impact effect. Default: always. */
  when?: (args: Args) => boolean;
}

/**
 * Writes that reach customers, testers, money or App Review, or that delete
 * something. Each needs a person's click for every call. asc_submit_for_review
 * is absent because its service shows its own dialog with the preflight summary.
 */
export const CONFIRMED_TOOLS: Readonly<Record<string, Guarded>> = {
  asc_pricing_set_free: { button: "Set free" },
  asc_iap_price_update: { button: "Change price" },
  asc_subscription_price_update: { button: "Change price" },
  asc_availability_update: { button: "Change regions" },
  asc_release_sync: { button: "Apply sync" },
  asc_version_update: {
    button: "Change release",
    when: (args) => args.releaseType !== undefined || args.earliestReleaseDate !== undefined,
  },
  asc_review_submission_cancel: { button: "Withdraw" },
  asc_screenshot_delete: { button: "Delete" },
  asc_screenshot_set_replace: { button: "Replace all" },
  asc_beta_group_add_build: { button: "Distribute" },
  asc_beta_tester_add: { button: "Invite" },
  asc_beta_tester_remove: { button: "Remove" },
};

/** Writes that only add something new. Every other write may overwrite or remove. */
const ADDITIVE_TOOLS = new Set([
  "asc_app_info_localization_create",
  "asc_beta_group_add_build",
  "asc_beta_tester_add",
  "asc_build_upload",
  "asc_iap_create",
  "asc_iap_localization_create",
  "asc_metadata_create_locale",
  "asc_review_incident_record",
  "asc_screenshot_upload",
  "asc_subscription_create",
  "asc_subscription_group_create",
  "asc_subscription_group_localization_create",
  "asc_subscription_localization_create",
  "asc_version_create",
  "asc_version_ensure",
]);

export function annotationsFor(name: string, title: string): ToolAnnotations {
  if (title.startsWith("[Read]")) return { readOnlyHint: true, openWorldHint: true };
  return {
    readOnlyHint: false,
    destructiveHint: !ADDITIVE_TOOLS.has(name),
    openWorldHint: true,
  };
}

const MAX_PREVIEW = 1200;

function clip(text: string): string {
  return text.length <= MAX_PREVIEW
    ? text
    : `${text.slice(0, MAX_PREVIEW)}\n… (cut here; cancel and use dryRun to read all of it)`;
}

function textOf(result: CallToolResult): string {
  return result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
}

type Handler = (args: Args, extra: unknown) => Promise<CallToolResult>;

/**
 * Wraps a handler so that nothing is written before a person agrees. A tool
 * with dryRun is previewed first, and the dialog shows what would change.
 */
export function withConfirmation(
  name: string,
  title: string,
  hasDryRun: boolean,
  handler: Handler,
  confirmFn: typeof confirmDestructiveAction = confirmDestructiveAction
): Handler {
  const guarded = CONFIRMED_TOOLS[name];
  if (!guarded) return handler;

  return async (args, extra) => {
    if (args.dryRun === true || (guarded.when && !guarded.when(args))) return handler(args, extra);

    const { dryRun: _dryRun, ...shown } = args;
    const lines = [title.replace(/^\[[^\]]+\]\s*/, ""), "", clip(JSON.stringify(shown, null, 2))];
    if (hasDryRun) {
      const preview = await handler({ ...args, dryRun: true }, extra);
      if (preview.isError) return preview;
      lines.push("", "Preview:", clip(textOf(preview)));
    }

    let confirmed: boolean;
    try {
      confirmed = await confirmFn(lines.join("\n"), guarded.button);
    } catch (err) {
      return toolError(err);
    }
    if (!confirmed)
      return {
        ...toolJson({ applied: false, reason: "Not confirmed in the macOS dialog. Nothing was changed." }),
        isError: true,
      };
    return handler(args, extra);
  };
}

/**
 * Applies the two rules above to every tool registered after this call, so a
 * new tool cannot miss them by forgetting an import.
 */
export function guardTools(
  server: McpServer,
  confirmFn: typeof confirmDestructiveAction = confirmDestructiveAction
): void {
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: object,
    handler: Handler
  ) => unknown;
  server.registerTool = ((
    name: string,
    config: { title?: string; inputSchema?: object },
    handler: Handler
  ) => {
    const title = config.title ?? name;
    return register(
      name,
      { ...config, annotations: annotationsFor(name, title) },
      withConfirmation(name, title, "dryRun" in (config.inputSchema ?? {}), handler, confirmFn)
    );
  }) as unknown as McpServer["registerTool"];
}
