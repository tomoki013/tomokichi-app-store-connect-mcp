import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascPricingGet, ascPricingSetFree } from "../src/tools/pricing/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };

function appHandler() {
  return (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined);
}

test("ascPricingGet reports configured:false when no price schedule exists", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      (url: string) => (url.includes("/relationships/appPriceSchedule") ? { status: 200, body: { data: null } } : undefined),
    ],
    async () => {
      const result = await ascPricingGet("io.tmkch.test");
      assert.equal(result.configured, false);
      assert.equal(result.isFree, null);
    }
  );
});

test("ascPricingSetFree dryRun does not create a price schedule", async () => {
  clearAppCache();
  let postCalled = false;
  await withMockedAsc(
    [
      appHandler(),
      (url: string) => (url.includes("/relationships/appPriceSchedule") ? { status: 200, body: { data: null } } : undefined),
      (url: string, init) => {
        if (url.endsWith("/v1/appPriceSchedules") && init?.method === "POST") {
          postCalled = true;
          return { status: 201, body: { data: { id: "sched1" } } };
        }
        return undefined;
      },
    ],
    async () => {
      const result = await ascPricingSetFree("io.tmkch.test", "USA", true);
      assert.equal(postCalled, false);
      assert.equal((result as { dryRun: boolean }).dryRun, true);
    }
  );
});

test("ascPricingSetFree finds the $0 price point and schedules it", async () => {
  clearAppCache();
  let scheduleBody: unknown;
  await withMockedAsc(
    [
      appHandler(),
      (url: string) =>
        url.includes("/appPricePoints?filter[territory]=USA")
          ? {
              status: 200,
              body: {
                data: [
                  { id: "pp-paid", attributes: { customerPrice: "0.99" } },
                  { id: "pp-free", attributes: { customerPrice: "0.00" } },
                ],
              },
            }
          : undefined,
      (url: string, init) => {
        if (url.endsWith("/v1/appPriceSchedules") && init?.method === "POST") {
          scheduleBody = JSON.parse(init.body as string);
          return { status: 201, body: { data: { id: "sched1" } } };
        }
        return undefined;
      },
      (url: string) => (url.includes("/relationships/appPriceSchedule") ? { status: 200, body: { data: { id: "sched1" } } } : undefined),
      (url: string) =>
        url.includes("/appPriceSchedules/sched1/relationships/baseTerritory")
          ? { status: 200, body: { data: { id: "USA" } } }
          : undefined,
      (url: string) =>
        url.includes("/appPriceSchedules/sched1/manualPrices")
          ? { status: 200, body: { data: [{ id: "price1", relationships: { appPricePoint: { data: { id: "pp-free" } } } }], included: [{ type: "appPricePoints", id: "pp-free", attributes: { customerPrice: "0.00" } }] } }
          : undefined,
    ],
    async () => {
      const result = await ascPricingSetFree("io.tmkch.test", "USA", false);
      const body = scheduleBody as {
        data: { relationships: { manualPrices: { data: Array<{ id: string; type: string }> } } };
        included: Array<{ id: string; type: string; relationships: { appPricePoint: { data: { id: string } } } }>;
      };
      const manualPrices = body.data.relationships.manualPrices.data;
      assert.equal(manualPrices.length, 1);
      assert.equal(manualPrices[0]?.type, "appPrices");
      // manualPrices must reference a resource declared in `included`, not the price point id directly
      // (referencing the price point id directly is the exact shape that produced Apple's 409
      // "appPricePoint relationship required").
      const includedPrice = body.included.find((i) => i.id === manualPrices[0]?.id);
      assert.ok(includedPrice, "manualPrices entry must be declared in the request's included array");
      assert.equal(includedPrice?.type, "appPrices");
      assert.equal(includedPrice?.relationships.appPricePoint.data.id, "pp-free");
      assert.equal((result as { isFree: boolean }).isFree, true);
    }
  );
});

test("ascPricingGet treats a 404 on the appPriceSchedule relationship as not-yet-configured, not an error", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      (url: string) =>
        url.includes("/relationships/appPriceSchedule")
          ? { status: 404, body: { errors: [{ status: "404", title: "Not Found" }] } }
          : undefined,
    ],
    async () => {
      const result = await ascPricingGet("io.tmkch.test");
      assert.equal(result.configured, false);
      assert.equal(result.isFree, null);
    }
  );
});

test("ascPricingSetFree dryRun does not hit the network with a 404 for an app whose pricing was never opened in ASC", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      (url: string) =>
        url.includes("/relationships/appPriceSchedule")
          ? { status: 404, body: { errors: [{ status: "404", title: "Not Found" }] } }
          : undefined,
    ],
    async () => {
      const result = await ascPricingSetFree("io.tmkch.test", "USA", true);
      assert.equal((result as { dryRun: boolean }).dryRun, true);
    }
  );
});
