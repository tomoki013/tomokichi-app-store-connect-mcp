import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascIapReviewScreenshotGet, ascIapReviewScreenshotUpload } from "../src/tools/iap/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const IAP = { id: "iap1", attributes: { name: "Remove Ads", productId: "io.tmkch.test.removeads", inAppPurchaseType: "NON_CONSUMABLE" } };

function appHandler() {
  return (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined);
}

function iapListHandler() {
  return (url: string) => (url.includes("/v1/apps/111/inAppPurchasesV2") ? { status: 200, body: { data: [IAP] } } : undefined);
}

async function withTempFile(fn: (filePath: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-iap-test-"));
  const filePath = join(dir, "review.png");
  await writeFile(filePath, Buffer.from("fake-png-bytes"));
  try {
    await fn(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("ascIapReviewScreenshotGet returns undefined when no review screenshot exists yet", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      iapListHandler(),
      (url: string) =>
        url.includes("/v2/inAppPurchases/iap1?include=appStoreReviewScreenshot")
          ? { status: 200, body: { data: { relationships: {} } } }
          : undefined,
    ],
    async () => {
      const result = await ascIapReviewScreenshotGet("io.tmkch.test", "io.tmkch.test.removeads");
      assert.equal(result, undefined);
    }
  );
});

test("ascIapReviewScreenshotGet resolves the included screenshot resource", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      iapListHandler(),
      (url: string) =>
        url.includes("/v2/inAppPurchases/iap1?include=appStoreReviewScreenshot")
          ? {
              status: 200,
              body: {
                data: { relationships: { appStoreReviewScreenshot: { data: { id: "shot1" } } } },
                included: [{ type: "inAppPurchaseAppStoreReviewScreenshots", id: "shot1", attributes: { fileName: "a.png", fileSize: 100 } }],
              },
            }
          : undefined,
    ],
    async () => {
      const result = await ascIapReviewScreenshotGet("io.tmkch.test", "io.tmkch.test.removeads");
      assert.equal(result?.id, "shot1");
      assert.equal(result?.fileName, "a.png");
    }
  );
});

test("ascIapReviewScreenshotUpload reserves, uploads chunks, and commits with the relationship pointed at inAppPurchases", async () => {
  clearAppCache();
  let createBody: unknown;
  let patchBody: unknown;
  let chunkUploaded = false;
  await withTempFile(async (filePath) => {
    await withMockedAsc(
      [
        appHandler(),
        iapListHandler(),
        (url: string) =>
          url.includes("/v2/inAppPurchases/iap1?include=appStoreReviewScreenshot")
            ? { status: 200, body: { data: { relationships: {} } } }
            : undefined,
        (url: string, init) => {
          if (url.endsWith("/v1/inAppPurchaseAppStoreReviewScreenshots") && init?.method === "POST") {
            createBody = JSON.parse(init.body as string);
            return {
              status: 201,
              body: {
                data: {
                  id: "shot1",
                  attributes: {
                    fileName: "review.png",
                    fileSize: 14,
                    uploadOperations: [{ url: "https://upload.example.com/chunk1", method: "PUT", offset: 0, length: 14 }],
                  },
                },
              },
            };
          }
          return undefined;
        },
        (url: string, init) => {
          if (url === "https://upload.example.com/chunk1" && init?.method === "PUT") {
            chunkUploaded = true;
            return { status: 200, body: undefined };
          }
          return undefined;
        },
        (url: string, init) => {
          if (url.endsWith("/v1/inAppPurchaseAppStoreReviewScreenshots/shot1") && init?.method === "PATCH") {
            patchBody = JSON.parse(init.body as string);
            return { status: 200, body: { data: { id: "shot1", attributes: { fileName: "review.png", fileSize: 14 } } } };
          }
          return undefined;
        },
      ],
      async () => {
        const result = await ascIapReviewScreenshotUpload("io.tmkch.test", "io.tmkch.test.removeads", filePath);
        assert.equal(result.id, "shot1");
      }
    );
  });

  const create = createBody as { data: { relationships: { inAppPurchaseV2: { data: { type: string; id: string } } } } };
  assert.equal(create.data.relationships.inAppPurchaseV2.data.type, "inAppPurchases");
  assert.equal(create.data.relationships.inAppPurchaseV2.data.id, "iap1");
  assert.equal(chunkUploaded, true);
  const patch = patchBody as { data: { attributes: { uploaded: boolean; sourceFileChecksum: string } } };
  assert.equal(patch.data.attributes.uploaded, true);
  assert.ok(patch.data.attributes.sourceFileChecksum.length > 0);
});

test("ascIapReviewScreenshotUpload deletes an existing review screenshot before uploading the new one", async () => {
  clearAppCache();
  let deletedId: string | undefined;
  await withTempFile(async (filePath) => {
    await withMockedAsc(
      [
        appHandler(),
        iapListHandler(),
        (url: string) =>
          url.includes("/v2/inAppPurchases/iap1?include=appStoreReviewScreenshot")
            ? {
                status: 200,
                body: {
                  data: { relationships: { appStoreReviewScreenshot: { data: { id: "old-shot" } } } },
                  included: [{ type: "inAppPurchaseAppStoreReviewScreenshots", id: "old-shot", attributes: {} }],
                },
              }
            : undefined,
        (url: string, init) => {
          if (url.endsWith("/v1/inAppPurchaseAppStoreReviewScreenshots/old-shot") && init?.method === "DELETE") {
            deletedId = "old-shot";
            return { status: 204, body: undefined };
          }
          return undefined;
        },
        (url: string, init) => {
          if (url.endsWith("/v1/inAppPurchaseAppStoreReviewScreenshots") && init?.method === "POST") {
            return {
              status: 201,
              body: {
                data: {
                  id: "new-shot",
                  attributes: {
                    fileName: "review.png",
                    fileSize: 14,
                    uploadOperations: [{ url: "https://upload.example.com/chunk1", method: "PUT", offset: 0, length: 14 }],
                  },
                },
              },
            };
          }
          return undefined;
        },
        (url: string) => (url === "https://upload.example.com/chunk1" ? { status: 200, body: undefined } : undefined),
        (url: string, init) => {
          if (url.endsWith("/v1/inAppPurchaseAppStoreReviewScreenshots/new-shot") && init?.method === "PATCH") {
            return { status: 200, body: { data: { id: "new-shot", attributes: {} } } };
          }
          return undefined;
        },
      ],
      async () => {
        const result = await ascIapReviewScreenshotUpload("io.tmkch.test", "io.tmkch.test.removeads", filePath);
        assert.equal(result.id, "new-shot");
      }
    );
  });
  assert.equal(deletedId, "old-shot");
});
