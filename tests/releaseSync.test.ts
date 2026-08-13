import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascReleaseSync } from "../src/tools/releaseSync/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const VERSION = { id: "v1", attributes: { versionString: "1.0", platform: "IOS", appStoreState: "PREPARE_FOR_SUBMISSION", createdDate: "2026-01-01" } };

async function withProjectRoot(
  appstoreYml: string,
  localeFiles: Record<string, Record<string, string>>,
  fn: (projectRoot: string) => Promise<void>
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-sync-test-"));
  try {
    const appstoreDir = join(dir, ".appstore");
    await mkdir(appstoreDir, { recursive: true });
    await writeFile(join(appstoreDir, "appstore.yml"), appstoreYml);
    for (const [locale, files] of Object.entries(localeFiles)) {
      const localeDir = join(appstoreDir, locale);
      await mkdir(localeDir, { recursive: true });
      for (const [fileName, content] of Object.entries(files)) {
        await writeFile(join(localeDir, fileName), content);
      }
    }
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function baseHandlers(remoteDescription: string) {
  return [
    (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined),
    (url: string) => (url.includes("/appStoreVersions?limit") ? { status: 200, body: { data: [VERSION] } } : undefined),
    (url: string) => (url.includes("/v1/apps/111/appInfos") ? { status: 200, body: { data: [{ id: "info1" }] } } : undefined),
    (url: string) =>
      url.includes("/appInfos/info1/appInfoLocalizations")
        ? { status: 200, body: { data: [] } }
        : undefined,
    (url: string) =>
      url.includes(`/appStoreVersions/${VERSION.id}/appStoreVersionLocalizations`)
        ? { status: 200, body: { data: [{ id: "vloc1", attributes: { locale: "en-US", description: remoteDescription } }] } }
        : undefined,
    (url: string, init: RequestInit | undefined) =>
      url.includes("/appStoreVersionLocalizations/vloc1") && init?.method === "PATCH"
        ? { status: 200, body: { data: { id: "vloc1", attributes: { locale: "en-US", description: "updated" } } } }
        : undefined,
  ];
}

test("asc_release_sync reports unchanged when local matches remote exactly", async () => {
  clearAppCache();
  await withProjectRoot(
    "app:\n  bundleId: io.tmkch.test\n",
    { "en-US": { "description.txt": "Same description." } },
    async (projectRoot) => {
      await withMockedAsc(baseHandlers("Same description."), async () => {
        const result = await ascReleaseSync(projectRoot, "1.0", false, {});
        assert.equal(result.summary.updated, 0);
        assert.ok(result.summary.unchanged >= 1);
        const descResult = result.results.metadata.find((r) => r.field === "metadata.en-US.description");
        assert.equal(descResult?.action, "unchanged");
      });
    }
  );
});

test("asc_release_sync updates only the field that actually differs", async () => {
  clearAppCache();
  await withProjectRoot(
    "app:\n  bundleId: io.tmkch.test\n",
    { "en-US": { "description.txt": "New local description." } },
    async (projectRoot) => {
      await withMockedAsc(baseHandlers("Old remote description."), async () => {
        const result = await ascReleaseSync(projectRoot, "1.0", false, {});
        const descResult = result.results.metadata.find((r) => r.field === "metadata.en-US.description");
        assert.equal(descResult?.action, "updated");
        assert.equal(result.summary.updated, 1);
      });
    }
  );
});

test("asc_release_sync dryRun previews changes without applying them", async () => {
  clearAppCache();
  let patchCalled = false;
  await withProjectRoot(
    "app:\n  bundleId: io.tmkch.test\n",
    { "en-US": { "description.txt": "New local description." } },
    async (projectRoot) => {
      const handlers = baseHandlers("Old remote description.").map((h) => h);
      handlers.push((url: string, init: RequestInit | undefined) => {
        if (init?.method === "PATCH") patchCalled = true;
        return undefined;
      });
      await withMockedAsc(handlers, async () => {
        const result = await ascReleaseSync(projectRoot, "1.0", true, {});
        assert.equal(result.dryRun, true);
        assert.equal(patchCalled, false);
      });
    }
  );
});

test("asc_release_sync always reports screenshots as skipped and appPrivacy as manual_required", async () => {
  clearAppCache();
  await withProjectRoot("app:\n  bundleId: io.tmkch.test\n", {}, async (projectRoot) => {
    await withMockedAsc(baseHandlers("n/a"), async () => {
      const result = await ascReleaseSync(projectRoot, "1.0", false, {});
      assert.equal(result.results.screenshots[0]?.action, "skipped");
      assert.equal(result.results.appPrivacy[0]?.action, "manual_required");
    });
  });
});

test("asc_release_sync fills in copyright from global defaults when the app config and App Store Connect are both empty", async () => {
  clearAppCache();
  let patchedCopyright: string | undefined;
  await withProjectRoot("app:\n  bundleId: io.tmkch.test\n", {}, async (projectRoot) => {
    const handlers = [
      ...baseHandlers("n/a"),
      (url: string, init: RequestInit | undefined) => {
        if (url.endsWith("/v1/appStoreVersions/v1") && init?.method === "PATCH") {
          patchedCopyright = JSON.parse(init.body as string).data.attributes.copyright;
          return { status: 200, body: { data: { ...VERSION, attributes: { ...VERSION.attributes, copyright: patchedCopyright } } } };
        }
        return undefined;
      },
    ];
    await withMockedAsc(handlers, async () => {
      const result = await ascReleaseSync(projectRoot, "1.0", false, { metadata: { copyright: "2026 Tomokichi" } });
      const copyrightResult = result.results.version.find((r) => r.field === "version.copyright");
      assert.equal(copyrightResult?.action, "updated");
      assert.equal(patchedCopyright, "2026 Tomokichi");
    });
  });
});

test("asc_release_sync does not re-write copyright when it already matches the global default", async () => {
  clearAppCache();
  let patchCalled = false;
  await withProjectRoot("app:\n  bundleId: io.tmkch.test\n", {}, async (projectRoot) => {
    const handlers = [
      (url: string) =>
        url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined,
      (url: string) =>
        url.includes("/appStoreVersions?limit")
          ? { status: 200, body: { data: [{ ...VERSION, attributes: { ...VERSION.attributes, copyright: "2026 Tomokichi" } }] } }
          : undefined,
      (url: string) => (url.includes("/v1/apps/111/appInfos") ? { status: 200, body: { data: [{ id: "info1" }] } } : undefined),
      (url: string) =>
        url.includes("/appInfos/info1/appInfoLocalizations") ? { status: 200, body: { data: [] } } : undefined,
      (url: string) =>
        url.includes(`/appStoreVersions/${VERSION.id}/appStoreVersionLocalizations`)
          ? { status: 200, body: { data: [] } }
          : undefined,
      (url: string, init: RequestInit | undefined) => {
        if (init?.method === "PATCH") patchCalled = true;
        return undefined;
      },
    ];
    await withMockedAsc(handlers, async () => {
      const result = await ascReleaseSync(projectRoot, "1.0", false, { metadata: { copyright: "2026 Tomokichi" } });
      const copyrightResult = result.results.version.find((r) => r.field === "version.copyright");
      assert.equal(copyrightResult?.action, "unchanged");
      assert.equal(patchCalled, false);
    });
  });
});

test("asc_release_sync reports version.format as failed for a non Major.Minor.Patch version string, without blocking other categories", async () => {
  clearAppCache();
  await withProjectRoot(
    "app:\n  bundleId: io.tmkch.test\n",
    { "en-US": { "description.txt": "Same description." } },
    async (projectRoot) => {
      await withMockedAsc(baseHandlers("Same description."), async () => {
        const result = await ascReleaseSync(projectRoot, "1.0", false, {});
        const formatResult = result.results.version.find((r) => r.field === "version.format");
        assert.equal(formatResult?.action, "failed");
        const descResult = result.results.metadata.find((r) => r.field === "metadata.en-US.description");
        assert.equal(descResult?.action, "unchanged");
      });
    }
  );
});

test("asc_release_sync isolates a category failure without aborting the whole sync", async () => {
  clearAppCache();
  await withProjectRoot(
    "app:\n  bundleId: io.tmkch.test\navailability:\n  territories: [JPN]\n",
    { "en-US": { "description.txt": "Same description." } },
    async (projectRoot) => {
      const handlers = [
        ...baseHandlers("Same description."),
        (url: string) =>
          // 404 (not 429/5xx) so this doesn't trigger the client's GET retry/backoff and slow the test down.
          url.includes("/relationships/appAvailabilityV2")
            ? { status: 404, body: { errors: [{ title: "Not Found" }] } }
            : undefined,
      ];
      await withMockedAsc(handlers, async () => {
        const result = await ascReleaseSync(projectRoot, "1.0", false, {});
        assert.equal(result.results.availability[0]?.action, "failed");
        // Metadata sync (unrelated category) still ran successfully despite availability failing.
        const descResult = result.results.metadata.find((r) => r.field === "metadata.en-US.description");
        assert.equal(descResult?.action, "unchanged");
      });
    }
  );
});
