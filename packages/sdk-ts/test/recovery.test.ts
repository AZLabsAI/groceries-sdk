import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createGroceryClient } from "../src";
import { runCli } from "../src/cli";

const fixture = JSON.parse(readFileSync(new URL("../../sdk-py/tests/recovery.json", import.meta.url), "utf8"));
const limits = { "X-AZL-Credits-Refunded": "1", "X-AZL-Credits-Returned": "1", "X-AZL-Credits-Charged": "0" };

function harness(body: object, headers = limits as Record<string, string>, status = 200) {
  let text = "";
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(body, { headers, status }));
  const output = (s: string) => { text += s; };
  return {
    fetch, client: createGroceryClient({ apiKey: "offline", fetch }),
    cli: (...argv: string[]) => runCli(argv, { fetch, env: { AZLABS_API_KEY: "offline" }, stdout: output, stderr: output }),
    text: () => text,
  };
}

it.each(["compare", "search"] as const)("keeps %s alternatives, attribution and stale prices separate", async (command) => {
  const test = harness(fixture);
  const result = await test.client[command]("milk", { country: "FR" });
  expect(result).toMatchObject(fixture);
  expect(result.rateLimit).toMatchObject({ creditsCharged: 0, creditsReturned: 1, creditsRefunded: true });
  expect(await test.cli(command, "milk", "--country", "FR")).toBe(0);
  const text = test.text();
  expect(text).toContain("Requested store unavailable.");
  expect(text).toContain("preview only");
  expect(text).toContain("Alternative (fr_other)");
  expect(text).toContain("Example source credit");
  expect(text).toContain("Last-known prices");
  expect(text).toContain("current stock unknown");
  expect(text).toContain("2026-01-01T09:10:00Z");
  expect(text).not.toMatch(/Cheapest|Lowest price|Saving:/);
  const disabled = harness({ ...fixture, recovery: { reason: "no_results", message: "No match." }, lastKnownPrices: undefined });
  expect(await disabled.cli(command, "milk", "--no-recovery")).toBe(0);
  expect(String(disabled.fetch.mock.calls[0]?.[0])).toContain("recovery=false");
  expect(disabled.text()).not.toContain("Alternative retailers");
});

it("retains last-known prices without a recovery block", async () => {
  const test = harness({ ...fixture, recovery: undefined });
  expect(await test.cli("search", "milk", "--country", "FR")).toBe(0);
  expect(test.text()).toContain("Last-known prices");
  expect(test.text()).not.toContain("Alternative retailers");
});

it.each([0, 1])("does not present %i priced lines as a complete basket", async (itemsFound) => {
  const test = harness({
    items: [], singleStoreOptions: [], optimalSplitBasket: {
      itemsFound, itemsRequested: 2, totalZar: itemsFound * 12, subtotalZar: itemsFound * 12,
      storesUsed: [], lineItems: [], deliveryFeesZar: 0,
    },
  }, { ...limits, "X-AZL-Credits-Charged": String(itemsFound), "X-AZL-Credits-Returned": String(2 - itemsFound) });
  expect(await test.cli("basket", "milk", "tea")).toBe(0);
  expect(test.text()).toContain(itemsFound ? "Partial basket" : "Basket total unavailable");
  expect(test.text()).toContain(itemsFound ? "1 credit charged, 1 credit returned" : "0 credits charged, 2 credits returned");
  expect(test.text()).not.toContain("Optimal split");
});

it("surfaces a 429 attempt limit without replay, upgrade or lost accounting metadata", async () => {
  const test = harness({ error: { code: "attempt_limit_reached", message: "Wait." } },
    { "Retry-After": "60", "X-AZL-Credits-Charged": "0" }, 429);
  expect(await test.cli("compare", "milk", "--json")).toBe(1);
  expect(test.fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(test.text())).toMatchObject({
    error: { code: "attempt_limit_reached", status: 429, retryAfterSeconds: 60 },
    rateLimit: { creditsCharged: 0, retryAfterSeconds: 60 },
  });
});

it("keeps typed product recovery on lookup errors", async () => {
  const test = harness({ error: { code: "not_found", message: "Missing" }, recovery: fixture.recovery }, limits, 404);
  await expect(test.client.getProduct("pnp", "test")).rejects.toMatchObject({ recovery: fixture.recovery });
});
