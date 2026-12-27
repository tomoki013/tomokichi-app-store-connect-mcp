import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CONFIRMED_TOOLS } from "../src/security/guard.js";
import { createServer } from "../src/server/mcp.js";
import { clearAppCache } from "../src/utils/resolveApp.js";
import { withMockedAsc } from "./helpers/mockAsc.js";

const APP = { id: "111", attributes: { name: "TestApp", bundleId: "io.tmkch.test", sku: "sku", primaryLocale: "en-US" } };
const GROUP = { id: "grp1", attributes: { referenceName: "Premium" } };
const SUB = { id: "sub1", attributes: { name: "Monthly", productId: "monthly", state: "APPROVED" } };

async function connect(answer: boolean) {
  const dialogs: Array<{ message: string; button?: string }> = [];
  const server = createServer(async (message, button) => {
    dialogs.push({ message, button });
    return answer;
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, dialogs };
}

/** Subscription endpoints, with every write recorded. */
function subscriptionApi(writes: string[]) {
  return [
    (url: string, init?: RequestInit) => {
      if (init?.method && init.method !== "GET") {
        writes.push(`${init.method} ${new URL(url).pathname}`);
        return { status: 201, body: { data: { id: "new" } } };
      }
      return undefined;
    },
    (url: string) => (url.includes("/v1/apps?filter") ? { status: 200, body: { data: [APP] } } : undefined),
    (url: string) => (url.includes("/apps/111/subscriptionGroups") ? { status: 200, body: { data: [GROUP] } } : undefined),
    (url: string) => (url.includes("/grp1/subscriptions") ? { status: 200, body: { data: [SUB] } } : undefined),
    (url: string) =>
      url.includes("/sub1/pricePoints")
        ? { status: 200, body: { data: [{ id: "pp1", attributes: { customerPrice: "4.99" } }] } }
        : undefined,
  ];
}

const price = { appId: "io.tmkch.test", groupId: "Premium", subscriptionId: "monthly", customerPrice: "4.99", territory: "JPN" };

test("every tool declares annotations, and only [Read] tools are read-only", async () => {
  const { client } = await connect(false);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 78);
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, tool.title?.startsWith("[Read]"), tool.name);
    if (!tool.annotations?.readOnlyHint) assert.equal(typeof tool.annotations?.destructiveHint, "boolean", tool.name);
  }
  for (const name of Object.keys(CONFIRMED_TOOLS)) assert.ok(tools.some((tool) => tool.name === name), name);
});

test("a refused dialog writes nothing for every confirmed tool", async () => {
  const args: Record<string, Record<string, unknown>> = {
    asc_beta_group_add_build: { appId: "a", group: "g", buildId: "1" },
    asc_beta_tester_add: { appId: "a", group: "g", email: "t@example.com" },
    asc_beta_tester_remove: { appId: "a", group: "g", email: "t@example.com" },
    asc_review_submission_cancel: { appId: "a" },
    asc_screenshot_delete: { screenshotId: "s1" },
    asc_screenshot_set_replace: { appId: "a", version: "1.0", locale: "ja", screenshotDisplayType: "APP_IPHONE_67", filePaths: ["/x.png"] },
  };
  const { client, dialogs } = await connect(false);
  let requests = 0;
  await withMockedAsc([() => { requests += 1; return undefined; }], async () => {
    for (const [name, input] of Object.entries(args)) {
      const result = await client.callTool({ name, arguments: input });
      assert.equal(result.isError, true, name);
      assert.match(JSON.stringify(result.content), /Nothing was changed/, name);
    }
  });
  assert.equal(requests, 0);
  assert.equal(dialogs.length, Object.keys(args).length);
});

test("a price change shows its preview, and is written only after the click", async () => {
  for (const answer of [false, true]) {
    clearAppCache();
    const writes: string[] = [];
    const { client, dialogs } = await connect(answer);
    await withMockedAsc(subscriptionApi(writes), async () => {
      const result = await client.callTool({ name: "asc_subscription_price_update", arguments: price });
      assert.equal(result.isError ?? false, !answer);
    });
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0]?.button, "Change price");
    assert.match(dialogs[0]?.message ?? "", /Monthly[\s\S]*JPN[\s\S]*4\.99/);
    assert.deepEqual(writes, answer ? ["POST /v1/subscriptionPrices"] : []);
  }
});

test("dryRun never asks and never writes", async () => {
  clearAppCache();
  const writes: string[] = [];
  const { client, dialogs } = await connect(true);
  await withMockedAsc(subscriptionApi(writes), async () => {
    const result = await client.callTool({ name: "asc_subscription_price_update", arguments: { ...price, dryRun: true } });
    assert.match(JSON.stringify(result.content), /dryRun/);
  });
  assert.equal(dialogs.length, 0);
  assert.deepEqual(writes, []);
});

test("a failed preview is returned without asking", async () => {
  clearAppCache();
  const writes: string[] = [];
  const { client, dialogs } = await connect(true);
  await withMockedAsc(subscriptionApi(writes), async () => {
    const result = await client.callTool({ name: "asc_subscription_price_update", arguments: { ...price, customerPrice: "4.98" } });
    assert.equal(result.isError, true);
  });
  assert.equal(dialogs.length, 0);
  assert.deepEqual(writes, []);
});

test("asc_version_update asks only when it changes when the version goes live", () => {
  const when = CONFIRMED_TOOLS.asc_version_update?.when;
  assert.equal(when?.({ copyright: "2026" }), false);
  assert.equal(when?.({ releaseType: "AFTER_APPROVAL" }), true);
  assert.equal(when?.({ earliestReleaseDate: "2027-01-01T00:00:00Z" }), true);
});
