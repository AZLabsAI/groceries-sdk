/**
 * `azlabs-groceries` command line interface.
 *
 * Node-only. This module is intentionally NOT re-exported from `src/index.ts`, so the
 * browser/Edge/Workers-safe SDK bundles never include it. It uses Node 18+ built-ins only
 * (global `fetch`, `process`), plus `createGroceryClient` from `./client`.
 *
 * `runCli(argv, io)` is a pure, testable entry point: it never calls `process.exit`
 * and returns the intended exit code (0 ok, 1 runtime/API error, 2 usage error).
 */
import { readFile as fsReadFile } from "node:fs/promises";
import { auditCart, basketPriceStatus, pastedCartDifference } from "./cartAudit";
import { parseCartText } from "./cartParser";
import { createGroceryClient } from "./client";
import { getMarketStarters } from "./starters";
import { formatCreditStatus, formatRecovery, formatPriceEvidence, formatPriceHistory, formatPriceLocations, priceSourceLabel } from "./priceEvidence";
import {
  ALL_STORES,
  AREA_SLUGS,
  COUNTRIES,
  COUNTRY_COUNT,
  COUNTRY_CURRENCIES,
  CURRENCY_SYMBOLS,
  DEFAULT_BASE_URL,
  MAX_BASKET_ITEMS,
  MAX_COMPARE_LIMIT,
  MAX_SEARCH_LIMIT,
  TOTAL_STORE_COUNT,
  ZA_EXTRA_STORES,
  normalizeCountryCode,
} from "./constants";
import type { CountryCode, StoreSlug } from "./constants";
import { AzLabsAuthError, AzLabsError, AzLabsRateLimitError } from "./errors";
import type {
  AreaSlug,
  BarcodeResponse,
  BasketLineOffer,
  CartAuditResult,
  CompareMatch,
  CompareResponse,
  Offer,
  OptimizeBasketResponse,
  ParsedCart,
  Product,
  ProductResponse,
  RateLimitInfo,
  SearchResponse,
  StoreSelection,
  StoresResponse,
} from "./index";

export const CLI_NAME = "azlabs-groceries";
export const CLI_VERSION = "1.1.0";
export const DASHBOARD_URL = "https://azlabs.ai/account";

export interface CliIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  env: Record<string, string | undefined>;
  fetch?: typeof globalThis.fetch;
  stdin?: () => Promise<string>;
  readFile?: (path: string) => Promise<string>;
}

const COMMANDS = [
  "starters",
  "compare",
  "history",
  "search",
  "barcode",
  "basket",
  "product",
  "stores",
  "openapi",
  "parse-cart",
  "audit-cart",
] as const;
type Command = (typeof COMMANDS)[number];

