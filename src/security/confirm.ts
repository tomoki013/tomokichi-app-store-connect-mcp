import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";

const execFile = promisify(execFileCb);

function escapeForAppleScriptString(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Longer than a client waits for a tool, a late click would act behind its back. */
const GIVE_UP_SECONDS = 120;

/**
 * Shows a native macOS confirmation dialog via osascript and returns true only
 * if the user explicitly clicks the affirmative button. Any other outcome —
 * clicking Cancel, closing the dialog, leaving it unanswered, or an osascript failure — resolves to
 * false so that callers fail safe (no App Store Connect write is performed).
 */
export async function confirmDestructiveAction(
  message: string,
  confirmLabel = "Submit"
): Promise<boolean> {
  const safeMessage = escapeForAppleScriptString(message);
  const safeConfirmLabel = escapeForAppleScriptString(confirmLabel);
  const script = `display dialog "${safeMessage}" buttons {"Cancel", "${safeConfirmLabel}"} default button "Cancel" cancel button "Cancel" with title "tomokichi-app-store-connect-mcp" with icon caution giving up after ${GIVE_UP_SECONDS}`;

  try {
    const { stdout } = await execFile("osascript", ["-e", script]);
    return stdout.includes(`button returned:${confirmLabel}`);
  } catch {
    // User clicked Cancel/closed the dialog, or osascript is unavailable.
    return false;
  }
}
