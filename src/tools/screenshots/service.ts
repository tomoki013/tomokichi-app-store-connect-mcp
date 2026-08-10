import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { asc } from "../../asc/client.js";
import { resolveVersion } from "../../utils/resolveVersion.js";
import { uploadFileChunks, md5OfFile } from "../../utils/fileUpload.js";
import type { AppleListResponse, AppleResource } from "../../asc/types.js";

/**
 * Implemented against Apple's published App Screenshots schema
 * (App Store Connect API 1.2+): AppScreenshotSet / AppScreenshot, with
 * UploadOperation (chunked PUTs) + a plain MD5 sourceFileChecksum string on
 * commit — a different (older, simpler) shape than BuildUpload's nested
 * Checksums object. Verified via developer.apple.com/documentation/appstoreconnectapi
 * (AppScreenshot, AppScreenshotCreateRequest, AppScreenshotUpdateRequest,
 * AppScreenshotSet, AppScreenshotSetCreateRequest, UploadOperation,
 * ScreenshotDisplayType) — not guessed.
 */

export type ScreenshotDisplayType =
  | "APP_IPHONE_67"
  | "APP_IPHONE_65"
  | "APP_IPHONE_61"
  | "APP_IPHONE_58"
  | "APP_IPHONE_55"
  | "APP_IPHONE_47"
  | "APP_IPHONE_40"
  | "APP_IPHONE_35"
  | "APP_IPAD_PRO_3GEN_129"
  | "APP_IPAD_PRO_3GEN_11"
  | "APP_IPAD_PRO_129"
  | "APP_IPAD_105"
  | "APP_IPAD_97"
  | "APP_WATCH_ULTRA"
  | "APP_WATCH_SERIES_10"
  | "APP_WATCH_SERIES_7"
  | "APP_WATCH_SERIES_4"
  | "APP_WATCH_SERIES_3"
  | "APP_DESKTOP"
  | "APP_APPLE_TV"
  | "APP_APPLE_VISION_PRO"
  | "IMESSAGE_APP_IPHONE_67"
  | "IMESSAGE_APP_IPHONE_65"
  | "IMESSAGE_APP_IPHONE_61"
  | "IMESSAGE_APP_IPHONE_58"
  | "IMESSAGE_APP_IPHONE_55"
  | "IMESSAGE_APP_IPHONE_47"
  | "IMESSAGE_APP_IPHONE_40"
  | "IMESSAGE_APP_IPAD_PRO_3GEN_129"
  | "IMESSAGE_APP_IPAD_PRO_3GEN_11"
  | "IMESSAGE_APP_IPAD_PRO_129"
  | "IMESSAGE_APP_IPAD_105"
  | "IMESSAGE_APP_IPAD_97";

interface AppleLocalizationAttributes {
  locale: string;
}

interface AppScreenshotSetAttributes {
  screenshotDisplayType: ScreenshotDisplayType;
}

interface AppMediaState {
  state: string;
  errors?: Array<{ errorCode?: string; message?: string }>;
  warnings?: Array<{ errorCode?: string; message?: string }>;
}

interface AppScreenshotAttributes {
  fileName: string;
  fileSize: number;
  sourceFileChecksum?: string;
  assetDeliveryState?: AppMediaState;
  imageAsset?: unknown;
  uploadOperations?: Array<{
    url: string;
    method: string;
    offset: number;
    length: number;
    requestHeaders?: Array<{ name: string; value: string }>;
  }>;
}

export interface ScreenshotSetSummary {
  id: string;
  screenshotDisplayType: ScreenshotDisplayType;
  screenshots: ScreenshotSummary[];
}

export interface ScreenshotSummary {
  id: string;
  fileName: string;
  fileSize: number;
  assetDeliveryState?: string;
}

async function resolveVersionLocalizationId(
  appIdentifier: string,
  versionString: string,
  locale: string
): Promise<string> {
  const version = await resolveVersion(appIdentifier, versionString);
  const response = await asc.get<AppleListResponse<AppleLocalizationAttributes>>(
    `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`
  );
  const match = response.data.find((l) => l.attributes.locale === locale);
  if (!match) {
    throw new Error(
      `App "${appIdentifier}" version "${versionString}" has no localization for locale "${locale}".`
    );
  }
  return match.id;
}

async function listScreenshotsInSet(setId: string): Promise<ScreenshotSummary[]> {
  const response = await asc.get<AppleListResponse<AppScreenshotAttributes>>(
    `/v1/appScreenshotSets/${setId}/appScreenshots?limit=50`
  );
  return response.data.map((s) => ({
    id: s.id,
    fileName: s.attributes.fileName,
    fileSize: s.attributes.fileSize,
    ...(s.attributes.assetDeliveryState?.state !== undefined && {
      assetDeliveryState: s.attributes.assetDeliveryState.state,
    }),
  }));
}

export async function ascScreenshotSetsList(
  appIdentifier: string,
  versionString: string,
  locale: string
): Promise<ScreenshotSetSummary[]> {
  const localizationId = await resolveVersionLocalizationId(appIdentifier, versionString, locale);
  const response = await asc.get<AppleListResponse<AppScreenshotSetAttributes>>(
    `/v1/appStoreVersionLocalizations/${localizationId}/appScreenshotSets?limit=50`
  );
  return Promise.all(
    response.data.map(async (s) => ({
      id: s.id,
      screenshotDisplayType: s.attributes.screenshotDisplayType,
      screenshots: await listScreenshotsInSet(s.id),
    }))
  );
}

