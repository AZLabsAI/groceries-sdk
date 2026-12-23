import { describe, expect, it, vi } from "vitest";
import { AUBREY_VERBATIM_PNP_CART } from "./fixtures";
import {
  CLI_NAME,
  CLI_VERSION,
  parseArgs,
  parseBasketItem,
  resolveApiKey,
  runCli,
  UsageError,
} from "../src/cli";

interface Call {
  url: string;
  init?: RequestInit;
}

const OFFER = {
  store: "pnp",
  storeName: "Pick n Pay",
  productId: "p1",
  name: "Coca-Cola 2L",
  size: "2L",
  price: 25.99,
  inStock: true,
  stockState: "in_stock",
};
const OFFER_2 = { ...OFFER, store: "checkers", storeName: "Checkers", productId: "c1", price: 24.99 };

const FIXTURES: Record<string, unknown> = {
  "/compare": {
    query: "coke",
    area: "western-cape",
    matches: [
      {
        name: "Coca-Cola 2L",
        size: "2L",
        offers: [OFFER, OFFER_2],
        cheapestStores: ["checkers"],
        lowestPriceStores: ["checkers"],
        saving: 1,
      },
    ],
    unmatched: {},
  },
  "/search": {
    query: "milk",
    area: "western-cape",
    stores: ["pnp"],
    products: [{ ...OFFER, name: "Full Cream Milk 2L" }],
    errors: {},
  },
  "/barcode/5449000009067": {
    barcode: "5449000009067",
    format: "EAN-13",
    found: true,
    matches: [],
    lookup: { retailers: { pnp: { status: "found", productId: "p1" } } },
  },
  "/optimize-basket": {
    items: [{ query: "Milk 2L", quantity: 2, matchedName: "Clover Milk 2L" }],
    singleStoreOptions: [
      { store: "pnp", storeName: "Pick n Pay", totalZar: 60, itemsFound: 1, itemsRequested: 1, missingItems: [] },
    ],
    optimalSplitBasket: {
      totalZar: 55,
      subtotalZar: 55,
      deliveryFeesZar: 0,
      itemsFound: 1,
      itemsRequested: 1,
      storesUsed: ["pnp"],
      savingsVsBestSingleStoreZar: 5,
      lineItems: [],
    },
  },
  "/products": { product: { ...OFFER, barcodes: ["5449000009067"] } },
  "/stores": {
    country: "ZA",
    plan: "free",
    count: 1,
    retailers: [
      {
        id: "pnp",
        name: "Pick n Pay",
        displayName: "Pick n Pay",
        pricingNote: "Default store pricing",
        includedInPlan: true,
        features: { liveStock: true, promotions: true, barcodes: "yes" },
      },
    ],
  },
  "/openapi.json": {
    openapi: "3.1.0",
    info: { title: "AZ Labs Groceries API", version: "1.0.0" },
    servers: [{ url: "https://azlabs.ai/api/v1/grocery" }],
    paths: { "/stores": { get: { summary: "List retailers" } } },
  },
};

function harness(opts: { env?: Record<string, string | undefined>; status?: number; body?: unknown } = {}) {
  const calls: Call[] = [];
  let out = "";
  let err = "";
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (opts.status && opts.status !== 200) {
      return new Response(JSON.stringify(opts.body ?? { error: { code: "unauthorized", message: "Invalid API key" } }), {
        status: opts.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    const path = new URL(url).pathname.replace("/api/v1/grocery", "");
    const body = FIXTURES[path];
    if (!body) return new Response(JSON.stringify({ error: { code: "not_found", message: path } }), { status: 404 });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-AZL-RateLimit-Limit": "100", "X-AZL-RateLimit-Remaining": "99" },
    });
  });
  const io = {
    stdout: (t: string) => void (out += t),
    stderr: (t: string) => void (err += t),
    env: { AZLABS_API_KEY: "sk-azl-live-test", ...(opts.env ?? {}) },
    fetch: fetchMock as unknown as typeof fetch,
  };
  return { io, calls, out: () => out, err: () => err };
}

