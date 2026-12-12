export const CLIENTS = ["claude-code", "claude-desktop", "cursor", "vscode", "codex", "windsurf"] as const;
const name = "azlabs-groceries";

/** Print only. Never read credentials or overwrite an existing client configuration. */
export function installConfig(client: string | undefined, localPath: string | undefined, version: string): string {
  const launch = localPath
    ? { command: process.execPath, args: [localPath] }
    : { command: "npx", args: ["-y", `@azlabsai/groceries-mcp@${version}`] };
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  switch (client) {
    case "codex":
      return [
        `[mcp_servers.${name}]`,
        `command = ${JSON.stringify(launch.command)}`,
        `args = ${JSON.stringify(launch.args)}`,
        'env_vars = ["AZLABS_API_KEY"]',
      ].join("\n");
    case "vscode":
      return json({
        inputs: [{ type: "promptString", id: "azlabs-api-key", description: "AZ Labs API key", password: true }],
        servers: {
          [name]: { type: "stdio", ...launch, env: { AZLABS_API_KEY: "${input:azlabs-api-key}" } },
        },
      });
    case "cursor":
    case "claude-code":
      return json({
        mcpServers: {
          [name]: {
            type: "stdio",
            ...launch,
            env: { AZLABS_API_KEY: client === "cursor" ? "${env:AZLABS_API_KEY}" : "${AZLABS_API_KEY:-}" },
          },
        },
      });
    case "windsurf":
    case "claude-desktop":
      return json({ mcpServers: { [name]: launch } });
    default:
      throw new Error(`Choose a client: ${CLIENTS.join(", ")}`);
  }
}
