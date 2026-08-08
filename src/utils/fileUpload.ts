import { createHash } from "node:crypto";
import { open } from "node:fs/promises";

export interface UploadOperation {
  url: string;
  method: string;
  offset: number;
  length: number;
  requestHeaders?: Array<{ name: string; value: string }>;
}

/**
 * Uploads a local file's bytes in the chunks App Store Connect specifies via
 * its `uploadOperations` (used identically by both BuildUploadFile and
 * AppScreenshot's asset-reservation flow).
 */
export async function uploadFileChunks(filePath: string, operations: UploadOperation[]): Promise<void> {
  const handle = await open(filePath, "r");
  try {
    for (const op of operations) {
      const buffer = Buffer.alloc(op.length);
      await handle.read(buffer, 0, op.length, op.offset);

      const headers: Record<string, string> = {};
      for (const h of op.requestHeaders ?? []) {
        headers[h.name] = h.value;
      }

      const response = await fetch(op.url, { method: op.method || "PUT", headers, body: buffer });
      if (!response.ok) {
        throw new Error(
          `Uploading file chunk (offset ${op.offset}, length ${op.length}) to Apple's storage failed with HTTP ${response.status}.`
        );
      }
    }
  } finally {
    await handle.close();
  }
}

export async function md5OfFile(filePath: string): Promise<string> {
  const hash = createHash("md5");
  const handle = await open(filePath, "r");
  try {
    const chunkSize = 8 * 1024 * 1024;
    const buffer = Buffer.alloc(chunkSize);
    let position = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, chunkSize, position);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}