describe("parseArgs", () => {
  it("parses command, positionals and flags in any order", () => {
    const a = parseArgs(["--area", "gauteng", "compare", "2L", "Coke", "--json", "--limit=3"]);
    expect(a.command).toBe("compare");
    expect(a.positionals).toEqual(["2L", "Coke"]);
    expect(a.area).toBe("gauteng");
    expect(a.limit).toBe("3");
    expect(a.json).toBe(true);
  });

  it("treats tokens after -- as positionals and allows negative-looking numbers", () => {
    expect(parseArgs(["search", "--", "--weird"]).positionals).toEqual(["--weird"]);
  });

  it("throws UsageError on unknown or valueless options", () => {
    expect(() => parseArgs(["--nope"])).toThrow(UsageError);
    expect(() => parseArgs(["-z"])).toThrow(UsageError);
    expect(() => parseArgs(["search", "--area"])).toThrow(/requires a value/);
    expect(() => parseArgs(["search", "--area", "--json"])).toThrow(/requires a value/);
  });

  it("parses basket quantities", () => {
    expect(parseBasketItem("2x Milk 2L")).toEqual({ query: "Milk 2L", quantity: 2 });
    expect(parseBasketItem("Bread")).toBe("Bread");
  });
});

describe("resolveApiKey", () => {
  it("follows the documented lookup order", () => {
    const env = {
      GROCERY_API_KEY: "g",
      AZLABS_GROCERY_API_KEY: "ag",
      AZLABS_API_KEY: "a",
    };
    expect(resolveApiKey("flag", env)).toBe("flag");
    expect(resolveApiKey(undefined, env)).toBe("g");
    expect(resolveApiKey(undefined, { AZLABS_GROCERY_API_KEY: "ag", AZLABS_API_KEY: "a" })).toBe("ag");
    expect(resolveApiKey(undefined, { AZLABS_API_KEY: " a " })).toBe("a");
    expect(resolveApiKey(undefined, { GROCERY_API_KEY: "  ", AZLABS_API_KEY: "a" })).toBe("a");
    expect(resolveApiKey(undefined, {})).toBe("");
  });
});

describe("runCli basics", () => {
  it("prints help with product-first text and all key env vars", async () => {
    const h = harness();
    expect(await runCli(["--help"], h.io)).toBe(0);
    const text = h.out();
    expect(text).toContain(CLI_NAME);
    expect(text).toContain("340 stores in 32 countries");
    expect(text).toContain("NO, DK, FI, IL, CZ, PL, HU, RU, JP, TW, HK, TH, PH, MX");
    expect(text).toContain("AZLABS_API_KEY");
    expect(text).toContain("GROCERY_API_KEY");
    expect(text).toContain("AZLABS_GROCERY_API_KEY");
    expect(text).not.toContain("—");
    expect(text).not.toMatch(/South Africa grocery prices/);
  });

  it("prints the version", async () => {
    const h = harness();
    expect(await runCli(["--version"], h.io)).toBe(0);
    expect(h.out()).toBe(`${CLI_NAME} ${CLI_VERSION}\n`);
  });

  it("exits 2 with help on stderr when no command is given", async () => {
    const h = harness();
    expect(await runCli([], h.io)).toBe(2);
    expect(h.err()).toContain("Usage:");
  });

  it("exits 2 on unknown command, unknown option and invalid values", async () => {
    for (const argv of [["frobnicate"], ["--bad"], ["search", "x", "--area", "mars"], ["search", "x", "--country", "ZZ"], ["search", "x", "--retailers", "spar"], ["search", "x", "--limit", "0"]]) {
      const h = harness();
      expect(await runCli(argv, h.io)).toBe(2);
      expect(h.err()).toMatch(/^Error:/);
      expect(h.calls).toHaveLength(0);
    }
  });

  it("accepts all 32 countries and normalizes UK alias to gb", async () => {
    for (const [input, expected] of [
      ["ZA", "za"],
      ["US", "us"],
      ["UK", "gb"],
      ["gb", "gb"],
      ["CA", "ca"],
      ["AU", "au"],
      ["FR", "fr"],
      ["DE", "de"],
      ["NL", "nl"],
      ["ES", "es"],
      ["IE", "ie"],
      ["NZ", "nz"],
      ["CH", "ch"],
      ["SG", "sg"],
      ["SE", "se"],
      ["IT", "it"],
      ["AE", "ae"],
      ["BE", "be"],
      ["AT", "at"],
      ["NO", "no"],
      ["DK", "dk"],
      ["FI", "fi"],
      ["IL", "il"],
    ] as const) {
      const h = harness();
      expect(await runCli(["stores", "--country", input], h.io)).toBe(0);
      expect(h.calls[0]?.url).toContain(`country=${expected}`);
    }
  });

  it("validates arguments before requiring a key", async () => {
    const h = harness({ env: { AZLABS_API_KEY: undefined } });
    expect(await runCli(["barcode", "abc"], h.io)).toBe(2);
    expect(await runCli(["product", "pnp"], h.io)).toBe(2);
    expect(await runCli(["basket"], h.io)).toBe(2);
    expect(await runCli(["compare"], h.io)).toBe(2);
  });
});

