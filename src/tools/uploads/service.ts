import { stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import { asc } from "../../asc/client.js";
import { resolveApp } from "../../utils/resolveApp.js";
import { uploadFileChunks, md5OfFile } from "../../utils/fileUpload.js";
import type { AppleResource, Platform } from "../../asc/types.js";

/**
 * Build upload, implemented against Apple's published App Store Connect API
 * schema (App Store Connect API 4.1+): BuildUpload / BuildUploadFile, with
 * uploadOperations (chunked PUTs) + an MD5 sourceFileChecksums commit.
 * Verified field-by-field against developer.apple.com/documentation/appstoreconnectapi
 * (BuildUpload, BuildUploadFile, BuildUploadCreateRequest, BuildUploadFileCreateRequest,
 * BuildUploadFileUpdateRequest, Checksums, DeliveryFileUploadOperation) — not guessed.
 */

const UTI_BY_EXTENSION: Record<string, string> = {
  ".ipa": "com.apple.ipa",
  ".pkg": "com.apple.pkg",
};

interface StateDetail {
  errorCode?: string;
  message?: string;
}

interface BuildUploadAttributesState {
  state: "AWAITING_UPLOAD" | "PROCESSING" | "FAILED" | "COMPLETE";
  errors?: StateDetail[];
  warnings?: StateDetail[];
  infos?: StateDetail[];
}

interface BuildUploadAttributes {
  cfBundleShortVersionString: string;
  cfBundleVersion: string;
  platform: Platform;
  state: BuildUploadAttributesState;
  createdDate: string;
  uploadedDate?: string;
}

interface DeliveryFileUploadOperation {
  url: string;
  method: string;
  offset: number;
  length: number;
  requestHeaders?: Array<{ name: string; value: string }>;
  partNumber?: number;
  entityTag?: string;
  expiration?: string;
}

interface BuildUploadFileAttributes {
  fileName: string;
  fileSize: number;
  uti: string;
  assetType: string;
  assetToken?: string;
  assetDeliveryState?: { state: string; errors?: StateDetail[]; warnings?: StateDetail[] };
  sourceFileChecksums?: unknown;
  uploadOperations?: DeliveryFileUploadOperation[];
}

export interface BuildUploadSummary {
  id: string;
  state: BuildUploadAttributesState["state"];
  cfBundleShortVersionString: string;
  cfBundleVersion: string;
  platform: Platform;
  errors: StateDetail[];
  warnings: StateDetail[];
}

function toSummary(resource: AppleResource<BuildUploadAttributes>): BuildUploadSummary {
  return {
    id: resource.id,
    state: resource.attributes.state.state,
    cfBundleShortVersionString: resource.attributes.cfBundleShortVersionString,
    cfBundleVersion: resource.attributes.cfBundleVersion,
    platform: resource.attributes.platform,
    errors: resource.attributes.state.errors ?? [],
    warnings: resource.attributes.state.warnings ?? [],
  };
}

export async function ascBuildUploadStatus(buildUploadId: string): Promise<BuildUploadSummary> {
  const response = await asc.get<{ data: AppleResource<BuildUploadAttributes> }>(
    `/v1/buildUploads/${buildUploadId}`
  );
  return toSummary(response.data);
}

export interface BuildUploadStartResult {
  buildUploadId: string;
  buildUploadFileId: string;
  fileName: string;
  fileSize: number;
  state: BuildUploadAttributesState["state"];
}

/**
 * Uploads a build binary (.ipa / .pkg) to App Store Connect: creates the
 * BuildUpload + BuildUploadFile resources, uploads the file in the chunks
 * Apple's API specifies, computes and commits the MD5 checksum, then returns
 * the current state. Processing continues asynchronously on Apple's side —
 * poll asc_build_upload_status (and then asc_builds_list) to see it finish.
 */
export async function ascBuildUpload(
  appIdentifier: string,
  filePath: string,
  cfBundleShortVersionString: string,
  cfBundleVersion: string,
  platform: Platform = "IOS"
): Promise<BuildUploadStartResult> {
  const ext = extname(filePath).toLowerCase();
  const uti = UTI_BY_EXTENSION[ext];
  if (!uti) {
    throw new Error(
      `Unsupported build file extension "${ext}". Expected one of: ${Object.keys(UTI_BY_EXTENSION).join(", ")}.`
    );
  }

  const app = await resolveApp(appIdentifier);
  const fileStat = await stat(filePath);

  const buildUpload = await asc.post<{ data: AppleResource<BuildUploadAttributes> }>(
    "/v1/buildUploads",
    {
      data: {
        type: "buildUploads",
        attributes: { cfBundleShortVersionString, cfBundleVersion, platform },
        relationships: { app: { data: { type: "apps", id: app.id } } },
      },
    }
  );

  const buildUploadFile = await asc.post<{ data: AppleResource<BuildUploadFileAttributes> }>(
    "/v1/buildUploadFiles",
    {
      data: {
        type: "buildUploadFiles",
        attributes: {
          assetType: "ASSET",
          fileName: basename(filePath),
          fileSize: fileStat.size,
          uti,
        },
        relationships: { buildUpload: { data: { type: "buildUploads", id: buildUpload.data.id } } },
      },
    }
  );

  const operations = buildUploadFile.data.attributes.uploadOperations ?? [];
  if (operations.length === 0) {
    throw new Error("App Store Connect did not return any upload operations for this file.");
  }
  await uploadFileChunks(filePath, operations);

  const hash = await md5OfFile(filePath);
  await asc.patch(`/v1/buildUploadFiles/${buildUploadFile.data.id}`, {
    data: {
      type: "buildUploadFiles",
      id: buildUploadFile.data.id,
      attributes: {
        uploaded: true,
        sourceFileChecksums: { file: { algorithm: "MD5", hash } },
      },
    },
  });

  const status = await ascBuildUploadStatus(buildUpload.data.id);

  return {
    buildUploadId: buildUpload.data.id,
    buildUploadFileId: buildUploadFile.data.id,
    fileName: basename(filePath),
    fileSize: fileStat.size,
    state: status.state,
  };
}
