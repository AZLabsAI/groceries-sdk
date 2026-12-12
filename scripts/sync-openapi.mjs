#!/usr/bin/env node

/**
 * Fetches, validates, and syncs the official AZ Labs Grocery Data API
 * OpenAPI 3.1.0 specification from https://azlabs.ai/api/v1/grocery/openapi.json.
 *
 * Usage:
 *   node scripts/sync-openapi.mjs          # Fetch, validate, and write spec
 *   node scripts/sync-openapi.mjs --check  # Fetch and verify local spec matches live spec
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, "..");
const OPENAPI_URL =
  process.env.AZLABS_OPENAPI_URL || "https://azlabs.ai/api/v1/grocery/openapi.json";
const TARGET_PATHS = [
  resolve(ROOT_DIR, "openapi/grocery-api-v1.openapi.json"),
  resolve(ROOT_DIR, "packages/mcp/openapi/grocery-api-v1.openapi.json"),
];

const REQUIRED_PATHS = [
  "/compare",
  "/search",
  "/products",
  "/barcode/{ean}",
  "/stores",
  "/optimize-basket",
  "/compare-payload",
  "/price-history",
  "/watchlists",
];

const REQUIRED_SCHEMAS = [
  "Error",
  "Notice",
  "Location",
  "StoreSelection",
  "BasketLineOffer",
  "Product",
  "Offer",
  "Match",
  "CompareResponse",
  "BarcodeLookup",
  "BarcodeResponse",
  "SearchResponse",
  "OptimizeBasketRequest",
  "OptimizeBasketResponse",
  "ComparePayloadRequest",
];

const REQUIRED_AREAS = [
  "western-cape",
  "gauteng",
  "kwazulu-natal",
  "eastern-cape",
  "free-state",
  "limpopo",
  "mpumalanga",
  "north-west",
  "northern-cape",
];

function validateOpenApiSpec(spec) {
  if (!spec || typeof spec !== "object") {
    throw new Error("OpenAPI response is not a JSON object.");
  }
  if (spec.openapi !== "3.1.0") {
    throw new Error(`Expected OpenAPI version 3.1.0, got ${String(spec.openapi)}`);
  }
  if (!spec.info?.title || !spec.info?.version) {
    throw new Error("OpenAPI spec is missing info.title or info.version.");
  }
  const paths = spec.paths ?? {};
  for (const path of REQUIRED_PATHS) {
    if (!paths[path]) {
      throw new Error(`OpenAPI spec is missing required path: ${path}`);
    }
  }
  const schemas = spec.components?.schemas ?? {};
  for (const operation of ["get", "post", "patch", "delete"]) {
    if (!paths["/watchlists"][operation]) throw new Error(`Missing /watchlists ${operation}`);
  }
  const point = paths["/price-history"].get?.responses?.["200"]?.content?.["application/json"]?.schema?.properties?.points?.items;
  for (const field of ["origin", "date", "priceLocation", "sourceKind", "fetchedAt", "observedAt"]) {
    if (!point?.properties?.[field]) throw new Error(`Missing price history field: ${field}`);
  }
  for (const schema of REQUIRED_SCHEMAS) {
    if (!schemas[schema]) {
      throw new Error(`OpenAPI spec is missing required schema: ${schema}`);
    }
  }
  const compareParams = paths["/compare"]?.get?.parameters ?? [];
  for (const schema of ["Product", "BasketLineOffer"]) {
    for (const field of ["sourceKind", "observedAt", "fetchedAt", "cacheStatus", "cacheAgeSeconds", "priceLocation"]) {
      if (!schemas[schema].properties?.[field]) throw new Error(`Missing price evidence: ${schema}.${field}`);
    }
  }
  for (const schema of ["CompareResponse", "SearchResponse", "OptimizeBasketResponse"]) {
    if (!schemas[schema].properties?.storeSelection) throw new Error(`Missing storeSelection: ${schema}`);
  }
  const areaParam = compareParams.find((p) => p.name === "area");
  const areaEnum = areaParam?.schema?.enum ?? [];
  for (const area of REQUIRED_AREAS) {
    if (!areaEnum.includes(area)) {
      throw new Error(`OpenAPI spec is missing required area slug: ${area}`);
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has("--check");
  const validateLocalOnly = args.has("--validate-local");

  if (validateLocalOnly) {
    const primary = await readFile(TARGET_PATHS[0], "utf8");
    const parsed = JSON.parse(primary);
    validateOpenApiSpec(parsed);
    for (const target of TARGET_PATHS.slice(1)) {
      const copy = await readFile(target, "utf8");
      if (copy !== primary) {
        throw new Error(`OpenAPI mirror out of sync: ${target}`);
      }
    }
    console.log(
      `[sync-openapi] Local spec valid: OpenAPI ${parsed.openapi}, v${parsed.info.version}, ${Object.keys(parsed.paths).length} paths.`,
    );
    return;
  }

  console.log(`[sync-openapi] Fetching ${OPENAPI_URL}...`);
  const response = await fetch(OPENAPI_URL, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch OpenAPI spec: HTTP ${response.status} ${response.statusText}`);
  }

  const spec = await response.json();
  validateOpenApiSpec(spec);

  const formatted = `${JSON.stringify(spec, null, 2)}\n`;

  if (checkOnly) {
    let allMatch = true;
    for (const target of TARGET_PATHS) {
      let existing = "";
      try {
        existing = await readFile(target, "utf8");
      } catch {
        console.error(`[sync-openapi] Missing file: ${target}`);
        allMatch = false;
        continue;
      }
      if (existing !== formatted) {
        console.error(`[sync-openapi] Out of sync: ${target}`);
        allMatch = false;
      }
    }
    if (!allMatch) {
      console.error("[sync-openapi] Run `node scripts/sync-openapi.mjs` to refresh.");
      process.exit(1);
    }
    console.log(
      `[sync-openapi] Up to date: OpenAPI ${spec.openapi}, v${spec.info.version}, ${Object.keys(spec.paths).length} paths.`,
    );
    return;
  }

  for (const target of TARGET_PATHS) {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, formatted, "utf8");
    console.log(`[sync-openapi] Wrote ${target} (${formatted.length} bytes)`);
  }

  console.log(
    `[sync-openapi] Synced OpenAPI ${spec.openapi} (${spec.info.title} v${spec.info.version}) with ${Object.keys(spec.paths).length} endpoints.`,
  );
}

main().catch((err) => {
  console.error("[sync-openapi] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
