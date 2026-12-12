# Connect a coding assistant

The server runs locally over stdio. With Node 18+, print a configuration that launches the published npm package.

```sh
npx -y @azlabsai/groceries-mcp@1.0.0 install cursor --npx
```

For price history, recovery, price filters and partial refund details, build from source with Node 22+ instead.

```sh
git clone https://github.com/AZLabsAI/groceries-sdk.git
cd groceries-sdk
npm ci
npm run build
node packages/mcp/dist/cli.js install cursor
```

Change `cursor` to the name in the first column. Merge the output into your existing file and restart the client. The npm command pins the published version. The source command uses absolute paths, so rerun it if you move the checkout.

| Client argument | File | How to supply a key for live requests |
| --- | --- | --- |
| `cursor` | `~/.cursor/mcp.json` | Launch Cursor with `AZLABS_API_KEY` set. |
| `claude-code` | Project `.mcp.json` | Start Claude Code from a shell with `AZLABS_API_KEY` set. Approve the project server when prompted. |
| `claude-desktop` | Claude Desktop developer settings, Edit Config | Use a private launcher that supplies the environment variable if the app cannot inherit it. |
| `vscode` | Workspace `.vscode/mcp.json` | Enter the key in the masked prompt. |
| `codex` | `~/.codex/config.toml` | Start Codex with `AZLABS_API_KEY` set. The table forwards it by name. |
| `windsurf` | `~/.codeium/windsurf/mcp_config.json` | Launch with the key in the server's environment. |

For example, print the Codex configuration for the npm release with this command.

```sh
npx -y @azlabsai/groceries-mcp@1.0.0 install codex --npx
```

## Check the connection

Ask your assistant to **call `get_grocery_starters` with country `DE` and show the first comparison query and currency**. The result should contain EUR and a German product query. This tool runs offline. You can also call `parse_grocery_cart` with a sample cart. For a key-free check in a client that prompts for credentials, omit the generated `env` and `inputs` fields for that check.

For live calls, get a [key](https://azlabs.ai/account) and keep it in the client's private environment. Never paste a key into chat or commit it to project settings. If a client starts without your shell environment, a user-only launch script can load the key from your secret manager and then execute the printed command with its arguments.

## Try a live comparison

> Call list_grocery_stores for ZA. Then compare 2L Coke in Gauteng with compare_grocery_prices. For each matching pack, show the cheapest confirmed in-stock offer and any cheaper offer with unknown stock. Show member prices separately. Include the pricing location, observation time and any retailer errors.

Change the country and query together using the [22 market guides](https://azlabs.ai/guides/grocery-api-integration). Use `area` only for South Africa. [Dated datasets](https://azlabs.ai/groceries/datasets) and the [basket index](https://azlabs.ai/groceries/basket-index) describe past observations. Check current offers before recommending a store.
