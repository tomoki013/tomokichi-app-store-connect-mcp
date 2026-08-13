/**
 * Interface only — no implementation, no GitHub Actions/fastlane/CI client
 * wired in. Reserves a seam for a future external CI trigger (e.g. GitHub
 * Actions) to sit between "build produced" and this server's
 * asc_build_upload/asc_build_wait, without this server ever performing the
 * build itself. See CLAUDE.md: this server's responsibility ends at App
 * Store Connect operations — building is out of scope by design.
 */
export interface TriggerBuildInput {
  appIdentifier: string;
  versionString: string;
  buildNumber: number;
}

export type BuildRunStatus = "queued" | "running" | "succeeded" | "failed" | "canceled";

export interface BuildRun {
  id: string;
  status: BuildRunStatus;
}

export interface BuildProvider {
  triggerBuild(input: TriggerBuildInput): Promise<BuildRun>;
  getBuildStatus(id: string): Promise<BuildRunStatus>;
}
