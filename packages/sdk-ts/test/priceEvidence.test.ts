import { describe, expect, it } from "vitest";
import { formatPriceEvidence, priceSourceLabel } from "../src";
import { runCli } from "../src/cli";

const evidence = {
  sourceKind: "observation",
  observedAt: "2026-03-03",
  fetchedAt: "2026-11-30T10:00:00Z",
  cacheStatus: "stale",
  cacheAgeSeconds: 3600,
  priceLocation: "Market A",
} as const;
const product = {
  ...evidence, store: "pnp", storeName: "Pick n Pay", productId: "x1", name: "Milk 2L",
  price: 20, stockState: "unknown", inStock: false, promotions: [],
};
const storeSelection = { postcode: "7806", applied: { pnp: "Constantia" }, defaultsUsed: { checkers: "Rondebosch" } };

describe("price evidence", () => {
  it("keeps historical, advertised, cached and unknown prices distinct", () => {
    expect(formatPriceEvidence({ sourceKind: "observation", fetchedAt: evidence.fetchedAt }))
      .toBe("Historical observation · observation date unknown · retrieved 2026-11-30T10:00:00Z");
    expect(formatPriceEvidence({ sourceKind: "promotion", cacheStatus: "cached", cacheAgeSeconds: 0 }))
      .toBe("Advertised promotion · Cached (0s old)");
    expect(formatPriceEvidence({ sourceKind: "sample" })).toBe("Saved example");
    expect(formatPriceEvidence({ priceObservedAt: "2026-02-02" })).toBe("Source unknown · observed 2026-02-02");
    expect(formatPriceEvidence({ observedAt: null, priceObservedAt: "2026-02-02" })).toBe("Source unknown");
    expect(formatPriceEvidence({ sourceKind: "catalogue", cacheStatus: "miss" })).toBe("Retailer catalogue");
    expect(priceSourceLabel("mixed")).toBe("Multiple price sources");
  });

  it("forwards branch inputs and prints source evidence on product, search, compare, basket and cart results", async () => {
    const offer = { ...product, unitPriceZar: 20, lineTotalZar: 20 };
    const fixtures: Record<string, object> = {
      "/products": { product },
      "/search": { stores: ["pnp"], products: [product], storeSelection },
      "/compare": { matches: [{ name: product.name, offers: [product], cheapestStores: [], lowestPriceStores: ["pnp"] }], storeSelection },
      "/optimize-basket": {
        storeSelection, items: [{ query: "Milk 2L", quantity: 1, bestOffer: offer, offersByStore: { pnp: offer } }],
        singleStoreOptions: [], optimalSplitBasket: { storesUsed: ["pnp"], lineItems: [{ quantity: 1, chosenOffer: offer }] },
      },
    };
    for (const argv of [
      ["product", "pnp", "x1"], ["search", "milk"], ["compare", "milk"], ["basket", "Milk 2L"],
      ["audit-cart"], ["audit-cart", "--retailers", "pnp"],
    ]) {
      let out = "";
      const inputs: Record<string, string>[] = [];
      const status = await runCli([...argv, "--postcode", "7806", "--store-id", "WC21", "--area", "western-cape"], {
        env: { AZLABS_API_KEY: "test" }, stdout: (s) => { out += s; }, stderr: () => {},
        stdin: async () => "Your cart (1)\nMilk 2L\nR20.00\nCart total R20.00",
        fetch: async (url, init) => {
          const { pathname, searchParams } = new URL(String(url));
          inputs.push(init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(searchParams));
          return new Response(JSON.stringify(fixtures[pathname.replace("/api/v1/grocery", "")]));
        },
      });
      expect(status, argv.join(" ")).toBe(0);
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toMatchObject({ postcode: "7806", store_id: "WC21", area: "western-cape" });
      expect(inputs[0]).not.toHaveProperty("storeId");
      expect(out).toContain(formatPriceEvidence(evidence));
      if (argv[0] !== "product") {
        expect(out).toContain("pnp (applied): Constantia");
        expect(out).toContain("checkers (reference): Rondebosch");
      }
    }
  });
});
