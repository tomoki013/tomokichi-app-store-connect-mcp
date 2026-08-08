import { listApps, resolveApp } from "../../utils/resolveApp.js";
import type { AppSummary } from "../../asc/types.js";

export async function ascAppsList(): Promise<AppSummary[]> {
  return listApps();
}

export async function ascAppGet(identifier: string): Promise<AppSummary> {
  return resolveApp(identifier);
}
