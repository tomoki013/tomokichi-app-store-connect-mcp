import { test } from "node:test";
import assert from "node:assert/strict";
import { withMockedAsc } from "./helpers/mockAsc.js";
import { ascAvailabilityGet, ascAvailabilityUpdate } from "../src/tools/availability/service.js";
import { clearAppCache } from "../src/utils/resolveApp.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const TERRITORIES = { data: [{ id: "JPN" }, { id: "USA" }, { id: "GBR" }, { id: "CAN" }] };

function appHandler() {
  return (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined);
}

test("ascAvailabilityUpdate rejects unknown territory codes before writing anything", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      (url: string) => (url.includes("/v1/territories") ? { status: 200, body: TERRITORIES } : undefined),
    ],
    async () => {
      await assert.rejects(
        () => ascAvailabilityUpdate("io.tmkch.test", ["JPN", "ATLANTIS"], false, false),
        /Unknown territory code/
      );
    }
  );
});

test('ascAvailabilityUpdate expands ["ALL"] to every known territory', async () => {
  clearAppCache();
  let postBody: unknown;
  await withMockedAsc(
    [
      appHandler(),
      (url: string) => (url.includes("/v1/territories") ? { status: 200, body: TERRITORIES } : undefined),
      (url: string) =>
        url.includes("/relationships/appAvailabilityV2") ? { status: 200, body: { data: { id: "avail1" } } } : undefined,
      (url: string) =>
        url === "https://api.appstoreconnect.apple.com/v2/appAvailabilities/avail1"
          ? { status: 200, body: { data: { attributes: { availableInNewTerritories: false } } } }
          : undefined,
      (url: string) =>
        url.includes("/territoryAvailabilities")
          ? {
              status: 200,
              body: {
                data: TERRITORIES.data.map((t) => ({
                  id: `ta-${t.id}`,
                  attributes: { available: true },
                  relationships: { territory: { data: { id: t.id } } },
                })),
              },
            }
          : undefined,
      (url: string, init) => {
        if (url.endsWith("/v2/appAvailabilities") && init?.method === "POST") {
          postBody = JSON.parse(init.body as string);
          return { status: 201, body: { data: { id: "avail1" } } };
        }
        return undefined;
      },
    ],
    async () => {
      await ascAvailabilityUpdate("io.tmkch.test", ["ALL"], false, false);
      const territoryIds = (
        postBody as { data: { relationships: { territoryAvailabilities: { data: Array<{ relationships: { territory: { data: { id: string } } } }> } } } }
      ).data.relationships.territoryAvailabilities.data.map((t) => t.relationships.territory.data.id);
      assert.deepEqual(territoryIds.sort(), ["CAN", "GBR", "JPN", "USA"]);
    }
  );
});

test("ascAvailabilityGet reports configured:false when the app has no availability resource yet", async () => {
  clearAppCache();
  await withMockedAsc(
    [
      appHandler(),
      (url: string) =>
        url.includes("/relationships/appAvailabilityV2") ? { status: 200, body: { data: null } } : undefined,
    ],
    async () => {
      const result = await ascAvailabilityGet("io.tmkch.test");
      assert.equal(result.configured, false);
      assert.deepEqual(result.territories, []);
    }
  );
});
