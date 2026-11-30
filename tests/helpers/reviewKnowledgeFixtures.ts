import type { RouteHandler } from "./mockAsc.js";
import { APP } from "./preflightFixtures.js";

/** Extra handlers asc_app_review_preflight needs beyond asc_release_preflight's own set. */
export function buildAppContextHandlers(
  options: { iapCount?: number; subscriptionGroupCount?: number } = {}
): RouteHandler[] {
  const iapCount = options.iapCount ?? 0;
  const subscriptionGroupCount = options.subscriptionGroupCount ?? 0;

  return [
    (url) =>
      url.includes(`/v1/apps/${APP.id}/inAppPurchasesV2`)
        ? {
            status: 200,
            body: {
              data: Array.from({ length: iapCount }, (_, i) => ({
                id: `iap${i}`,
                attributes: { productId: `io.tmkch.test.iap${i}`, name: `IAP ${i}`, inAppPurchaseType: "CONSUMABLE", state: "APPROVED" },
              })),
            },
          }
        : undefined,
    (url) =>
      url.includes(`/v1/apps/${APP.id}/subscriptionGroups`)
        ? {
            status: 200,
            body: {
              data: Array.from({ length: subscriptionGroupCount }, (_, i) => ({
                id: `sg${i}`,
                attributes: { referenceName: `Group ${i}` },
              })),
            },
          }
        : undefined,
  ];
}