export interface ParsedArgs {
  command: string | null;
  positionals: string[];
  area?: string;
  postcode?: string;
  storeId?: string;
  requireExact?: boolean;
  recovery?: boolean;
  maxObservationAgeDays?: string;
  maxCacheAgeSeconds?: string;
  productId?: string;
  priceLocation?: string;
  size?: string;
  from?: string;
  to?: string;
  country?: string;
  retailers?: string;
  limit?: string;
  file?: string;
  apiKey?: string;
  baseUrl?: string;
  json: boolean;
  delivery: boolean;
  help: boolean;
  version: boolean;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

const VALUE_FLAGS: Record<
  string,
  "area" | "postcode" | "storeId" | "country" | "retailers" | "limit" | "file" | "apiKey" | "baseUrl"
  | "productId" | "priceLocation" | "size" | "from" | "to"
  | "maxObservationAgeDays" | "maxCacheAgeSeconds"
> = {
  "--area": "area",
  "--postcode": "postcode",
  "--store-id": "storeId",
  "--max-observation-age-days": "maxObservationAgeDays",
  "--max-cache-age-seconds": "maxCacheAgeSeconds",
  "--product-id": "productId",
  "--price-location": "priceLocation",
  "--size": "size",
  "--from": "from",
  "--to": "to",
  "--country": "country",
  "--retailers": "retailers",
  "--limit": "limit",
  "--file": "file",
  "--api-key": "apiKey",
  "--base-url": "baseUrl",
};

/** Parse argv (without `node` and script path). Flags may appear before or after the command. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const out: ParsedArgs = {
    command: null,
    positionals: [],
    json: false,
    delivery: false,
    help: false,
    version: false,
  };
  const rest: string[] = [];
  let onlyPositionals = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] as string;

    if (onlyPositionals) {
      rest.push(token);
      continue;
    }
    if (token === "--") {
      onlyPositionals = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      out.help = true;
      continue;
    }
    if (token === "--version" || token === "-v") {
      out.version = true;
      continue;
    }
    if (token === "--json") {
      out.json = true;
      continue;
    }
    if (token === "--delivery") {
      out.delivery = true;
      continue;
    }
    if (token === "--require-exact") {
      out.requireExact = true;
      continue;
    }
    if (token === "--no-recovery") {
      out.recovery = false;
      continue;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      const name = eq === -1 ? token : token.slice(0, eq);
      const key = VALUE_FLAGS[name];
      if (!key) {
        throw new UsageError(`Unknown option "${name}". Run "${CLI_NAME} --help".`);
      }
      let value: string | undefined;
      if (eq !== -1) {
        value = token.slice(eq + 1);
      } else {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined || value === "" || (eq === -1 && value.startsWith("--"))) {
        throw new UsageError(`Option "${name}" requires a value.`);
      }
      out[key] = value;
      continue;
    }
    if (token.length > 1 && token.startsWith("-") && !/^-\d/.test(token)) {
      throw new UsageError(`Unknown option "${token}". Run "${CLI_NAME} --help".`);
    }
    rest.push(token);
  }

  out.command = rest[0] ?? null;
  out.positionals = rest.slice(1);
  return out;
}

export function helpText(): string {
  return `${CLI_NAME} ${CLI_VERSION}
AZ Labs Groceries CLI: supermarket prices, basket optimization and barcode matching across ${TOTAL_STORE_COUNT} stores in ${COUNTRY_COUNT} countries (${COUNTRIES.join(", ")}; UK alias accepted for GB).

Usage:
  ${CLI_NAME} <command> [arguments] [options]

Commands:
  starters                         Show offline sample queries for a country (no API key needed)
  compare <query>                  Compare one product across retailers
  history <query>                  Read dated prices by name or use --product-id <id> instead
  search <query>                   Search products at one or all retailers
  barcode <ean>                    Look up an EAN-8, UPC-A, EAN-13 or GTIN-14 barcode
  basket <item1> [item2 ...]       Optimize a basket (max ${MAX_BASKET_ITEMS} items, "2x Milk 2L" sets quantity)
  parse-cart [--file <path>]       Parse pasted supermarket cart text from --file or stdin (no API key needed)
  audit-cart [--file <path>]       Parse pasted cart text and compare all items against available offers
  product <retailer> <id>          Fetch one product by its retailer product id
  stores                           List retailers and plan coverage (no quota cost)
  openapi                          Show the live OpenAPI 3.1 spec summary (no API key needed)

Options:
  --country <code>                 Country (${COUNTRY_COUNT} supported, UK accepted for GB; default: ZA):
                                   ${COUNTRIES.join(", ")}
  --area <slug>                    South Africa only. Province (default: western-cape). One of:
                                   ${AREA_SLUGS.join(", ")}
  --postcode <code>                Pricing postcode where supported (four digits in ZA)
  --store-id <id>                  Pick n Pay branch in ZA or BilkaToGo branch in DK
  --retailers <a,b,...>            Limit to retailers (ZA ids; other countries: see "stores --country XX"): ${ALL_STORES.join(", ")}, ${ZA_EXTRA_STORES.join(", ")}
                                   (compare, search, history, barcode, audit-cart)
  --no-recovery                    Omit other retailers and historical prices (compare, search)
  --limit <n>                      Compare 1–10, search 1–20 per retailer, history 1–500 total
  --require-exact                  Exclude reference locations (compare, search, product, basket, audit-cart)
  --max-observation-age-days <n>   Historical observation age cap (0–365 days)
  --max-cache-age-seconds <n>      Cache age cap (0–86400 seconds)
  --from <date> --to <date>        Inclusive YYYY-MM-DD history window (default 90 days, max 366)
  --price-location <label>         Exact history location returned with an offer
  --size <size>                    Filter history by pack size
  --file <path>                    Read pasted cart text from file instead of stdin (parse-cart, audit-cart)
  --delivery                       Include delivery fees (basket, audit-cart)
  --json                           Print raw JSON instead of formatted text
  --api-key <key>                  API key (default: $GROCERY_API_KEY, $AZLABS_GROCERY_API_KEY or $AZLABS_API_KEY)
  --base-url <url>                 Override API base URL (default: ${DEFAULT_BASE_URL})
  -h, --help                       Show this help
  -v, --version                    Show version

Notes:
  --postcode and --store-id apply to compare, search, basket, audit-cart and ZA product lookup.
  History costs one API credit and can include public basket records. Missing days have no record.
  Check each price's source, date and location. A cached price or historical observation may be out of date.
  "search" with several --retailers makes one request per retailer.

Examples:
  export AZLABS_API_KEY=sk-azl-live-...
  ${CLI_NAME} compare "2L Coke" --area gauteng
  ${CLI_NAME} compare "Vollmilch" --country DE
  ${CLI_NAME} compare "Melk" --country NO
  ${CLI_NAME} starters --country NO --json
  ${CLI_NAME} search "bread" --country ZA --retailers za_spar
  ${CLI_NAME} search "full cream milk" --retailers pnp,checkers --limit 3
  ${CLI_NAME} barcode 5449000009067
  ${CLI_NAME} basket "Clover Milk 2L" "2x Albany Brown Bread 700g" --delivery
  pbpaste | ${CLI_NAME} parse-cart --json
  pbpaste | ${CLI_NAME} audit-cart --delivery
  ${CLI_NAME} openapi

Exit codes: 0 ok, 1 API or network error, 2 usage error.
Get a free API key at ${DASHBOARD_URL}
`;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function parseArea(value: string | undefined): AreaSlug | undefined {
  if (value === undefined) return undefined;
  const slug = value.trim().toLowerCase();
  if (!(AREA_SLUGS as readonly string[]).includes(slug)) {
    throw new UsageError(`Invalid --area "${value}". Valid areas: ${AREA_SLUGS.join(", ")}.`);
  }
  return slug as AreaSlug;
}

function parseCountry(value: string | undefined): CountryCode | undefined {
  if (value === undefined) return undefined;
  const code = normalizeCountryCode(value);
  if (!code) {
    throw new UsageError(`Invalid --country "${value}". Valid countries: ${COUNTRIES.join(", ")} (UK accepted for GB).`);
  }
  return code;
}

function parseRetailers(value: string | undefined, country?: string): string[] | undefined {
  if (value === undefined) return undefined;
  const slugs = value
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (slugs.length === 0) {
    throw new UsageError(`--retailers needs at least one of: ${ALL_STORES.join(", ")}.`);
  }
  if (country && country !== "ZA") {
    // International retailer ids (for example fr_leclerc) are validated by the API; "stores --country XX" lists them.
    return [...new Set(slugs)];
  }
  const valid: readonly string[] = [...ALL_STORES, ...ZA_EXTRA_STORES];
  for (const slug of slugs) {
    if (!valid.includes(slug)) {
      throw new UsageError(`Unknown retailer "${slug}". Valid retailers: ${valid.join(", ")}.`);
    }
  }
  return [...new Set(slugs)];
}

function parseLimit(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value.trim()) || Number.parseInt(value, 10) < 1) {
    throw new UsageError(`Invalid --limit "${value}". Use a positive integer.`);
  }
  return Number.parseInt(value, 10);
}

function requireText(label: string, parts: string[]): string {
  const text = parts.join(" ").trim();
  if (!text) throw new UsageError(`Missing ${label}. Run "${CLI_NAME} --help".`);
  return text;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function zar(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `R${value.toFixed(2)}` : "n/a";
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

function stockLabel(p: { inStock: boolean; stockState?: string }): string {
  const state = p.stockState ?? (p.inStock ? "in_stock" : "out_of_stock");
  if (state === "in_stock") return "in stock";
  if (state === "out_of_stock") return "out of stock";
  return "stock unknown";
}

function productLine(p: Product, indent = "  ", currency = "ZAR"): string {
  const priceText = p.priceFormatted ?? fmtMoney(p.price, currency);
  const bits = [`${indent}${pad(p.storeName || p.store, 12)} ${pad(priceText, 9)} ${stockLabel(p)}`];
  if (typeof p.memberPrice === "number") bits.push(`member ${fmtMoney(p.memberPrice, currency)}`);
  if (p.unitPrice?.label) bits.push(p.unitPrice.label);
  if (p.promotions?.length) bits.push(`promo: ${p.promotions.join("; ")}`);
  bits.push(formatPriceEvidence(p));
  return bits.join("  ");
}

function rateLimitLine(rl: RateLimitInfo | undefined): string | null {
  if (!rl) return null;
  const parts: string[] = [];
  if (rl.remaining !== null) parts.push(`${rl.remaining}${rl.limit !== null ? `/${rl.limit}` : ""} left today`);
  if (rl.monthlyRemaining !== null) {
    parts.push(`${rl.monthlyRemaining}${rl.monthlyLimit !== null ? `/${rl.monthlyLimit}` : ""} left this month`);
  }
  parts.push(...formatCreditStatus(rl));
  return parts.length ? `Quota: ${parts.join(", ")}` : null;
}

function footer(res: {
  area?: string;
  pricedAt?: Record<string, string>;
  storeSelection?: StoreSelection;
  errors?: Record<string, string>;
  notices?: Array<{ code: string; message: string }>;
  rateLimit?: RateLimitInfo;
}, includeArea = true): string[] {
  const lines: string[] = [];
  const errors = Object.entries(res.errors ?? {});
  if (errors.length) {
    lines.push("", "Retailer errors:");
    for (const [store, message] of errors) lines.push(`  ${store}: ${message}`);
  }
  if (res.notices?.length) {
    lines.push("", "Notices:");
    for (const n of res.notices) lines.push(`  ${n.code}: ${n.message}`);
  }
  const quota = rateLimitLine(res.rateLimit);
  const locations = formatPriceLocations(res.pricedAt, res.storeSelection);
  if (locations.length) lines.push("", "Retailer pricing locations:", ...locations.map((line) => `  ${line}`));
  if ((includeArea && res.area) || quota) lines.push("");
  if (includeArea && res.area) lines.push(`Area: ${res.area}`);
  if (quota) lines.push(quota);
  return lines;
}

function formatMatches(matches: CompareMatch[], currency = "ZAR"): string[] {
  const lines: string[] = [];
  if (matches.length === 0) {
    lines.push("No matching products found at more than one retailer.");
    return lines;
  }
  for (const m of matches) {
    lines.push(`${m.name}${m.size ? ` (${m.size})` : ""}`);
    const cheapest = new Set(m.cheapestStores);
    for (const offer of m.offers) {
      lines.push(productLine(offer, cheapest.has(offer.store) ? "* " : "  ", currency));
    }
    if (m.cheapestStores.length) lines.push(`  Cheapest in stock: ${m.cheapestStores.join(", ")}`);
    if (m.lowestPriceStores.length) lines.push(`  Lowest price: ${m.lowestPriceStores.join(", ")}`);
    if (typeof m.saving === "number") lines.push(`  Saving: ${fmtMoney(m.saving, currency)}`);
    lines.push("");
  }
  lines.pop();
  return lines;
}

export function formatCompare(res: CompareResponse & { rateLimit?: RateLimitInfo }, currency = "ZAR"): string {
  currency = res.currency ?? currency;
  const lines = [`Compare: ${res.query}`, "", ...formatMatches(res.matches, currency)];
  const unmatched = Object.entries(res.unmatched ?? {}).filter(([, items]) => items.length > 0);
  if (unmatched.length) {
    lines.push("", "Unmatched listings:");
    for (const [, items] of unmatched) {
      for (const p of items.slice(0, 3)) lines.push(`${productLine(p, "  ", currency)}  ${p.name}`);
    }
  }
  lines.push(...formatRecovery(res, currency), ...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}\n`;
}

export function formatSearch(res: SearchResponse & { rateLimit?: RateLimitInfo }, currency = "ZAR"): string {
  currency = res.currency ?? currency;
  const lines = [`Search: ${res.query} (${res.stores.join(", ") || "no retailers"})`, ""];
  if (res.products.length === 0) lines.push("No products found.");
  for (const p of res.products) {
    lines.push(`${productLine(p, "", currency)}  ${p.name}${p.size ? ` (${p.size})` : ""}  [${p.productId}]`);
  }
  lines.push(...formatRecovery(res, currency), ...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}\n`;
}

export function formatBarcode(res: BarcodeResponse & { rateLimit?: RateLimitInfo }): string {
  const lines = [`Barcode: ${res.barcode} (${res.format})  found: ${res.found ? "yes" : "no"}`, ""];
  lines.push(...formatRecovery(res, "ZAR"));
  if (res.found) lines.push(...formatMatches(res.matches), "");
  lines.push("Per retailer:");
  for (const [store, r] of Object.entries(res.lookup?.retailers ?? {})) {
    lines.push(`  ${pad(store, 12)} ${r.status}${r.productId ? `  [${r.productId}]` : ""}${r.note ? `  ${r.note}` : ""}`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}\n`;
}

function basketOfferLine(o: BasketLineOffer, currency: string): string {
  return `${pad(o.storeName || o.store, 12)} ${pad(fmtMoney(o.lineTotalZar, currency), 9)} (${fmtMoney(o.unitPriceZar, currency)} each)  ${o.name}  ${formatPriceEvidence(o)}`;
}

export function formatBasket(res: OptimizeBasketResponse & { rateLimit?: RateLimitInfo }, currency = "ZAR"): string {
  currency = res.currency ?? currency;
  const lines = ["Basket", ""];
  const split = res.optimalSplitBasket;
  lines.push(...formatRecovery(res, res.currency ?? currency));
  if (split.itemsFound < split.itemsRequested) {
    lines.push(split.itemsFound === 0 ? "No lines priced. Basket total unavailable." : "Partial basket. Subtotals exclude unpriced lines.");
  }
  for (const item of res.items) {
    lines.push(`${item.quantity}x ${item.query}${item.matchedName ? ` -> ${item.matchedName}` : " -> no match"}`);
    if (item.bestOffer) lines.push(`    best: ${basketOfferLine(item.bestOffer, currency)}`);
  }
  if (split.itemsFound === 0) return [...lines, ...footer(res, currency === "ZAR"), ""].join("\n");
  lines.push("", "Single-store totals:");
  for (const s of res.singleStoreOptions) {
    const missing = s.missingItems.length ? `  missing: ${s.missingItems.join(", ")}` : "";
    lines.push(
      `  ${pad(s.storeName || s.store, 12)} ${pad(fmtMoney(s.totalZar, currency), 10)} ${s.itemsFound}/${s.itemsRequested} items` +
        `${s.deliveryFeeZar ? `  incl. delivery ${fmtMoney(s.deliveryFeeZar, currency)}` : ""}  ${basketPriceStatus(s)}${missing}`,
    );
  }
  lines.push("", `${split.itemsFound < split.itemsRequested ? "Partial split" : "Optimal split"}: ${fmtMoney(split.totalZar, currency)} across ${split.storesUsed.join(", ") || "no stores"}`);
  lines.push(`  items ${split.itemsFound}/${split.itemsRequested}, subtotal ${fmtMoney(split.subtotalZar, currency)}${currency === "ZAR" ? `, delivery ${fmtMoney(split.deliveryFeesZar, currency)}` : ", delivery excluded"}`);
  if (basketPriceStatus(split) === "confirmed" && split.verifiedSavingsVsBestSingleStoreZar != null
    && res.singleStoreOptions.some((s) => basketPriceStatus(s) === "confirmed")) {
    lines.push(`  saving vs best single store: ${fmtMoney(split.verifiedSavingsVsBestSingleStoreZar, currency)}`);
  } else lines.push(`  ${basketPriceStatus(split)} split, no comparable savings`);
  for (const li of split.lineItems) {
    lines.push(li.chosenOffer ? `    ${li.quantity}x ${basketOfferLine(li.chosenOffer, currency)}` : `    ${li.quantity}x ${li.query}  not found`);
  }
  lines.push(...footer(res, currency === "ZAR"));
  return `${lines.join("\n")}\n`;
}

export function formatProduct(res: ProductResponse & { rateLimit?: RateLimitInfo }): string {
  const p = res.product;
  const store = res.store ?? p.store;
  const code = normalizeCountryCode(store.includes("_") ? store.split("_")[0] : "ZA");
  const currency = code ? COUNTRY_CURRENCIES[code] : "";
  const lines = [
    p.name,
    `  Retailer:  ${p.storeName || p.store}`,
    `  Product id: ${p.productId}`,
    `  Price:     ${p.priceFormatted ?? fmtMoney(p.price, currency)}${typeof p.memberPrice === "number" ? ` (member ${fmtMoney(p.memberPrice, currency)})` : ""}`,
    `  Stock:     ${stockLabel(p)}`,
    `  Source:    ${formatPriceEvidence(p)}`,
  ];
  if (p.size) lines.push(`  Size:      ${p.size}`);
  if (p.unitPrice?.label) lines.push(`  Unit price: ${p.unitPrice.label}`);
  if (p.promotions?.length) lines.push(`  Promos:    ${p.promotions.join("; ")}`);
  if (p.barcodes?.length) lines.push(`  Barcodes:  ${p.barcodes.join(", ")}`);
  const link = p.url ?? p.retailerUrl;
  if (link) lines.push(`  Link:      ${link}`);
  lines.push(...formatRecovery(res, currency));
  lines.push(...footer(res));
  return `${lines.join("\n")}\n`;
}

export function formatStores(res: StoresResponse & { rateLimit?: RateLimitInfo }): string {
  const lines = [`Retailers (${res.country}, plan: ${res.plan})`, ""];
  for (const r of res.retailers) {
    const f = r.features;
    const flags = [
      priceSourceLabel(r.sourceKind),
      r.coverage ? `coverage: ${r.coverage.readiness} (sample only)` : null,
      f.liveStock ? "live stock" : "no stock data",
      f.promotions ? "promos" : null,
      `barcodes: ${f.barcodes}`,
    ].filter(Boolean);
    lines.push(`${pad(r.id, 11)} ${pad(r.displayName || r.name, 14)} ${r.includedInPlan === false ? "not in plan" : "in plan    "}  ${flags.join(", ")}`);
    lines.push(`${" ".repeat(12)}${r.pricingNote}`);
  }
  lines.push(...footer(res));
  return `${lines.join("\n")}\n`;
}

interface OpenApiDoc {
  openapi?: string;
  info?: { title?: string; version?: string; description?: string };
  servers?: Array<{ url?: string }>;
  paths?: Record<string, Record<string, { summary?: string }>>;
}

export function formatOpenApi(doc: OpenApiDoc, url: string): string {
  const lines = [
    `${doc.info?.title ?? "OpenAPI document"} v${doc.info?.version ?? "?"}  (OpenAPI ${doc.openapi ?? "?"})`,
    `Source: ${url}`,
  ];
  const servers = (doc.servers ?? []).map((s) => s.url).filter(Boolean);
  if (servers.length) lines.push(`Servers: ${servers.join(", ")}`);
  lines.push("", "Endpoints:");
  for (const [path, ops] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(ops)) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      lines.push(`  ${pad(method.toUpperCase(), 5)} ${pad(path, 22)} ${op.summary ?? ""}`.trimEnd());
    }
  }
  return `${lines.join("\n")}\n`;
}

function fmtMoney(value: number | null | undefined, currency: string | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "n/a";
  const sym = currency ? (CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `) : "";
  return `${sym}${value.toFixed(2)}`;
}

export function formatParsedCart(parsed: ParsedCart): string {
  const titleParts = [parsed.retailerName || parsed.retailer || "Unknown Store"];
  if (parsed.storeBranch) titleParts.push(`(${parsed.storeBranch})`);
  const lines: string[] = [
    `Parsed Cart: ${titleParts.join(" ")}`,
    `Country: ${parsed.country ?? "unknown"}  Currency: ${parsed.currency ?? "unknown"}  Area: ${parsed.area ?? "unknown"}`,
    `Items: ${parsed.computedItemCount} unit(s) across ${parsed.items.length} line(s)` +
      `${parsed.reportedItemCount !== null ? ` (reported: ${parsed.reportedItemCount})` : ""}` +
      `  Reconciled: ${parsed.reconciled ? "yes" : "no"}`,
    `Subtotal: ${fmtMoney(parsed.computedSubtotal, parsed.currency)}` +
      `${parsed.reportedSubtotal !== null ? ` (reported: ${fmtMoney(parsed.reportedSubtotal, parsed.currency)})` : ""}` +
      `${parsed.reportedSavings !== null ? `  Savings: ${fmtMoney(parsed.reportedSavings, parsed.currency)}` : ""}` +
      `${parsed.loyaltyPoints !== null ? `  Loyalty: ${fmtMoney(parsed.loyaltyPoints, parsed.currency)}` : ""}`,
    "",
  ];

  if (parsed.items.length === 0) {
    lines.push("No cart items found.");
  } else {
    lines.push(`${pad("Qty", 5)} ${pad("Item", 42)} ${pad("Search Query", 36)} ${pad("Unit", 9)} ${pad("Total", 9)} Save`);
    for (const item of parsed.items) {
      const qtyLabel = `${item.qty}${item.qtyInferred ? "*" : ""}`;
      const saveLabel = item.lineSavings !== null ? fmtMoney(item.lineSavings, parsed.currency) : "";
      lines.push(
        `${pad(qtyLabel, 5)} ${pad(item.rawName.slice(0, 41), 42)} ${pad(item.searchQuery.slice(0, 35), 36)} ` +
          `${pad(fmtMoney(item.unitPrice, parsed.currency), 9)} ${pad(fmtMoney(item.lineTotal, parsed.currency), 9)} ${saveLabel}`.trimEnd(),
      );
    }
  }

  if (parsed.warnings.length > 0) {
    lines.push("", "Warnings:");
    for (const w of parsed.warnings) lines.push(`  - ${w}`);
  }
  return `${lines.join("\n")}\n`;
}

export function formatCartAudit(audit: CartAuditResult): string {
  const code = normalizeCountryCode(audit.country);
  const cur = audit.parsed.currency ?? (code ? COUNTRY_CURRENCIES[code] : null);
  const branch = audit.parsed.storeBranch ? ` (${audit.parsed.storeBranch})` : "";
  const lines: string[] = [
    `Cart Audit: ${audit.parsed.retailerName || audit.parsed.retailer || "Pasted Cart"}${branch}`,
    `Pasted subtotal: ${fmtMoney(audit.pastedCartTotal, cur)} (${audit.parsed.items.length} lines, ${audit.parsed.computedItemCount} units)` +
      `${audit.pastedCartSavings !== null ? ` | Reported savings: ${fmtMoney(audit.pastedCartSavings, cur)}` : ""}` +
      `${audit.parsed.loyaltyPoints !== null ? ` | Loyalty: ${fmtMoney(audit.parsed.loyaltyPoints, cur)}` : ""}`,
    `${audit.country === "ZA" ? `Area: ${audit.area}  ` : ""}Country: ${audit.country}${audit.retailers ? `  Retailers: ${audit.retailers.join(", ")}` : ""}`,
  ];

  if (audit.warnings.length > 0) {
    lines.push("", "Warnings:");
    for (const w of audit.warnings) lines.push(`  - ${w}`);
  }

  lines.push("", "Line-by-line comparison:");
  for (const line of audit.lines) {
    const qtyTag = `${line.qty}x${line.qtyInferred ? "*" : ""}`;
    const pastedStr = line.pastedLineTotal !== null ? fmtMoney(line.pastedLineTotal, cur) : "n/a";
    if (!line.bestOffer) {
      lines.push(`  ${pad(qtyTag, 4)} ${line.rawName}  [pasted: ${pastedStr}] -> no confirmed match`);
      for (const offer of Object.values(line.offersByStore)) {
        lines.push(`    Excluded: ${offer.storeName} (${offer.stockState ?? "conditional"})  ${formatPriceEvidence(offer)}`);
      }
      continue;
    }
    const delta = line.potentialSavingVsPasted;
    const deltaStr =
      delta === null ? "" : delta > 0 ? `  (save ${fmtMoney(delta, cur)})` : delta < 0 ? `  (+${fmtMoney(Math.abs(delta), cur)})` : "  (same)";
    lines.push(
      `  ${pad(qtyTag, 4)} ${pad(line.rawName.slice(0, 38), 39)} pasted ${pad(pastedStr, 8)} -> ` +
        `${pad(line.bestOffer.storeName || line.bestOffer.store, 12)} ${fmtMoney(line.bestOffer.lineTotalZar, cur)}${deltaStr}  ${formatPriceEvidence(line.bestOffer)}`,
    );
  }

  lines.push("", "Single-store totals vs pasted cart:");
  for (const s of audit.singleStoreOptions) {
    const diff = pastedCartDifference(audit, s);
    const diffLabel = diff === null ? "no comparison" : diff > 0 ? `save ${fmtMoney(diff, cur)} before delivery` : diff < 0 ? `+${fmtMoney(Math.abs(diff), cur)} before delivery` : "even before delivery";
    const missing = s.missingItems.length ? `  missing: ${s.missingItems.join(", ")}` : "";
    lines.push(
      `  ${pad(s.storeName || s.store, 12)} ${pad(fmtMoney(s.totalZar, cur), 10)} ${s.itemsFound}/${s.itemsRequested} items` +
        `${s.deliveryFeeZar ? ` (incl. delivery ${fmtMoney(s.deliveryFeeZar, cur)})` : ""}  [${basketPriceStatus(s)}, ${diffLabel}]${missing}`,
    );
  }

  const split = audit.optimalSplitBasket;
  const splitDiff = pastedCartDifference(audit, split);
  const splitLabel =
    splitDiff === null ? `${basketPriceStatus(split)}, no comparison` :
    splitDiff > 0 ? `save ${fmtMoney(splitDiff, cur)} before delivery` : splitDiff < 0 ? `+${fmtMoney(Math.abs(splitDiff), cur)} before delivery` : "matches pasted before delivery";
  lines.push(
    "",
    `Optimal split: ${fmtMoney(split.totalZar, cur)} across ${split.storesUsed.join(", ") || "no stores"} (${split.itemsFound}/${split.itemsRequested} items, ${splitLabel})`,
  );

  lines.push(...footer(audit, audit.country === "ZA"));
  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Retailer filtering (compare) and basket item parsing
// ---------------------------------------------------------------------------

function lowestStores(offers: Offer[], eligible: (o: Offer) => boolean): string[] {
  const priced = offers.filter((o) => typeof o.price === "number" && eligible(o));
  if (priced.length === 0) return [];
  const min = Math.min(...priced.map((o) => o.price as number));
  return priced.filter((o) => o.price === min).map((o) => o.store);
}

/**
 * Defensively narrow responses from older servers that ignore the retailer filter.
 * Cheapest lists are recomputed over the kept offers; `saving` is cleared when offers were dropped.
 */
export function filterCompareByRetailers<T extends CompareResponse>(res: T, retailers: readonly string[]): T {
  const keep = new Set(retailers);
  const matches: CompareMatch[] = [];
  for (const m of res.matches) {
    const offers = m.offers.filter((o) => keep.has(o.store));
    if (offers.length === 0) continue;
    const dropped = offers.length !== m.offers.length;
    matches.push({
      ...m,
      offers,
      cheapestStores: dropped ? lowestStores(offers, (o) => o.inStock) : m.cheapestStores,
      lowestPriceStores: dropped ? lowestStores(offers, (o) => o.stockState !== "out_of_stock" && o.inStock !== false || o.stockState === "unknown") : m.lowestPriceStores,
      saving: dropped ? null : m.saving,
    });
  }
  const unmatched: Record<string, Product[]> = {};
  for (const [store, items] of Object.entries(res.unmatched ?? {})) {
    if (keep.has(store)) unmatched[store] = items;
  }
  return { ...res, matches, unmatched };
}

export function parseBasketItem(raw: string): string | { query: string; quantity: number } {
  const m = /^(\d{1,3})\s*[x×]\s*(.+)$/i.exec(raw.trim());
  if (m && Number.parseInt(m[1] as string, 10) > 0) {
    return { query: (m[2] as string).trim(), quantity: Number.parseInt(m[1] as string, 10) };
  }
  return raw.trim();
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function defaultIO(): CliIO {
  return {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
    env: process.env,
    readFile: (path) => fsReadFile(path, "utf8"),
    stdin: async () => {
      if (process.stdin.isTTY) {
        throw new UsageError("No cart text provided. Pipe cart text via stdin or pass --file <path>.");
      }
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : (chunk as Buffer));
      }
      return Buffer.concat(chunks).toString("utf8");
    },
  };
}

