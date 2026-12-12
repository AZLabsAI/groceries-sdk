import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const manifest = (p) => JSON.parse(readFileSync(p, "utf8"));
const sdk = manifest("packages/sdk-ts/package.json");
const mcp = manifest("packages/mcp/package.json");
const server = manifest("packages/mcp/server.json");
const cli = "dist/cli.js";
const lock = manifest("package-lock.json");
for (const [key, pkg] of Object.entries(lock.packages)) {
  if (!key.startsWith("node_modules/") || pkg.link) continue;
  const source = new URL(pkg.resolved);
  assert.equal(source.origin, "https://registry.npmjs.org", key);
  assert.ok(!source.username && !source.password && !source.search, key);
  assert.match(pkg.integrity, /^sha512-/, key);
}
for (const pkg of [sdk, mcp]) {
  assert.equal(lock.packages["node_modules/" + pkg.name].resolved, pkg.repository.directory);
  assert.equal(lock.packages[pkg.repository.directory].version, pkg.version);
  assert.equal(pkg.repository.url, "git+https://github.com/AZLabsAI/groceries-sdk.git");
}
assert.equal(mcp.version, sdk.version);
assert.equal(manifest("package.json").version, sdk.version);
assert.equal(lock.packages[""].version, sdk.version);
assert.equal(lock.packages["packages/mcp"].dependencies[sdk.name], mcp.dependencies[sdk.name]);
assert.equal(mcp.dependencies[sdk.name], "^" + sdk.version);
assert.equal(server.name, mcp.mcpName);
assert.equal(server.version, mcp.version);
assert.equal(server.packages[0].identifier, mcp.name);
assert.equal(server.packages[0].version, mcp.version);
assert.deepEqual(readFileSync("dist/cli.mjs"), readFileSync("packages/sdk-ts/" + cli));
const staging = mkdtempSync(join(tmpdir(), "grocery consumer "));
const run = (command, args) => execFileSync(command, args, { cwd: staging, encoding: "utf8" });
const archives = [sdk, mcp].map((pkg) =>
  resolve("release", pkg.name.slice(1).replace("/", "-") + "-" + pkg.version + ".tgz"),
);

try {
  writeFileSync(join(staging, "package.json"), '{"private":true}');
  run(process.execPath, [process.env.npm_execpath, "install", "--ignore-scripts", "--no-audit", "--no-fund", ...archives]);
  const path = (pkg) => join(staging, "node_modules", pkg.name, cli);
  for (const pkg of [sdk, mcp]) {
    const installed = manifest(join(staging, "node_modules", pkg.name, "package.json"));
    assert.equal(installed.version, pkg.version);
    assert.equal(installed.name, pkg.name);
    assert.ok(run(process.execPath, [path(pkg), "--version"]).includes(pkg.version));
  }
  for (const expr of [`require("${sdk.name}")`, `(await import("${sdk.name}"))`]) {
    const mode = expr.startsWith("require") ? "commonjs" : "module";
    assert.equal(run(process.execPath, ["--input-type=" + mode, "-e",
      `const sdk = ${expr}; const client = sdk.createGroceryClient({ apiKey: "offline" });
       for (const method of ["getPriceHistory", "listWatchlists", "updateWatchlist", "deleteWatchlist", "createWatchlist"]) {
         if (typeof client[method] !== "function") throw new Error(method);
       }
       console.log(sdk.getMarketStarters("DE").currency)`]).trim(), "EUR");
  }
  const starter = JSON.parse(run(process.execPath, [path(sdk), "starters", "--country", "DE", "--json"]));
  const config = JSON.parse(run(process.execPath, [path(mcp), "install", "claude-desktop"]));
  const client = new Client({ name: "package-smoke", version: sdk.version });
  try {
    await client.connect(new StdioClientTransport(config.mcpServers["azlabs-groceries"]));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 10);
    assert.equal(tools.find((tool) => tool.name === "get_grocery_price_history")?.annotations.readOnlyHint, true);
    assert.ok(!tools.some((tool) => tool.name.includes("watchlist")));
    assert.equal((await client.listResources()).resources.length, 2);
    const spec = await client.readResource({ uri: "azlabs://grocery/openapi" });
    assert.deepEqual(JSON.parse(spec.contents[0].text), manifest("openapi/grocery-api-v1.openapi.json"));
    const examples = await client.callTool({ name: "get_grocery_starters", arguments: { country: "DE" } });
    assert.deepEqual(JSON.parse(examples.content[0].text), starter);
  } finally {
    await client.close();
  }
  console.log("Packed ESM, CommonJS, CLI and MCP passed. 10 tools, 2 resources and matching offline starters.");
} finally {
  rmSync(staging, { recursive: true, force: true });
}
