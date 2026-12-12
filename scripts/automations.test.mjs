import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import zapier from "../examples/automations/zapier.js";

const read = (name) => JSON.parse(readFileSync("examples/automations/" + name + ".json", "utf8"));
const fixture = read("compare.synthetic");
const n8n = read("n8n");
const make = read("make");
const inputData = { q: "2L Coke", country: "ZA" };
const authData = { apiKey: "dummy" };
const perform = zapier.creates.compare_groceries.operation.perform;
const url = "https://azlabs.ai/api/v1/grocery/compare";
const parameters = (params) => Object.fromEntries(params.map(({ name, value }) => [name, value]));

test("n8n and Make send the same request with credentials chosen after import", () => {
  const http = n8n.nodes[1];
  assert.equal(n8n.active, false);
  assert.equal(n8n.connections[n8n.nodes[0].name].main[0][0].node, http.name);
  assert.equal(n8n.connections[http.name].main[0][0].node, n8n.nodes[2].name);
  assert.equal(http.parameters.url, url);
  assert.equal(http.parameters.method, "GET");
  assert.equal(http.parameters.genericAuthType, "httpBearerAuth");
  assert.equal(http.credentials, undefined);
  assert.deepEqual(parameters(http.parameters.queryParameters.parameters), inputData);
  const [request, output] = make.flow;
  assert.equal(request.module, "http:MakeRequest");
  assert.equal(request.version, 4);
  assert.equal(request.parameters.authenticationType, "apiKey");
  assert.equal(request.parameters.apiKeyKeychain, undefined);
  assert.equal(request.mapper.url, url);
  assert.equal(request.mapper.method, "get");
  assert.deepEqual(parameters(request.mapper.queryParameters), inputData);
  for (const {name, value} of output.mapper.variables) assert.equal(value, "{{1.data." + name + "}}");
  assert.equal(parameters(output.mapper.variables).storeSelection, "{{1.data.storeSelection}}");
  const fields = parameters(output.mapper.variables);
  assert.equal(fields.recovery, "{{1.data.recovery}}");
  assert.equal(fields.lastKnownPrices, "{{1.data.lastKnownPrices}}");
  for (const name of Object.keys(fixture)) assert.equal(fields[name], "{{1.data." + name + "}}");
  assert.equal(zapier.creates.compare_groceries.operation.outputFields.find((f) => f.key === "fetchedAt").label, "Retrieved at");
  assert.doesNotMatch(JSON.stringify([make, n8n]), /sk-azl-|Bearer /i);
});

for (const data of [fixture, { ...fixture, matches: [], errors: {} }]) {
  test("n8n and Zapier preserve offers, price locations, stock and failures for " + data.matches.length + " matches", async () => {
    const code = new Function("$input", n8n.nodes[2].parameters.jsCode);
    const [item] = code({ first: () => ({ json: data }) });
    const output = await perform({
      request: async (req) => {
        assert.equal(req.method, "GET");
        assert.equal(req.url, url);
        assert.equal(req.headers.Authorization, "Bearer dummy");
        assert.deepEqual(req.params, inputData);
        return { data, throwForStatus() {} };
      },
    }, { inputData, authData });
    assert.deepEqual(output, item.json);
    assert.deepEqual(output, { ...data, noMatches: !data.matches.length, partial: !!Object.keys(data.errors).length });
    if (data.matches.length) {
      assert.deepEqual(output.matches[0].cheapestStores, ["pnp"]);
      assert.deepEqual(output.matches[0].lowestPriceStores, ["woolworths"]);
      assert.equal(output.matches[0].offers[1].stockState, "unknown");
    }
  });
}

test("Zapier rejects missing keys, authentication errors and rate limits", async () => {
  await assert.rejects(perform({}, { inputData, authData: {} }), /Connect/);
  for (const status of [401, 429]) {
    const request = async () => ({ throwForStatus() { throw new Error("HTTP " + status); } });
    await assert.rejects(perform({ request }, { inputData, authData }), new RegExp("HTTP " + status));
  }
});
