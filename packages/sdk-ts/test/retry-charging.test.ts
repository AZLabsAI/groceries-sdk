import { afterEach, describe, expect, it, vi } from "vitest";
import { createGroceryClient } from "../src/client";
import { DEFAULT_TIMEOUT_MS } from "../src/constants";
import type { GroceryClientConfig } from "../src/types";

const ok = () => Response.json({ query: "milk", matches: [], unmatched: {}, errors: {} });
const unavailable = (headers: Record<string, string> = {}) =>
  Response.json({ error: { code: "upstream_error", message: "down" } }, { status: 503, headers });
const networkError = (...codes: string[]) =>
  new TypeError("fetch failed", {
    cause: codes.length > 1 ? { errors: codes.map((code) => ({ code })) } : { code: codes[0] },
  });
// Never answers; rejects only when the client gives up.
const hang: typeof fetch = (_url, init) =>
  new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)));

const client = (fetch: typeof globalThis.fetch, config: Partial<GroceryClientConfig> = {}) =>
  createGroceryClient({ apiKey: "fixture", retryDelayMs: 0, fetch, ...config });

describe("retries of credit-charging requests", () => {
  afterEach(() => vi.useRealTimers());

  it("waits longer than the 20s server budget by default", async () => {
    vi.useFakeTimers();
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    const fetch = vi.fn(hang);
    const settled = vi.fn();
    const result = client(fetch).compare("milk");
    result.catch(settled);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).rejects.toMatchObject({ code: "timeout" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["search", (c: ReturnType<typeof client>) => c.search("milk")],
    ["compare", (c: ReturnType<typeof client>) => c.compare("milk")],
    ["getProduct", (c: ReturnType<typeof client>) => c.getProduct("pnp", "1")],
    ["lookupBarcode", (c: ReturnType<typeof client>) => c.lookupBarcode("6001068127054")],
    ["getPriceHistory", (c: ReturnType<typeof client>) => c.getPriceHistory({ q: "milk", country: "ZA" })],
    ["optimizeBasket", (c: ReturnType<typeof client>) => c.optimizeBasket({ items: ["milk"] })],
    ["comparePayload", (c: ReturnType<typeof client>) => c.comparePayload({ byStore: { pnp: [] } })],
  ])("sends %s once after a timeout", async (_name, call) => {
    const fetch = vi.fn(hang);
    await expect(call(client(fetch, { timeoutMs: 5 }))).rejects.toMatchObject({ code: "timeout" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a dropped connection", () => Promise.reject(networkError("ECONNRESET"))],
    ["an unexplained network error", () => Promise.reject(new TypeError("fetch failed"))],
    ["a mixed connection failure", () => Promise.reject(networkError("ECONNREFUSED", "ECONNRESET"))],
    ["a 5xx without a charge header", async () => unavailable()],
    ["a pending refund", async () => unavailable({ "x-azl-credits-charged": "1", "x-azl-refund-pending": "1" })],
  ])("does not replay %s", async (_name, respond) => {
    const fetch = vi.fn<typeof globalThis.fetch>(respond);
    await expect(client(fetch).compare("milk")).rejects.toBeInstanceOf(Error);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries failures that cost nothing", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(networkError("ECONNREFUSED", "ECONNREFUSED"))
      .mockResolvedValueOnce(unavailable({ "x-azl-credits-charged": "0" }))
      .mockResolvedValueOnce(ok());
    await expect(client(fetch).compare("milk")).resolves.toMatchObject({ query: "milk" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("honors an explicit maxRetries, including timeouts", async () => {
    for (const maxRetries of [0, 1]) {
      const fetch = vi.fn(hang);
      await expect(client(fetch, { timeoutMs: 5, maxRetries }).compare("milk")).rejects.toMatchObject({ code: "timeout" });
      expect(fetch).toHaveBeenCalledTimes(maxRetries + 1);
    }
  });

  it("still retries free reads after a timeout", async () => {
    for (const call of [
      (c: ReturnType<typeof client>) => c.listStores(),
      (c: ReturnType<typeof client>) => c.listStores({ country: "GB" }),
      (c: ReturnType<typeof client>) => c.listWatchlists(),
    ]) {
      const fetch = vi.fn(hang);
      await expect(call(client(fetch, { timeoutMs: 5 }))).rejects.toMatchObject({ code: "timeout" });
      expect(fetch).toHaveBeenCalledTimes(3);
    }
  });
});
