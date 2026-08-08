import { getBuildById } from "../builds/service.js";
import { ascBuildUploadStatus } from "../uploads/service.js";

export type BuildWaitOutcome = "SUCCESS" | "FAILED" | "TIMEOUT" | "CANCELLED";

export interface BuildWaitResult {
  outcome: BuildWaitOutcome;
  appleState: string;
  errors?: unknown[];
  warnings?: unknown[];
  lastCheckedAt: string;
}

export interface PollSnapshot {
  state: string;
  terminalSuccess: boolean;
  terminalFailure: boolean;
  errors?: unknown[];
  warnings?: unknown[];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

/** Exported for unit tests exercising the state machine without the public floor on pollIntervalSeconds. */
export async function pollUntilTerminal(
  fetchState: () => Promise<PollSnapshot>,
  timeoutSeconds: number,
  pollIntervalSeconds: number,
  signal?: AbortSignal
): Promise<BuildWaitResult> {
  const deadline = Date.now() + timeoutSeconds * 1000;
  let last: PollSnapshot | undefined;

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      return {
        outcome: "CANCELLED",
        appleState: last?.state ?? "UNKNOWN",
        lastCheckedAt: new Date().toISOString(),
      };
    }

    last = await fetchState();
    const lastCheckedAt = new Date().toISOString();

    if (last.terminalSuccess) {
      return { outcome: "SUCCESS", appleState: last.state, lastCheckedAt };
    }
    if (last.terminalFailure) {
      return {
        outcome: "FAILED",
        appleState: last.state,
        ...(last.errors && { errors: last.errors }),
        ...(last.warnings && { warnings: last.warnings }),
        lastCheckedAt,
      };
    }

    await sleep(pollIntervalSeconds * 1000, signal);
  }

  return { outcome: "TIMEOUT", appleState: last?.state ?? "UNKNOWN", lastCheckedAt: new Date().toISOString() };
}

const BUILD_TERMINAL_SUCCESS = new Set(["VALID"]);
const BUILD_TERMINAL_FAILURE = new Set(["FAILED", "INVALID"]);

const UPLOAD_TERMINAL_SUCCESS = new Set(["COMPLETE"]);
const UPLOAD_TERMINAL_FAILURE = new Set(["FAILED"]);

export interface BuildWaitInput {
  buildId?: string;
  buildUploadId?: string;
  timeoutSeconds?: number;
  pollIntervalSeconds?: number;
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_SECONDS = 1200;
const DEFAULT_POLL_INTERVAL_SECONDS = 15;
const MIN_POLL_INTERVAL_SECONDS = 5;

/**
 * Polls App Store Connect until a build (by buildId, via build.processingState)
 * or a build upload (by buildUploadId, via BuildUpload.state) reaches a
 * terminal state, or the timeout elapses. Exactly one of buildId/buildUploadId
 * must be given. Poll interval is floored to avoid hammering Apple's API.
 */
export async function ascBuildWait(input: BuildWaitInput): Promise<BuildWaitResult> {
  const { buildId, buildUploadId, signal } = input;
  const timeoutSeconds = input.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
  const pollIntervalSeconds = Math.max(
    input.pollIntervalSeconds ?? DEFAULT_POLL_INTERVAL_SECONDS,
    MIN_POLL_INTERVAL_SECONDS
  );

  if (Boolean(buildId) === Boolean(buildUploadId)) {
    throw new Error("Provide exactly one of buildId or buildUploadId.");
  }

  if (buildId) {
    return pollUntilTerminal(
      async () => {
        const build = await getBuildById(buildId);
        return {
          state: build.processingState,
          terminalSuccess: BUILD_TERMINAL_SUCCESS.has(build.processingState),
          terminalFailure: BUILD_TERMINAL_FAILURE.has(build.processingState),
        };
      },
      timeoutSeconds,
      pollIntervalSeconds,
      signal
    );
  }

  return pollUntilTerminal(
    async () => {
      const upload = await ascBuildUploadStatus(buildUploadId as string);
      return {
        state: upload.state,
        terminalSuccess: UPLOAD_TERMINAL_SUCCESS.has(upload.state),
        terminalFailure: UPLOAD_TERMINAL_FAILURE.has(upload.state),
        errors: upload.errors,
        warnings: upload.warnings,
      };
    },
    timeoutSeconds,
    pollIntervalSeconds,
    signal
  );
}
