import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type {
  BarcodeResponse,
  CompareResponse,
  OptimizeBasketResponse,
  RateLimitInfo,
  WithRateLimit,
} from "@azlabsai/groceries";
import {
  formatBarcodeResult,
  formatBasketResult,
  formatCompareResult,
  formatSearchResult,
} from "../src/formatters";

const sampleRateLimit: RateLimitInfo = {
  limit: 1000,
  remaining: 998,
  monthlyLimit: 25000,
  monthlyRemaining: 24900,
  monthlyReset: "2026-12-31T00:00:00Z",
  creditsRefunded: false,
  creditsCharged: 1,
};

describe("@azlabsai/groceries-mcp formatters", () => {
  it("keeps previews and last-known prices outside the requested offer rankings", () => {
    const fixture = JSON.parse(readFileSync(new URL("../../sdk-py/tests/recovery.json", import.meta.url), "utf8"));
    const result = { ...fixture, rateLimit: { ...sampleRateLimit, creditsRefunded: true, creditsReturned: 1, creditsCharged: 0 } };
    for (const formatter of [formatCompareResult, formatSearchResult]) {
      const text = formatter(result, "FR").split("```json")[0]!;
      expect(text).toContain("Alternative (fr_other)");
      expect(text).toContain("Example source credit");
      expect(text).toContain("preview only");
      expect(text).toContain("Last-known prices");
      expect(text).toContain("current stock unknown");
      expect(text).toContain("0 credits charged | 1 credit returned");
      expect(text).not.toMatch(/Cheapest|Lowest price|Saving:/);
    }
  });

  it.each([0, 1])("labels a basket with %i of two lines and separate credit counts", (found) => {
    const result: WithRateLimit<OptimizeBasketResponse> = {
      mode: "live-compute", items: [], errors: {}, singleStoreOptions: [],
      optimalSplitBasket: { itemsFound: found, itemsRequested: 2, storesUsed: [], lineItems: [],
        totalZar: found * 7, deliveryFeesZar: 0, subtotalZar: found * 7, savingsVsBestSingleStoreZar: 0 },
      rateLimit: { ...sampleRateLimit, creditsCharged: found, creditsRefunded: true, creditsReturned: 2 - found },
    };
    const text = formatBasketResult(result).split("```json")[0]!;
    expect(text).toContain(found ? "Partial basket" : "Basket total unavailable");
    expect(text).toContain(found ? "1 credit charged | 1 credit returned" : "0 credits charged | 2 credits returned");
    expect(text).not.toContain("Optimal Split Basket");
  });
  it("preserves ZAR prices, pricedAt, buy links, and calls out cheapestStores vs lowestPriceStores differences", () => {
    const response: WithRateLimit<CompareResponse> = {
      query: "2L Coke",
      area: "western-cape",
      fetchedAt: "2026-11-30T18:00:00.000Z",
      pricedAt: {
        pnp: "Pick n Pay Claremont (Cape Town)",
        woolworths: "Woolworths Western Cape pricing zone",
      },
      matches: [
        {
          name: "Coca-Cola Original 2L",
          size: "2l",
          cheapestStores: ["pnp"],
          lowestPriceStores: ["woolworths"],
          saving: 3.0,
          offers: [
            {
              store: "pnp",
              storeName: "Pick n Pay",
              productId: "pnp-1",
              name: "Coca-Cola Original 2L",
              price: 27.99,
              priceFormatted: "R27.99",
              inStock: true,
              stockState: "in_stock",
              promotions: ["Smart Shopper R25.99"],
              memberPrice: 25.99,
              url: "https://azlabs.ai/go/pnp-coke",
            },
            {
              store: "woolworths",
              storeName: "Woolworths",
              productId: "ww-1",
              name: "Coca-Cola Original 2L",
              price: 24.99,
              priceFormatted: "R24.99",
              inStock: false,
              stockState: "unknown",
              promotions: [],
              url: "https://azlabs.ai/go/ww-coke",
            },
          ],
        },
      ],
      unmatched: {},
      errors: {},
      rateLimit: sampleRateLimit,
    };

    const output = formatCompareResult(response);
    expect(output).toContain("R27.99");
    expect(output).toContain("R25.99");
    expect(output).toContain("R24.99");
    expect(output).toContain("Pick n Pay Claremont (Cape Town)");
    expect(output).toContain("cheapestStores");
    expect(output).toContain("lowestPriceStores");
    expect(output).toContain("differ because some retailers");
    expect(output).toContain("https://azlabs.ai/go/pnp-coke");
    expect(output).toContain("```json");
  });

  it("preserves lookup.retailers statuses for barcode lookups", () => {
    const response: WithRateLimit<BarcodeResponse> = {
      query: "5449000009067",
      barcode: "5449000009067",
      format: "EAN-13",
      found: true,
      area: "gauteng",
      pricedAt: { woolworths: "Woolworths Gauteng pricing zone" },
      matches: [],
      unmatched: {
        makro: [
          {
            store: "makro",
            storeName: "Makro",
            productId: "mk-1",
            name: "Coca-Cola 2L",
            price: 25.0,
            inStock: true,
            promotions: [],
            url: "https://azlabs.ai/go/mk-coke",
          },
        ],
      },
      errors: {},
      lookup: {
        seed: {
          source: "retailer_barcode_search",
          store: "woolworths",
          name: "Coca-Cola Original 2L",
        },
        retailers: {
          woolworths: { status: "matched_by_barcode_search", productId: "5449000009067" },
          makro: { status: "unverifiable", note: "Makro publishes no barcodes" },
          shoprite: { status: "not_searched" },
        },
      },
      rateLimit: sampleRateLimit,
    };

    const output = formatBarcodeResult(response);
    expect(output).toContain("matched_by_barcode_search");
    expect(output).toContain("unverifiable");
    expect(output).toContain("not_searched");
    expect(output).toContain("unverified candidate");
    expect(output).toContain("https://azlabs.ai/go/mk-coke");
  });

  it("formats basket single-store rankings and optimal split totals in ZAR", () => {
    const response: WithRateLimit<OptimizeBasketResponse> = {
      mode: "live-compute",
      area: "western-cape",
      pricedAt: { checkers: "Checkers Sixty60 Rondebosch (Cape Town)" },
      items: [],
      singleStoreOptions: [
        {
          store: "checkers",
          storeName: "Checkers",
          itemsFound: 2,
          itemsRequested: 2,
          missingItems: [],
          subtotalZar: 95.5,
          deliveryFeeZar: 35,
          totalZar: 130.5,
        },
      ],
      optimalSplitBasket: {
        itemsFound: 2,
        itemsRequested: 2,
        storesUsed: ["checkers", "pnp"],
        subtotalZar: 82.0,
        deliveryFeesZar: 35,
        totalZar: 117.0,
        savingsVsBestSingleStoreZar: 13.5,
        verifiedSavingsVsBestSingleStoreZar: 13.5,
        lineItems: [
          {
            query: "2L Coke",
            quantity: 1,
            chosenOffer: {
              store: "checkers",
              storeName: "Checkers",
              productId: "chk-1",
              name: "Coca-Cola 2L",
              unitPriceZar: 24.99,
              lineTotalZar: 24.99,
              inStock: true,
              promotions: [],
              url: "https://azlabs.ai/go/chk-1",
            },
          },
        ],
      },
      errors: {},
      rateLimit: sampleRateLimit,
    };

    const output = formatBasketResult(response);
    expect(output).toContain("R130.50");
    expect(output).toContain("R117.00");
    expect(output).toContain("R13.50");
    expect(output).toContain("https://azlabs.ai/go/chk-1");

    const international = formatBasketResult(response, "GB");
    expect(international).toContain("£130.50");
    expect(international).toContain("£117.00");
    expect(international).toContain("£24.99");
    expect(international).toContain("delivery excluded");
    expect(international.split("```json")[0]).not.toContain("western-cape");
    expect(international.split("```json")[0]).not.toContain("R130.50");
  });

  it("uses the requested market for compare savings and member prices", () => {
    const response = {
      query: "milk", matches: [{ name: "Milk", size: "1L", cheapestStores: ["gb_tesco"], lowestPriceStores: ["gb_tesco"], saving: 1.2,
        offers: [{ store: "gb_tesco", storeName: "Tesco", productId: "1", name: "Milk", price: 2.5, memberPrice: 2, inStock: true, promotions: [] }] }],
      unmatched: {}, errors: {}, rateLimit: sampleRateLimit,
    } satisfies WithRateLimit<CompareResponse>;
    const output = formatCompareResult(response, "GB");
    expect(output).toContain("£1.20");
    expect(output).toContain("£2.50");
    expect(output).toContain("£2.00");
    expect(output).not.toContain("western-cape");
  });
});