async function readCartInput(args: ParsedArgs, io: CliIO): Promise<string> {
  let raw = "";
  if (args.file && args.file !== "-") {
    if (!io.readFile) {
      throw new UsageError("File reading is not available in this environment.");
    }
    try {
      raw = await io.readFile(args.file);
    } catch (err) {
      throw new UsageError(`Could not read "${args.file}": ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (io.stdin) {
    raw = await io.stdin();
  } else {
    throw new UsageError("No cart input provided. Pass --file <path> or pipe cart text to stdin.");
  }
  if (!raw.trim()) {
    throw new UsageError("Cart input is empty. Paste webpage cart text via stdin or --file <path>.");
  }
  return raw;
}

/** Lookup order: --api-key, GROCERY_API_KEY, AZLABS_GROCERY_API_KEY, AZLABS_API_KEY. Blank values are skipped. */
export function resolveApiKey(explicit: string | undefined, env: Record<string, string | undefined>): string {
  for (const value of [explicit, env.GROCERY_API_KEY, env.AZLABS_GROCERY_API_KEY, env.AZLABS_API_KEY]) {
    if (value && value.trim()) return value.trim();
  }
  return "";
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function reportError(err: unknown, wantJson: boolean, io: CliIO): number {
  if (err instanceof UsageError) {
    io.stderr(`Error: ${err.message}\n`);
    return 2;
  }
  if (err instanceof AzLabsError) {
    if (wantJson) {
      io.stderr(json({
        error: { code: err.code, message: err.message, status: err.status,
          retryAfterSeconds: err instanceof AzLabsRateLimitError ? err.retryAfterSeconds : undefined },
        recovery: err.recovery, rateLimit: err.rateLimit,
      }));
      return 1;
    }
    const lines = [`Error${err.code ? ` [${err.code}]` : ""}: ${err.message}`];
    if (err.recovery && err.recovery.message !== err.message) lines.push(err.recovery.message);
    lines.push(...formatCreditStatus(err.rateLimit));
    if (err instanceof AzLabsAuthError) {
      lines.push(`Check your API key at ${DASHBOARD_URL}`);
      if (err.requiredPlan) lines.push(`Required plan: ${err.requiredPlan}`);
    }
    if (err instanceof AzLabsRateLimitError) {
      if (err.retryAfterSeconds !== null && err.retryAfterSeconds !== undefined) {
        lines.push(`Retry after ${err.retryAfterSeconds}s`);
      }
      if (err.upgradeUrl && err.code !== "attempt_limit_reached") lines.push(`Upgrade: ${err.upgradeUrl}`);
    }
    io.stderr(`${lines.join("\n")}\n`);
    return 1;
  }
  const message = err instanceof Error ? err.message : String(err);
  io.stderr(wantJson ? json({ error: { code: "unexpected_error", message } }) : `Error: ${message}\n`);
  return 1;
}

async function fetchOpenApi(baseUrl: string, io: CliIO): Promise<{ url: string; text: string; doc: OpenApiDoc }> {
  const fetchFn = io.fetch ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    throw new UsageError("No global fetch found. Use Node.js 18 or newer.");
  }
  const url = `${baseUrl.replace(/\/+$/, "")}/openapi.json`;
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { Accept: "application/json", "X-AZLabs-Client": "cli" } });
  } catch (err) {
    throw new AzLabsError(`Could not reach ${url}: ${err instanceof Error ? err.message : String(err)}`, {
      status: 0,
      code: "network_error",
    });
  }
  const text = await res.text();
  if (!res.ok) {
    throw new AzLabsError(`OpenAPI request failed with HTTP ${res.status} at ${url}.`, {
      status: res.status,
      code: `http_${res.status}`,
    });
  }
  let doc: OpenApiDoc;
  try {
    doc = JSON.parse(text) as OpenApiDoc;
  } catch {
    throw new AzLabsError(`Response from ${url} was not valid JSON.`, { status: res.status, code: "invalid_response" });
  }
  return { url, text, doc };
}

/** Run the CLI. Returns the process exit code and never throws. */
export async function runCli(argv: readonly string[], ioOverrides: Partial<CliIO> = {}): Promise<number> {
  const io: CliIO = { ...defaultIO(), ...ioOverrides };
  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
  } catch (err) {
    return reportError(err, false, io);
  }

  if (args.version) {
    io.stdout(`${CLI_NAME} ${CLI_VERSION}\n`);
    return 0;
  }
  if (args.help || args.command === null || args.command === "help") {
    const text = helpText();
    if (args.command === null && !args.help) {
      io.stderr(text);
      return 2;
    }
    io.stdout(text);
    return 0;
  }

  const command = args.command as Command;
  if (!(COMMANDS as readonly string[]).includes(command)) {
    io.stderr(`Error: Unknown command "${args.command}". Run "${CLI_NAME} --help".\n`);
    return 2;
  }

  try {
    const baseUrl = (args.baseUrl ?? io.env.GROCERY_API_BASE_URL ?? DEFAULT_BASE_URL).trim();
    const area = parseArea(args.area);
    const age = (value: string | undefined, max: number) => {
      if (value === undefined) return undefined;
      if (!/^\d+$/.test(value) || Number(value) > max) throw new UsageError(`Age must be an integer from 0 to ${max}.`);
      return Number(value);
    };
    const freshness = {
      maxObservationAgeDays: age(args.maxObservationAgeDays, 365),
      maxCacheAgeSeconds: age(args.maxCacheAgeSeconds, 86400),
    };
    const location = { postcode: args.postcode, storeId: args.storeId, requireExact: args.requireExact, ...freshness };
    if (!["compare", "search", "product", "basket", "audit-cart"].includes(command)) {
      if (args.postcode || args.storeId || args.requireExact) throw new UsageError("Location filters apply to compare, search, product, basket and audit-cart.");
      if (command !== "barcode" && (args.maxObservationAgeDays || args.maxCacheAgeSeconds)) throw new UsageError("Freshness filters require a price lookup.");
    }
    const country = parseCountry(args.country);
    if (args.recovery === false && command !== "compare" && command !== "search") {
      throw new UsageError("--no-recovery applies to compare and search.");
    }
    if (command === "barcode" && country && country !== "ZA") throw new UsageError("Barcode lookup supports South Africa only.");
    if (command !== "history" && [args.productId, args.priceLocation, args.size, args.from, args.to].some((v) => v !== undefined)) {
      throw new UsageError("--product-id, --price-location, --size, --from and --to are history filters.");
    }
    const currency = COUNTRY_CURRENCIES[country ?? "ZA"];
    const emit = (value: unknown, formatted: () => string) => io.stdout(args.json ? json(value) : formatted());

    if (command === "starters") {
      const code = country ?? "ZA";
      const starters = getMarketStarters(code);
      emit({ country: code, ...starters }, () =>
        `Sample queries (${code}, ${starters.currency})\nSearch: ${starters.chips.join(", ")}\nCompare: ${starters.comparisons.join(", ")}\nBasket: ${starters.basket.join(", ")}\n`,
      );
      return 0;
    }

    if (command === "openapi") {
      const { url, text, doc } = await fetchOpenApi(baseUrl, io);
      io.stdout(args.json ? `${JSON.stringify(JSON.parse(text), null, 2)}\n` : formatOpenApi(doc, url));
      return 0;
    }

    if (command === "parse-cart") {
      const rawText = await readCartInput(args, io);
      const parsed = parseCartText(rawText);
      emit(parsed, () => formatParsedCart(parsed));
      return 0;
    }

    // Validate arguments before requiring a key so usage mistakes are reported first.
    let rawCartText = "";
    let parsedCartCountry: string | undefined;
    if (command === "audit-cart") {
      rawCartText = await readCartInput(args, io);
      const preview = parseCartText(rawCartText);
      if (preview.items.length === 0) {
        throw new UsageError("No cart items could be parsed from the input.");
      }
      parsedCartCountry = typeof preview.country === "string" ? preview.country : undefined;
    }
    const retailers = parseRetailers(args.retailers, country ?? parsedCartCountry);
    const limit = parseLimit(args.limit);
    if (command === "compare" && limit && limit > MAX_COMPARE_LIMIT) throw new UsageError("compare --limit must be between 1 and 10.");
    if (command === "search" && limit && limit > MAX_SEARCH_LIMIT) throw new UsageError("search --limit must be between 1 and 20.");
    let query = "";
    if (command === "history") {
      query = args.positionals.join(" ").trim();
      if (Boolean(query) === Boolean(args.productId?.trim()) || (query && (query.length < 2 || query.length > 100)) ||
          (args.productId && args.productId.trim().length > 256)) {
        throw new UsageError("history requires either a name (2–100 characters) or --product-id <id>.");
      }
      if (limit && limit > 500) throw new UsageError("history --limit must be between 1 and 500.");
      if (area && country && country !== "ZA") throw new UsageError("history --area applies to South Africa only.");
    }
    if (command === "compare" || command === "search") query = requireText("<query>", args.positionals);
    if (command === "barcode") {
      const ean = args.positionals[0]?.trim() ?? "";
      if (!/^\d{8,14}$/.test(ean)) throw new UsageError("barcode needs <ean>: 8 to 14 digits (EAN-8, UPC-A, EAN-13, GTIN-14).");
      query = ean;
    }
    if (command === "basket") {
      if (args.positionals.length === 0) throw new UsageError("basket needs at least one item.");
      if (args.positionals.length > MAX_BASKET_ITEMS) {
        throw new UsageError(`basket accepts at most ${MAX_BASKET_ITEMS} items (got ${args.positionals.length}).`);
      }
    }
    if (command === "product" && args.positionals.length < 2) {
      throw new UsageError("product needs <retailer> <id>, for example: product pnp 000000000000123456_EA");
    }

    const apiKey = resolveApiKey(args.apiKey, io.env);
    if (!apiKey) {
      io.stderr(
        `Error: Missing API key. Set AZLABS_API_KEY (or GROCERY_API_KEY) or pass --api-key.\n` +
          `Get a free key at ${DASHBOARD_URL}\n`,
      );
      return 1;
    }

    const client = createGroceryClient({ apiKey, baseUrl, ...(io.fetch ? { fetch: io.fetch } : {}) });

    switch (command) {
      case "history": {
        const res = await client.getPriceHistory({
          ...(query ? { q: query } : { productId: args.productId! }),
          clientSource: "cli", country, area, store: retailers?.join(","), limit,
          size: args.size, priceLocation: args.priceLocation, from: args.from, to: args.to,
        });
        emit(res, () => [formatPriceHistory(res), ...footer(res)].join("\n") + "\n");
        return 0;
      }
      case "audit-cart": {
        const res = await auditCart(client, rawCartText, {
          clientSource: "cli",
          ...location,
          ...(area ? { area } : {}),
          ...(country ? { country } : {}),
          ...(retailers ? { retailers } : {}),
          ...(args.delivery ? { includeDeliveryFees: true } : {}),
        });
        emit(res, () => formatCartAudit(res));
        return 0;
      }
      case "compare": {
        let res = await client.compare(query, {
          recovery: args.recovery,
          clientSource: "cli",
          ...location,
          area,
          limit,
          ...(country ? { country } : {}),
          store: retailers?.join(","),
        });
        if (retailers) res = filterCompareByRetailers(res, retailers);
        emit(res, () => formatCompare(res, res.currency ?? currency));
        return 0;
      }
      case "search": {
        const res = await client.search(query, {
          recovery: args.recovery,
          clientSource: "cli", store: retailers?.join(",") ?? "all", area, limit, country, ...location,
        });
        emit(res, () => formatSearch(res, res.currency ?? currency));
        return 0;
      }
      case "barcode": {
        const res = await client.lookupBarcode(query, { clientSource: "cli", area, store: retailers?.join(","), ...freshness });
        emit(res, () => formatBarcode(res));
        return 0;
      }
      case "basket": {
        const res = await client.optimizeBasket({
          items: args.positionals.map(parseBasketItem),
          ...location,
          ...(area ? { area } : {}),
          ...(country ? { country: country.toLowerCase() } : {}),
          ...(args.delivery ? { includeDeliveryFees: true } : {}),
        }, { clientSource: "cli" });
        emit(res, () => formatBasket(res, res.currency ?? currency));
        return 0;
      }
      case "product": {
        const res = await client.getProduct(args.positionals[0] as string, args.positionals.slice(1).join(" "), { clientSource: "cli", area, ...location });
        emit(res, () => formatProduct(res));
        return 0;
      }
      case "stores": {
        const res = await client.listStores({ clientSource: "cli", country });
        emit(res, () => formatStores(res));
        return 0;
      }
    }
    return 0;
  } catch (err) {
    return reportError(err, args.json, io);
  }
}