async function resolveOrCreateScreenshotSet(
  appIdentifier: string,
  versionString: string,
  locale: string,
  screenshotDisplayType: ScreenshotDisplayType
): Promise<string> {
  const sets = await ascScreenshotSetsList(appIdentifier, versionString, locale);
  const existing = sets.find((s) => s.screenshotDisplayType === screenshotDisplayType);
  if (existing) return existing.id;

  const localizationId = await resolveVersionLocalizationId(appIdentifier, versionString, locale);
  const created = await asc.post<{ data: AppleResource<AppScreenshotSetAttributes> }>(
    "/v1/appScreenshotSets",
    {
      data: {
        type: "appScreenshotSets",
        attributes: { screenshotDisplayType },
        relationships: {
          appStoreVersionLocalization: {
            data: { type: "appStoreVersionLocalizations", id: localizationId },
          },
        },
      },
    }
  );
  return created.data.id;
}

export interface ScreenshotUploadResult {
  screenshotId: string;
  screenshotSetId: string;
  fileName: string;
  fileSize: number;
  assetDeliveryState?: string;
}

/**
 * Uploads a screenshot image to the given locale/display type, creating the
 * screenshot set first if one doesn't exist yet for that display type.
 */
export async function ascScreenshotUpload(
  appIdentifier: string,
  versionString: string,
  locale: string,
  screenshotDisplayType: ScreenshotDisplayType,
  filePath: string
): Promise<ScreenshotUploadResult> {
  const setId = await resolveOrCreateScreenshotSet(appIdentifier, versionString, locale, screenshotDisplayType);
  const fileStat = await stat(filePath);

  const created = await asc.post<{ data: AppleResource<AppScreenshotAttributes> }>(
    "/v1/appScreenshots",
    {
      data: {
        type: "appScreenshots",
        attributes: { fileName: basename(filePath), fileSize: fileStat.size },
        relationships: { appScreenshotSet: { data: { type: "appScreenshotSets", id: setId } } },
      },
    }
  );

  const operations = created.data.attributes.uploadOperations ?? [];
  if (operations.length === 0) {
    throw new Error("App Store Connect did not return any upload operations for this screenshot.");
  }
  await uploadFileChunks(filePath, operations);

  const hash = await md5OfFile(filePath);
  const committed = await asc.patch<{ data: AppleResource<AppScreenshotAttributes> }>(
    `/v1/appScreenshots/${created.data.id}`,
    {
      data: {
        type: "appScreenshots",
        id: created.data.id,
        attributes: { uploaded: true, sourceFileChecksum: hash },
      },
    }
  );

  return {
    screenshotId: committed.data.id,
    screenshotSetId: setId,
    fileName: committed.data.attributes.fileName,
    fileSize: committed.data.attributes.fileSize,
    ...(committed.data.attributes.assetDeliveryState?.state !== undefined && {
      assetDeliveryState: committed.data.attributes.assetDeliveryState.state,
    }),
  };
}

export async function ascScreenshotDelete(screenshotId: string): Promise<void> {
  await asc.delete(`/v1/appScreenshots/${screenshotId}`);
}

export interface ScreenshotReplaceFileResult {
  filePath: string;
  ok: boolean;
  result?: ScreenshotUploadResult;
  error?: string;
}

export interface ScreenshotSetReplaceResult {
  screenshotDisplayType: ScreenshotDisplayType;
  deleted: number;
  uploaded: ScreenshotReplaceFileResult[];
}

/**
 * Replaces every screenshot in one locale/display-type set: deletes all
 * existing screenshots in the set (if any), then uploads the given files in
 * order. Built entirely on the already-verified ascScreenshotUpload /
 * ascScreenshotDelete primitives — no separate "reorder" endpoint is used,
 * since App Store Connect displays screenshots in upload order, so
 * delete-then-upload-in-order already produces the desired display order
 * without depending on an unverified relationship-reorder call.
 *
 * Continues past a single file's upload failure rather than aborting the
 * whole batch, so a bad file among 12 doesn't undo the other 11 — check
 * `uploaded[].ok` on the result.
 */
export async function ascScreenshotSetReplace(
  appIdentifier: string,
  versionString: string,
  locale: string,
  screenshotDisplayType: ScreenshotDisplayType,
  filePaths: string[]
): Promise<ScreenshotSetReplaceResult> {
  const sets = await ascScreenshotSetsList(appIdentifier, versionString, locale);
  const existing = sets.find((s) => s.screenshotDisplayType === screenshotDisplayType);

  let deleted = 0;
  if (existing) {
    for (const screenshot of existing.screenshots) {
      await ascScreenshotDelete(screenshot.id);
      deleted++;
    }
  }

  const uploaded: ScreenshotReplaceFileResult[] = [];
  for (const filePath of filePaths) {
    try {
      const result = await ascScreenshotUpload(appIdentifier, versionString, locale, screenshotDisplayType, filePath);
      uploaded.push({ filePath, ok: true, result });
    } catch (err) {
      uploaded.push({ filePath, ok: false, error: err instanceof Error ? err.message : "Unknown error" });
    }
  }

  return { screenshotDisplayType, deleted, uploaded };
}
