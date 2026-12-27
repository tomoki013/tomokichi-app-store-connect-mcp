import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withMockedAsc } from "./helpers/mockAsc.js";
import {
  ascSubscriptionGroupsList,
  ascSubscriptionGroupCreate,
  ascSubscriptionsList,
  ascSubscriptionCreate,
  ascSubscriptionGroupLocalizationCreate,
  ascSubscriptionLocalizationCreate,
  ascSubscriptionLocalizationUpdate,
  ascSubscriptionPricePointsList,
  ascSubscriptionPriceUpdate,
  ascSubscriptionReviewScreenshotGet,
  ascSubscriptionReviewScreenshotUpload,
} from "../src/tools/subscriptions/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const GROUP = { id: "grp1", attributes: { referenceName: "Premium" } };
const SUB = { id: "sub1", attributes: { name: "Monthly", productId: "io.tmkch.test.premium.monthly", state: "MISSING_METADATA", subscriptionPeriod: "ONE_MONTH" } };

function appHandler() {
  return (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined);
}

function groupsListHandler() {
  return (url: string) => (url.includes("/v1/apps/111/subscriptionGroups") ? { status: 200, body: { data: [GROUP] } } : undefined);
}

function subsListHandler() {
  return (url: string) => (url.includes("/v1/subscriptionGroups/grp1/subscriptions") ? { status: 200, body: { data: [SUB] } } : undefined);
}

test("ascSubscriptionGroupsList lists groups for an app", async () => {
  clearAppCache();
  await withMockedAsc([appHandler(), groupsListHandler()], async () => {
    const groups = await ascSubscriptionGroupsList("io.tmkch.test");
    assert.equal(groups.length, 1);
    assert.equal(groups[0]?.referenceName, "Premium");
  });
});

test("ascSubscriptionGroupCreate posts referenceName and the app relationship", async () => {
  clearAppCache();
  let body: unknown;
  await withMockedAsc(
    [
      appHandler(),
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptionGroups") && init?.method === "POST") {
          body = JSON.parse(init.body as string);
          return { status: 201, body: { data: GROUP } };
        }
        return undefined;
      },
    ],
    async () => {
      const group = await ascSubscriptionGroupCreate("io.tmkch.test", "Premium");
      assert.equal(group.id, "grp1");
      const b = body as { data: { attributes: { referenceName: string }; relationships: { app: { data: { id: string } } } } };
      assert.equal(b.data.attributes.referenceName, "Premium");
      assert.equal(b.data.relationships.app.data.id, "111");
    }
  );
});

test("ascSubscriptionsList resolves the group by referenceName and lists its subscriptions", async () => {
  clearAppCache();
  await withMockedAsc([appHandler(), groupsListHandler(), subsListHandler()], async () => {
    const subs = await ascSubscriptionsList("io.tmkch.test", "Premium");
    assert.equal(subs.length, 1);
    assert.equal(subs[0]?.productId, "io.tmkch.test.premium.monthly");
  });
});

test("ascSubscriptionsList throws a clear error when the group doesn't exist", async () => {
  clearAppCache();
  await withMockedAsc([appHandler(), groupsListHandler()], async () => {
    await assert.rejects(() => ascSubscriptionsList("io.tmkch.test", "Nonexistent"), /no subscription group matching/);
  });
});

test("ascSubscriptionCreate posts attributes and the group relationship", async () => {
  clearAppCache();
  let body: unknown;
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptions") && init?.method === "POST") {
          body = JSON.parse(init.body as string);
          return { status: 201, body: { data: SUB } };
        }
        return undefined;
      },
    ],
    async () => {
      const sub = await ascSubscriptionCreate(
        "io.tmkch.test",
        "Premium",
        "Monthly",
        "io.tmkch.test.premium.monthly",
        "ONE_MONTH",
        undefined,
        undefined,
        1
      );
      assert.equal(sub.id, "sub1");
      const b = body as {
        data: { attributes: { name: string; productId: string; subscriptionPeriod: string; groupLevel: number }; relationships: { group: { data: { id: string } } } };
      };
      assert.equal(b.data.attributes.name, "Monthly");
      assert.equal(b.data.attributes.productId, "io.tmkch.test.premium.monthly");
      assert.equal(b.data.attributes.subscriptionPeriod, "ONE_MONTH");
      assert.equal(b.data.attributes.groupLevel, 1);
      assert.equal(b.data.relationships.group.data.id, "grp1");
    }
  );
});

