import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadDotEnvIfPresent } from "./auth/config.js";
import { createServer } from "./server/mcp.js";

async function main(): Promise<void> {
  loadDotEnvIfPresent();

  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(
    "tomokichi-app-store-connect-mcp server failed to start:",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
