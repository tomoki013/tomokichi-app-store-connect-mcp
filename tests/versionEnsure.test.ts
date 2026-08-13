import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascVersionEnsure } from "../src/tools/versions/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { data: { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } } };

function versionResource(versionString: string) {
  return {
    id: "v1",
    attributes: { versionString, platform: "IOS", appStoreState: "PREPARE_FOR_SUBMISSION", createdDate: "2026-01-01" },
  };
}

test("ascVersionEnsure returns the existing version without creating one", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      (url) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP.data] } } : undefined),
      (url) =>
        url.includes("/appStoreVersions")
          ? { status: 200, body: { data: [versionResource("1.0")] } }
          : undefined,
    ],
    async () => {
      const result = (await ascVersionEnsure("io.tmkch.test", "1.0")) as {
        version: { versionString: string };
        created: boolean;
      };
      assert.equal(result.created, false);
      assert.equal(result.version.versionString, "1.0");
    }
  );
});

test("ascVersionEnsure creates the version when it doesn't exist yet", async () => {
  clearAppCache();
  let versionsCallCount = 0;
  await withMockedAsc(
    [
      (url) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP.data] } } : undefined),
      (url, init) => {
        if (url.includes("/appStoreVersions") && (!init?.method || init.method === "GET")) {
          versionsCallCount++;
          return { status: 200, body: { data: [] } };
        }
        return undefined;
      },
      (url, init) =>
        url.endsWith("/v1/appStoreVersions") && init?.method === "POST"
          ? { status: 201, body: { data: versionResource("2.0.0") } }
          : undefined,
    ],
    async () => {
      const result = await ascVersionEnsure("io.tmkch.test", "2.0.0");
      assert.equal((result as { created: boolean }).created, true);
      assert.ok(versionsCallCount >= 1);
    }
  );
});

test("ascVersionEnsure falls back to a re-fetch when create races with another creator", async () => {
  clearAppCache();
  let getCount = 0;
  await withMockedAsc(
    [
      (url) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP.data] } } : undefined),
      (url, init) => {
        if (url.includes("/appStoreVersions") && (!init?.method || init.method === "GET")) {
          getCount++;
          // First GET: not found yet. Second GET (after the race): the other creator's version is now visible.
          return { status: 200, body: { data: getCount === 1 ? [] : [versionResource("3.0.0")] } };
        }
        return undefined;
      },
      (url, init) =>
        url.endsWith("/v1/appStoreVersions") && init?.method === "POST"
          ? { status: 409, body: { errors: [{ status: "409", title: "Conflict", detail: "Version already exists" }] } }
          : undefined,
    ],
    async () => {
      const result = await ascVersionEnsure("io.tmkch.test", "3.0.0");
      assert.equal((result as { created: boolean }).created, false);
      assert.equal(getCount, 2);
    }
  );
});

test("ascVersionEnsure rejects an invalid version format instead of creating it", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      (url) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP.data] } } : undefined),
      (url) => (url.includes("/appStoreVersions") ? { status: 200, body: { data: [] } } : undefined),
    ],
    async () => {
      await assert.rejects(() => ascVersionEnsure("io.tmkch.test", "1.0"), /Invalid marketing version/);
    }
  );
});
