import { describe, expect, it, vi } from "vitest";
import { auditCart, createGroceryClient, pastedCartDifference } from "../src";
import { formatCartAudit } from "../src/cli";

const milk = {
  name: "Milk 2L", store: "pnp", storeName: "Pick n Pay", productId: "milk-2l",
  price: 30, memberPrice: 12, promotions: [], inStock: true, stockState: "in_stock",
  sourceKind: "catalogue", locationStatus: "exact",
};
const cart = "Your cart (1)\nMilk 2L\nR40.00\nCart total R40.00";
const stores = ["pnp", "checkers"];
function setup(response: object) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({
    currency: "ZAR", country: "ZA", errors: {}, unmatched: {}, ...response,
  }, { headers: { "X-AZL-Credits-Charged": "1" } }));
  return { fetch, client: createGroceryClient({ apiKey: "dummy", fetch }) };
}

describe("cart savings", () => {
  it("uses the exact item and shelf price even when a different group or loyalty price is cheaper", async () => {
    const { client, fetch } = setup({
      matches: [
        { size: "1L", offers: [{ ...milk, name: "Milk 1L", price: 5 }] },
        { size: "2L", offers: [milk] },
      ],
      unmatched: { checkers: [{ ...milk, store: "checkers", name: "Milk Strawberry 2L", price: 2 }] },
    });
    const audit = await auditCart(client, cart, { retailers: stores, includeDeliveryFees: true });
    expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.get("store")).toBe("pnp,checkers");
    expect(audit.lines[0]?.potentialSavingVsPasted).toBe(10);
    expect(audit.lines[0]?.bestOffer).toMatchObject({ unitPriceZar: 30, memberPrice: 12 });
    expect(audit.lines[0]?.offersByStore.checkers).toBeUndefined();
    expect(pastedCartDifference(audit, audit.optimalSplitBasket)).toBe(10);
    expect(pastedCartDifference(audit, audit.singleStoreOptions[1]!)).toBeNull();
    expect(formatCartAudit(audit)).toContain("save R10.00 before delivery");
  });

  it.each([
    { stockState: "unknown" }, { inStock: false }, { name: "Vanilla Milk 2L" },
    { name: "Milk 6 x 2L" }, { locationStatus: "reference" }, { cacheStatus: "stale" },
    { offerTerms: { requiresMembership: true } }, { offerTerms: { minimumQuantity: 2 } },
    { offerTerms: { validTo: "2000-01-01" } }, { sourceKind: "observation" },
    { memberPrice: null, promotions: ["Members only"] },
  ])("withholds savings for %j", async (changes) => {
    const { client } = setup({ matches: [{ size: "2L", offers: [{ ...milk, ...changes }] }] });
    const audit = await auditCart(client, cart, { retailers: stores });
    expect(audit.lines[0]?.potentialSavingVsPasted).toBeNull();
    expect(audit.optimalSplitBasket.savingsVsBestSingleStoreZar).toBe(0);
    expect(audit.optimalSplitBasket.verifiedSavingsVsBestSingleStoreZar).toBeNull();
    expect(formatCartAudit(audit)).not.toMatch(/save R/);
  });

  it("does not trust an optimizer total that includes a different pack or missing line", async () => {
    const offer = { ...milk, name: "Milk 1L", unitPriceZar: 10, lineTotalZar: 10 };
    const { client } = setup({
      items: [{ query: "Milk 2L", quantity: 1, bestOffer: offer, offersByStore: { pnp: offer } }],
      singleStoreOptions: [{ store: "pnp", storeName: "Pick n Pay", totalZar: 10 }],
      optimalSplitBasket: { totalZar: 10, savingsVsBestSingleStoreZar: 30 },
    });
    const audit = await auditCart(client, cart);
    expect(audit.lines[0]?.bestOffer).toBeNull();
    expect(audit.optimalSplitBasket).toMatchObject({ priceStatus: "incomplete", verifiedSavingsVsBestSingleStoreZar: null });
    expect(formatCartAudit(audit)).not.toMatch(/save R/);
  });

  it("shares duplicate queries and never compares a partial subtotal to the original cart", async () => {
    const { client, fetch } = setup({ matches: [{ size: "2L", offers: [milk] }] });
    const audit = await auditCart(client, "Your cart (3)\nMilk 2L\nR40.00\nBread 500g\nR10.00\nMilk 2L\nR40.00\nCart total R90.00", { retailers: stores });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(audit.rateLimit.creditsCharged).toBe(2);
    expect(audit.optimalSplitBasket).toMatchObject({ itemsFound: 2, itemsRequested: 3, verifiedSavingsVsBestSingleStoreZar: null });
    expect(pastedCartDifference(audit, audit.optimalSplitBasket)).toBeNull();
    expect(formatCartAudit(audit)).not.toContain("save R30.00");
  });
});