test("ascSubscriptionGroupLocalizationCreate posts locale/name and the subscriptionGroup relationship", async () => {
  clearAppCache();
  let body: unknown;
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptionGroupLocalizations") && init?.method === "POST") {
          body = JSON.parse(init.body as string);
          return { status: 201, body: { data: { id: "gloc1", attributes: { locale: "en-US", name: "Premium Access" } } } };
        }
        return undefined;
      },
    ],
    async () => {
      const loc = await ascSubscriptionGroupLocalizationCreate("io.tmkch.test", "Premium", "en-US", "Premium Access");
      assert.equal(loc.name, "Premium Access");
      const b = body as { data: { attributes: { locale: string; name: string }; relationships: { subscriptionGroup: { data: { id: string } } } } };
      assert.equal(b.data.attributes.locale, "en-US");
      assert.equal(b.data.relationships.subscriptionGroup.data.id, "grp1");
    }
  );
});

test("ascSubscriptionLocalizationCreate posts locale/name/description and the subscription relationship", async () => {
  clearAppCache();
  let body: unknown;
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptionLocalizations") && init?.method === "POST") {
          body = JSON.parse(init.body as string);
          return { status: 201, body: { data: { id: "sloc1", attributes: { locale: "en-US", name: "Monthly Premium", description: "Unlock everything" } } } };
        }
        return undefined;
      },
    ],
    async () => {
      const loc = await ascSubscriptionLocalizationCreate(
        "io.tmkch.test",
        "Premium",
        "io.tmkch.test.premium.monthly",
        "en-US",
        "Monthly Premium",
        "Unlock everything"
      );
      assert.equal(loc.name, "Monthly Premium");
      const b = body as { data: { relationships: { subscription: { data: { id: string } } } } };
      assert.equal(b.data.relationships.subscription.data.id, "sub1");
    }
  );
});

test("ascSubscriptionLocalizationUpdate patches the existing localization by locale", async () => {
  clearAppCache();
  let patchedId: string | undefined;
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string) =>
        url.includes("/v1/subscriptions/sub1/subscriptionLocalizations")
          ? { status: 200, body: { data: [{ id: "sloc1", attributes: { locale: "en-US", name: "Old name" } }] } }
          : undefined,
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptionLocalizations/sloc1") && init?.method === "PATCH") {
          patchedId = "sloc1";
          return { status: 200, body: { data: { id: "sloc1", attributes: { locale: "en-US", name: "New name" } } } };
        }
        return undefined;
      },
    ],
    async () => {
      const loc = await ascSubscriptionLocalizationUpdate(
        "io.tmkch.test",
        "Premium",
        "io.tmkch.test.premium.monthly",
        "en-US",
        "New name"
      );
      assert.equal(loc.name, "New name");
      assert.equal(patchedId, "sloc1");
    }
  );
});

test("ascSubscriptionLocalizationUpdate throws a clear error when the locale doesn't exist yet", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string) =>
        url.includes("/v1/subscriptions/sub1/subscriptionLocalizations") ? { status: 200, body: { data: [] } } : undefined,
    ],
    async () => {
      await assert.rejects(
        () => ascSubscriptionLocalizationUpdate("io.tmkch.test", "Premium", "io.tmkch.test.premium.monthly", "ja"),
        /no localization for locale "ja"/
      );
    }
  );
});

test("ascSubscriptionPricePointsList filters by territory", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string) =>
        url.includes("/v1/subscriptions/sub1/pricePoints") && url.includes("filter[territory]=USA")
          ? { status: 200, body: { data: [{ id: "pp1", attributes: { customerPrice: "4.99", proceeds: "3.49" } }] } }
          : undefined,
    ],
    async () => {
      const points = await ascSubscriptionPricePointsList("io.tmkch.test", "Premium", "io.tmkch.test.premium.monthly", "USA");
      assert.equal(points.length, 1);
      assert.equal(points[0]?.customerPrice, "4.99");
    }
  );
});

