import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { guardTools } from "../security/guard.js";
import { confirmDestructiveAction } from "../security/confirm.js";
import { registerAppTools } from "../tools/apps/index.js";
import { registerBuildTools } from "../tools/builds/index.js";
import { registerUploadTools } from "../tools/uploads/index.js";
import { registerTestFlightTools } from "../tools/testflight/index.js";
import { registerVersionTools } from "../tools/versions/index.js";
import { registerMetadataTools } from "../tools/metadata/index.js";
import { registerScreenshotTools } from "../tools/screenshots/index.js";
import { registerSubmissionTools } from "../tools/submissions/index.js";
import { registerReviewTools } from "../tools/review/index.js";
import { registerAgeRatingTools } from "../tools/ageRating/index.js";
import { registerBuildWaitTools } from "../tools/buildWait/index.js";
import { registerAppInfoTools } from "../tools/appInfo/index.js";
import { registerAvailabilityTools } from "../tools/availability/index.js";
import { registerPricingTools } from "../tools/pricing/index.js";
import { registerContentRightsTools } from "../tools/contentRights/index.js";
import { registerReleaseSyncTools } from "../tools/releaseSync/index.js";
import { registerReleasePreflightTools } from "../tools/releasePreflight/index.js";
import { registerIapTools } from "../tools/iap/index.js";
import { registerSubscriptionTools } from "../tools/subscriptions/index.js";
import { registerAppReviewPreflightTools } from "../tools/appReviewPreflight/index.js";
import { registerReviewIncidentTools } from "../tools/reviewIncidents/index.js";

/**
 * This server covers App Store Connect only. Xcode operations (build, test,
 * archive, project editing) are out of scope by design — use Apple's
 * official Xcode MCP (`xcrun mcpbridge`) for those. See CLAUDE.md.
 */
export function createServer(
  /** Injectable for tests only. */
  confirmFn: typeof confirmDestructiveAction = confirmDestructiveAction
): McpServer {
  const server = new McpServer({
    name: "tomokichi-app-store-connect-mcp",
    version: "0.4.0",
  });
  guardTools(server, confirmFn);

  registerAppTools(server);
  registerBuildTools(server);
  registerUploadTools(server);
  registerTestFlightTools(server);
  registerVersionTools(server);
  registerMetadataTools(server);
  registerScreenshotTools(server);
  registerSubmissionTools(server);
  registerReviewTools(server);
  registerAgeRatingTools(server);
  registerBuildWaitTools(server);
  registerAppInfoTools(server);
  registerAvailabilityTools(server);
  registerPricingTools(server);
  registerContentRightsTools(server);
  registerReleaseSyncTools(server);
  registerReleasePreflightTools(server);
  registerIapTools(server);
  registerSubscriptionTools(server);
  registerAppReviewPreflightTools(server);
  registerReviewIncidentTools(server);

  return server;
}
