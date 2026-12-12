import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createGroceryClient, MAX_COMPARE_LIMIT, MAX_SEARCH_LIMIT } from "../src";

const read = (path: string) => JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8"));
const spec = read("openapi/grocery-api-v1.openapi.json");
const fixture = read("examples/automations/compare.synthetic.json");

it("aligns HTTP, TypeScript and automation fields with the bundled schema", async () => {
  for (const [path, max] of [["/compare", MAX_COMPARE_LIMIT], ["/search", MAX_SEARCH_LIMIT]] as const) {
    const params = spec.paths[path].get.parameters;
    expect(params.find((p: { name: string }) => p.name === "limit").schema.maximum).toBe(max);
  }
  const properties = spec.components.schemas.CompareResponse.properties;
  for (const field of Object.keys(fixture)) expect(properties).toHaveProperty(field);
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(fixture, {
    headers: { "X-AZL-Credit-Status": "refund_pending", "X-AZL-Refund-Pending": "1", "X-AZL-Credits-Charged": "1" },
  }));
  const client = createGroceryClient({ apiKey: "fixture", fetch });
  const filters = { maxObservationAgeDays: 0, maxCacheAgeSeconds: 10, requireExact: true, postcode: "7806" };
  const result = await client.compare("Milk", { ...filters, store: "pnp,checkers", limit: 10 });
  expect(result).toMatchObject({ country: "ZA", currency: "ZAR", locationStatus: fixture.locationStatus });
  expect(result.rateLimit).toMatchObject({ creditsRefunded: false, refundPending: true, creditStatus: "refund_pending", creditsCharged: 1 });
  expect(Object.fromEntries(new URL(String(fetch.mock.calls[0]?.[0])).searchParams)).toEqual({
    q: "Milk", country: "za", store: "pnp,checkers", postcode: "7806", limit: "10",
    require_exact: "true", max_observation_age_days: "0", max_cache_age_seconds: "10",
  });
  await client.optimizeBasket({ ...filters, items: ["Milk"] });
  expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({
    items: ["Milk"], postcode: "7806", require_exact: true, max_observation_age_days: 0, max_cache_age_seconds: 10,
  });
  await expect(client.compare("Milk", { limit: 11 })).rejects.toMatchObject({ code: "invalid_limit" });
  await expect(client.search("Milk", { limit: 21 })).rejects.toMatchObject({ code: "invalid_limit" });
  await expect(client.lookupBarcode("12345678", { maxCacheAgeSeconds: -1 })).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(2);
});