test("ascSubscriptionPriceUpdate posts a direct subscriptionPrices resource — no included/local-id workaround needed", async () => {
  clearAppCache();
  let body: unknown;
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string) =>
        url.includes("/v1/subscriptions/sub1/pricePoints")
          ? { status: 200, body: { data: [{ id: "pp1", attributes: { customerPrice: "4.99" } }] } }
          : undefined,
      (url: string, init) => {
        if (url.endsWith("/v1/subscriptionPrices") && init?.method === "POST") {
          body = JSON.parse(init.body as string);
          return { status: 201, body: { data: { id: "price1" } } };
        }
        return undefined;
      },
    ],
    async () => {
      const result = await ascSubscriptionPriceUpdate("io.tmkch.test", "Premium", "io.tmkch.test.premium.monthly", "4.99", "USA");
      assert.ok(!("dryRun" in result));
      assert.equal(result.customerPrice, "4.99");
      const b = body as {
        data: {
          relationships: {
            subscription: { data: { id: string } };
            territory: { data: { id: string } };
            subscriptionPricePoint: { data: { id: string } };
          };
        };
      };
      assert.equal(b.data.relationships.subscription.data.id, "sub1");
      assert.equal(b.data.relationships.territory.data.id, "USA");
      assert.equal(b.data.relationships.subscriptionPricePoint.data.id, "pp1");
    }
  );
});

async function withTempFile(fn: (filePath: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "appstore-connect-mcp-subscription-test-"));
  const filePath = join(dir, "review.png");
  await writeFile(filePath, Buffer.from("fake-png-bytes"));
  try {
    await fn(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("ascSubscriptionReviewScreenshotGet returns undefined when no review screenshot exists yet", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      groupsListHandler(),
      subsListHandler(),
      (url: string) =>
        url.includes("/v1/subscriptions/sub1?include=appStoreReviewScreenshot")
          ? { status: 200, body: { data: { relationships: {} } } }
          : undefined,
    ],
    async () => {
      const result = await ascSubscriptionReviewScreenshotGet("io.tmkch.test", "Premium", "io.tmkch.test.premium.monthly");
      assert.equal(result, undefined);
    }
  );
});

test("ascSubscriptionReviewScreenshotUpload reserves, uploads chunks, and commits with the relationship pointed at subscriptions", async () => {
  clearAppCache();
  let createBody: unknown;
  let patchBody: unknown;
  let chunkUploaded = false;
  await withTempFile(async (filePath) => {
    await withMockedAsc(
      [
        appHandler(),
        groupsListHandler(),
        subsListHandler(),
        (url: string) =>
          url.includes("/v1/subscriptions/sub1?include=appStoreReviewScreenshot")
            ? { status: 200, body: { data: { relationships: {} } } }
            : undefined,
        (url: string, init) => {
          if (url.endsWith("/v1/subscriptionAppStoreReviewScreenshots") && init?.method === "POST") {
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
          if (url.endsWith("/v1/subscriptionAppStoreReviewScreenshots/shot1") && init?.method === "PATCH") {
            patchBody = JSON.parse(init.body as string);
            return { status: 200, body: { data: { id: "shot1", attributes: { fileName: "review.png", fileSize: 14 } } } };
          }
          return undefined;
        },
      ],
      async () => {
        const result = await ascSubscriptionReviewScreenshotUpload("io.tmkch.test", "Premium", "io.tmkch.test.premium.monthly", filePath);
        assert.equal(result.id, "shot1");
      }
    );
  });

  const create = createBody as { data: { relationships: { subscription: { data: { type: string; id: string } } } } };
  assert.equal(create.data.relationships.subscription.data.type, "subscriptions");
  assert.equal(create.data.relationships.subscription.data.id, "sub1");
  assert.equal(chunkUploaded, true);
  const patch = patchBody as { data: { attributes: { uploaded: boolean; sourceFileChecksum: string } } };
  assert.equal(patch.data.attributes.uploaded, true);
  assert.ok(patch.data.attributes.sourceFileChecksum.length > 0);
});
