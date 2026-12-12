import { describe, expect, it, vi } from "vitest";
import { AzLabsValidationError, GroceryClient, type PriceHistoryResponse } from "../src";
import { runCli } from "../src/cli";

const history: PriceHistoryResponse = {
  country: "ZA", currency: "ZAR", stores: ["pnp"], from: "2026-01-01", to: "2026-01-31", truncated: true,
  points: [{
    country: "ZA", currency: "ZAR", store: "pnp", area: "western-cape", priceLocation: "Market A",
    productId: "fixture-1", name: "Test milk", size: "2l", price: 30, memberPrice: 28, oldPrice: null,
    promotions: [], sourceKind: "catalogue", observedAt: null, fetchedAt: "2026-01-10T12:00:00Z",
    date: "2026-01-10", stockState: "unknown", origin: "basket", basketItemId: "milk",
  }],
};

describe("grocery history and watchlists", () => {
  it("encodes exact filters without request metadata, preserving source and quota", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(history, { headers: { "x-azl-credits-charged": "1" } }));
    const client = new GroceryClient({ apiKey: "test", fetch });
    const result = await client.getPriceHistory({
      productId: "fixture-1", country: "za", store: "pnp", area: "western-cape",
      priceLocation: "Market A", size: "2l", from: "2026-01-01", to: "2026-01-31", limit: 2,
    });
    const url = new URL(String(fetch.mock.lastCall?.[0]));
    expect(url.pathname).toBe("/api/v1/grocery/price-history");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      productId: "fixture-1", country: "ZA", store: "pnp", area: "western-cape",
      priceLocation: "Market A", size: "2l", from: "2026-01-01", to: "2026-01-31", limit: "2",
    });
    expect(result).toMatchObject({ ...history, rateLimit: { creditsCharged: 1 } });
    await expect(client.getPriceHistory({ q: " " })).rejects.toBeInstanceOf(AzLabsValidationError);
    // @ts-expect-error Untyped callers can send both values.
    await expect(client.getPriceHistory({ q: "milk", productId: "fixture-1" })).rejects.toBeInstanceOf(AzLabsValidationError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reads history in the CLI, distinguishes public data and rejects ambiguous filters", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(history));
    let output = "";
    const io = { env: { AZLABS_API_KEY: "test" }, fetch, stdout: (s: string) => { output += s; }, stderr: () => {} };
    for (const args of [["history"], ["history", "milk", "--product-id", "a"], ["history", "milk", "--limit", "501"], ["watchlists"]]) {
      expect(await runCli(args, io)).toBe(2);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(await runCli(["history", "test milk", "--retailers", "pnp", "--from", "2026-01-01"], io)).toBe(0);
    expect(new Headers(fetch.mock.lastCall?.[1]?.headers).get("X-AZLabs-Client")).toBe("cli");
    expect(String(fetch.mock.lastCall?.[0])).toContain("q=test+milk&store=pnp&from=2026-01-01");
    expect(output).toContain("Public basket edition");
    expect(output).toContain("member ZAR 28");
    expect(output).toContain("Results truncated");
    expect(output).not.toContain("observed 2026-01-10");
    output = "";
    expect(await runCli(["history", "--product-id", "fixture-1", "--price-location", "Market A", "--json"], io)).toBe(0);
    expect(JSON.parse(output).points).toEqual(history.points);
  });

  it("sends watchlist writes as JSON, retaining false and explicit empty arrays", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_, init) => Response.json(
      init?.method === "DELETE" ? { deleted: true } : init?.method === "GET" ? { monitoringEnabled: false, watchlists: [] } : { watchlist: { id: "test" } },
    ));
    const client = new GroceryClient({ apiKey: "test", fetch });
    expect((await client.listWatchlists()).monitoringEnabled).toBe(false);
    const create = { name: "Example", items: [{ store: "pnp", productId: "test" }] };
    const patch = { id: "test", expectedUpdatedAt: "2026-01-01T00:00:00Z", enabled: false, items: [] };
    const remove = { id: patch.id, expectedUpdatedAt: patch.expectedUpdatedAt };
    await client.createWatchlist(create);
    await client.updateWatchlist(patch);
    expect((await client.deleteWatchlist(remove)).deleted).toBe(true);
    expect(fetch.mock.calls.map(([url, init]) => {
      expect(String(url)).toMatch(/\/watchlists$/);
      if (init?.body) expect(new Headers(init.headers).get("content-type")).toBe("application/json");
      return [init?.method, init?.body && JSON.parse(String(init.body))];
    })).toEqual([["GET", undefined], ["POST", create], ["PATCH", patch], ["DELETE", remove]]);
  });

  it("never retries watchlist writes after transient failures or stale revisions", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new TypeError("response lost"))
      .mockResolvedValueOnce(Response.json({ error: { code: "stale_watchlist" } }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }));
    const client = new GroceryClient({ apiKey: "test", fetch, retryDelayMs: 0, maxRetries: 3 });
    await expect(client.createWatchlist({ name: "Test" })).rejects.toMatchObject({ code: "network_error" });
    await expect(client.updateWatchlist({ id: "test", enabled: false })).rejects.toMatchObject({ code: "stale_watchlist" });
    await expect(client.deleteWatchlist({ id: "test" })).rejects.toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
