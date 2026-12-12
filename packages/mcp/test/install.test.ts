import { describe, expect, it } from "vitest";
import { CLIENTS, installConfig } from "../src/install";
import { MCP_SERVER_VERSION } from "../src/server";

describe("MCP config printer", () => {
  it.each(CLIENTS)("uses the exact local path and opt-in pinned npx for %s", (client) => {
    const path = 'C:\\Program Files\\Groceries\\cli.js';
    const local = installConfig(client, path, MCP_SERVER_VERSION);
    const published = installConfig(client, undefined, MCP_SERVER_VERSION);
    expect(local).toContain(JSON.stringify(path));
    expect(local).not.toContain('"npx"');
    expect(published).toContain(`@azlabsai/groceries-mcp@${MCP_SERVER_VERSION}`);
    if (client === "codex") {
      expect(local).toContain('env_vars = ["AZLABS_API_KEY"]');
      return;
    }
    const config = JSON.parse(local);
    const server = (config.servers ?? config.mcpServers)["azlabs-groceries"];
    expect(server.command).toBe(process.execPath);
    expect(server.args).toEqual([path]);
    if (client === "vscode") expect(config.inputs[0].password).toBe(true);
  });

  it("rejects typos instead of starting a stdio server", () => {
    expect(() => installConfig("other", undefined, "1.0.0")).toThrow("Choose a client");
  });
});