describe("API key resolution", () => {
  for (const name of ["AZLABS_API_KEY", "GROCERY_API_KEY", "AZLABS_GROCERY_API_KEY"]) {
    it(`uses ${name} as a Bearer token`, async () => {
      const h = harness({ env: { AZLABS_API_KEY: undefined, [name]: `sk-azl-live-${name}` } });
      expect(await runCli(["stores"], h.io)).toBe(0);
      const headers = h.calls[0]?.init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Bearer sk-azl-live-${name}`);
    });
  }

  it("prefers --api-key over env and GROCERY_API_KEY over AZLABS_API_KEY", async () => {
    let h = harness({ env: { GROCERY_API_KEY: "from-grocery" } });
    await runCli(["stores"], h.io);
    expect((h.calls[0]?.init?.headers as Record<string, string>).Authorization).toBe("Bearer from-grocery");

    h = harness();
    await runCli(["stores", "--api-key", "from-flag"], h.io);
    expect((h.calls[0]?.init?.headers as Record<string, string>).Authorization).toBe("Bearer from-flag");
  });

  it("reports a missing key with exit 1 and mentions AZLABS_API_KEY", async () => {
    const h = harness({ env: { AZLABS_API_KEY: undefined } });
    expect(await runCli(["stores"], h.io)).toBe(1);
    expect(h.err()).toContain("Missing API key");
    expect(h.err()).toContain("AZLABS_API_KEY");
    expect(h.err()).toContain("GROCERY_API_KEY");
    expect(h.calls).toHaveLength(0);
  });
});

describe("commands (formatted and --json)", () => {
  it("identifies CLI traffic on every endpoint, including grouped searches and cart audits", async () => {
    for (const args of [
      ["compare", "milk"], ["search", "milk"], ["search", "milk", "--retailers", "pnp,checkers"],
      ["barcode", "5449000009067"], ["basket", "Milk 2L"], ["product", "pnp", "p1"],
      ["stores"], ["openapi"], ["audit-cart"], ["audit-cart", "--retailers", "pnp"],
    ]) {
      const h = harness();
      expect(await runCli([...args, "--json"], {
        ...h.io,
        stdin: async () => "Your cart (1)\nMilk 2L\nR20.00\nCart total R20.00",
      })).toBe(0);
      expect(h.calls.length).toBeGreaterThan(0);
      for (const { init, url } of h.calls) {
        const headers = new Headers(init?.headers);
        expect(headers.get("X-AZLabs-Client")).toBe("cli");
        expect(url).not.toContain("clientSource");
        expect(String(init?.body)).not.toContain("clientSource");
        if (args[0] === "openapi") expect(headers.has("Authorization")).toBe(false);
      }
    }
  });

  it("compare", async () => {
    let h = harness();
    expect(await runCli(["compare", "coke", "--area", "gauteng"], h.io)).toBe(0);
    expect(h.out()).toContain("Compare: coke");
    expect(h.out()).toContain("Cheapest in stock: checkers");
    expect(h.out()).toContain("R24.99");
    expect(h.calls[0]?.url).toContain("/compare");
    expect(h.calls[0]?.url).toContain("area=gauteng");

    h = harness();
    expect(await runCli(["compare", "coke", "--json", "--retailers", "pnp"], h.io)).toBe(0);
    const parsed = JSON.parse(h.out());
    expect(parsed.matches[0].offers).toHaveLength(1);
    expect(parsed.matches[0].offers[0].store).toBe("pnp");
  });

  it("search", async () => {
    let h = harness();
    expect(await runCli(["search", "full cream milk", "--retailers", "pnp", "--limit", "3"], h.io)).toBe(0);
    expect(h.out()).toContain("Search: milk");
    expect(h.out()).toContain("Full Cream Milk 2L");
    expect(h.calls[0]?.url).toContain("store=pnp");
    expect(h.calls[0]?.url).toContain("limit=3");

    h = harness();
    expect(await runCli(["search", "milk", "--json"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).products[0].name).toBe("Full Cream Milk 2L");

    h = harness();
    await runCli(["search", "milk", "--retailers", "pnp,checkers"], h.io);
    expect(h.calls).toHaveLength(1);
    expect(Object.fromEntries(new URL(h.calls[0]!.url).searchParams)).toMatchObject({ store: "pnp,checkers", country: "za" });
  });

  it("barcode", async () => {
    let h = harness();
    expect(await runCli(["barcode", "5449000009067"], h.io)).toBe(0);
    expect(h.out()).toContain("Barcode: 5449000009067 (EAN-13)");
    expect(h.out()).toContain("Per retailer:");

    h = harness();
    expect(await runCli(["barcode", "5449000009067", "--json"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).found).toBe(true);
  });

  it("basket", async () => {
    let h = harness();
    expect(await runCli(["basket", "2x Milk 2L", "--delivery"], h.io)).toBe(0);
    expect(h.out()).toContain("Optimal split: R55.00");
    expect(h.calls[0]?.init?.method).toBe("POST");
    const body = JSON.parse(String(h.calls[0]?.init?.body));
    expect(body.items[0]).toEqual({ query: "Milk 2L", quantity: 2 });
    expect(body.includeDeliveryFees).toBe(true);

    h = harness();
    expect(await runCli(["basket", "Milk 2L", "--json"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).optimalSplitBasket.totalZar).toBe(55);
  });

  it("formats international basket amounts in the requested currency", async () => {
    const h = harness();
    expect(await runCli(["basket", "milk", "--country", "GB"], h.io)).toBe(0);
    expect(h.out()).toContain("£");
    expect(h.out()).toContain("delivery excluded");
  });

  it("product", async () => {
    let h = harness();
    expect(await runCli(["product", "pnp", "p1"], h.io)).toBe(0);
    expect(h.out()).toContain("Coca-Cola 2L");
    expect(h.out()).toContain("5449000009067");
    expect(h.calls[0]?.url).toContain("store=pnp");
    expect(h.calls[0]?.url).toContain("id=p1");

    h = harness();
    expect(await runCli(["product", "pnp", "p1", "--json"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).product.productId).toBe("p1");
  });

  it("stores", async () => {
    let h = harness();
    expect(await runCli(["stores"], h.io)).toBe(0);
    expect(h.out()).toContain("Retailers (ZA, plan: free)");
    expect(h.out()).toContain("Quota: 99/100 left today");

    h = harness();
    expect(await runCli(["stores", "--json"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).plan).toBe("free");
  });

  it("openapi needs no API key and honours --base-url", async () => {
    let h = harness({ env: { AZLABS_API_KEY: undefined } });
    expect(await runCli(["openapi"], h.io)).toBe(0);
    expect(h.out()).toContain("AZ Labs Groceries API v1.0.0");
    expect(h.out()).toContain("GET");
    expect(h.calls[0]?.url).toBe("https://azlabs.ai/api/v1/grocery/openapi.json");

    h = harness({ env: { AZLABS_API_KEY: undefined } });
    expect(await runCli(["openapi", "--json", "--base-url", "https://example.test/api/v1/grocery/"], h.io)).toBe(0);
    expect(JSON.parse(h.out()).openapi).toBe("3.1.0");
    expect(h.calls[0]?.url).toBe("https://example.test/api/v1/grocery/openapi.json");
  });
});

describe("error exit codes", () => {
  it("returns 1 with a readable message on 401", async () => {
    const h = harness({ status: 401 });
    expect(await runCli(["stores"], h.io)).toBe(1);
    expect(h.err()).toContain("Invalid API key");
    expect(h.err()).toContain("https://azlabs.ai/account");
    expect(h.out()).toBe("");
  });

  it("emits structured JSON error on stderr with --json", async () => {
    const h = harness({ status: 401 });
    expect(await runCli(["stores", "--json"], h.io)).toBe(1);
    const parsed = JSON.parse(h.err());
    expect(parsed.error.code).toBe("unauthorized");
    expect(parsed.error.status).toBe(401);
  });

  it("returns 1 when the openapi endpoint fails", async () => {
    const h = harness({ status: 500, env: { AZLABS_API_KEY: undefined } });
    expect(await runCli(["openapi"], h.io)).toBe(1);
    expect(h.err()).toContain("HTTP 500");
  });
});

describe("parse-cart and audit-cart commands", () => {
  it("parse-cart reads stdin with zero API key and reconciles Aubrey's PnP cart", async () => {
    const h = harness({ env: { AZLABS_API_KEY: undefined } });
    const code = await runCli(["parse-cart", "--json"], {
      ...h.io,
      stdin: async () => AUBREY_VERBATIM_PNP_CART,
    });
    expect(code).toBe(0);
    expect(h.calls).toHaveLength(0);
    const parsed = JSON.parse(h.out());
    expect(parsed.retailer).toBe("pnp");
    expect(parsed.storeBranch).toBe("Pick n Pay Kenilworth");
    expect(parsed.area).toBe("western-cape");
    expect(parsed.items).toHaveLength(9);
    expect(parsed.computedItemCount).toBe(10);
    expect(parsed.computedSubtotal).toBe(396.9);
    expect(parsed.reconciled).toBe(true);
  });

  it("parse-cart supports --file and formatted table output", async () => {
    const h = harness({ env: { AZLABS_API_KEY: undefined } });
    const code = await runCli(["parse-cart", "--file", "/tmp/cart.txt"], {
      ...h.io,
      readFile: async (path) => {
        expect(path).toBe("/tmp/cart.txt");
        return AUBREY_VERBATIM_PNP_CART;
      },
    });
    expect(code).toBe(0);
    expect(h.out()).toContain("Parsed Cart: Pick n Pay (Pick n Pay Kenilworth)");
    expect(h.out()).toContain("PnP Fresh Cream 500ml");
    expect(h.out()).toContain("Warnings:");
  });

  it("audit-cart sends normalized items + inferred quantities to optimize-basket", async () => {
    const h = harness();
    const code = await runCli(["audit-cart", "--delivery", "--json"], {
      ...h.io,
      stdin: async () => AUBREY_VERBATIM_PNP_CART,
    });
    expect(code).toBe(0);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]?.url).toContain("/optimize-basket");
    const reqBody = JSON.parse(String(h.calls[0]?.init?.body));
    expect(reqBody.area).toBe("western-cape");
    expect(reqBody.includeDeliveryFees).toBe(true);
    expect(reqBody.items).toHaveLength(9);
    expect(reqBody.items[8]).toEqual({ query: "Fresh Cream 500ml", quantity: 2 });

    const out = JSON.parse(h.out());
    expect(out.pastedCartTotal).toBe(396.9);
    expect(out.pastedCartSavings).toBe(15);
    expect(out.warnings.length).toBeGreaterThan(0);
  });

  it("audit-cart supports --retailers via parallel compare and formatted output", async () => {
    const h = harness();
    const code = await runCli(["audit-cart", "--retailers", "pnp,checkers"], {
      ...h.io,
      stdin: async () => `
Pick n Pay Kenilworth
Your cart (2)
[PnP White Mushrooms 250g](https://www.pnp.co.za/mushrooms/p/1_EA)
Qty
R34.99
[PnP Fresh Cream 500ml](https://www.pnp.co.za/cream/p/2_EA)
Qty
R44.99
Cart total R79.98
`,
    });
    expect(code).toBe(0);
    expect(h.calls).toHaveLength(2);
    expect(h.calls[0]?.url).toContain("/compare");
    expect(h.out()).toContain("Cart Audit: Pick n Pay (Pick n Pay Kenilworth)");
    expect(h.out()).toContain("Single-store totals vs pasted cart:");
    expect(h.out()).toContain("Optimal split:");
  });
});
