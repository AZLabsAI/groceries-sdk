#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fileURLToPath } from "node:url";
import { installConfig, CLIENTS } from "./install";
import { createGroceriesMcpServer, MCP_SERVER_NAME, MCP_SERVER_VERSION } from "./server";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));

  if (args.has("--version") || args.has("-v")) {
    process.stdout.write(`${MCP_SERVER_NAME} ${MCP_SERVER_VERSION}\n`);
    return;
  }

  if (args.has("--help") || args.has("-h")) {
    process.stdout.write(
      [
        `${MCP_SERVER_NAME} v${MCP_SERVER_VERSION}`,
        "Official MCP server for the AZ Labs Groceries API: live supermarket prices, basket optimization and barcode matching.",
        "",
        "Usage:",
        "  azlabs-groceries-mcp                     Start the server over stdio",
        "  azlabs-groceries-mcp install <client>    Print configuration without editing files",
        `  Clients: ${CLIENTS.join(", ")}`,
        "  Add --npx for a version-pinned registry launcher instead of the local executable.",
        "",
        "Environment variables:",
        "  AZLABS_API_KEY            API key from https://azlabs.ai/account (aliases: GROCERY_API_KEY, AZLABS_GROCERY_API_KEY)",
        "  GROCERY_API_BASE_URL      Optional base URL override (default: https://azlabs.ai/api/v1/grocery)",
        "",
      ].join("\n"),
    );
    return;
  }

  if (process.argv[2] === "install") {
    if (process.argv.length > 5 || (process.argv[4] && process.argv[4] !== "--npx")) {
      throw new Error("Usage: azlabs-groceries-mcp install <client> [--npx]");
    }
    const localPath = args.has("--npx") ? undefined : fileURLToPath(import.meta.url);
    process.stdout.write(installConfig(process.argv[3], localPath, MCP_SERVER_VERSION) + "\n");
    return;
  }

  const server = createGroceriesMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(
    `[${MCP_SERVER_NAME}] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
