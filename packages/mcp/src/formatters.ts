import {
  CURRENCY_SYMBOLS,
  formatCreditStatus,
  formatRecovery,
  basketPriceStatus,
  pastedCartDifference,
  formatPriceEvidence,
  formatPriceLocations,
  priceSourceLabel,
  COUNTRY_CURRENCIES,
  normalizeCountryCode,
  type BarcodeResponse,
  type CartAuditResult,
  type CompareResponse,
  type Notice,
  type OptimizeBasketResponse,
  type ParsedCart,
  type Product,
  type ProductResponse,
  type RateLimitInfo,
  type SearchResponse,
  type StoresResponse,
  type StoreSelection,
  type WithRateLimit,
} from "@azlabsai/groceries";

function currencyForCountry(country?: string): string {
  const code = normalizeCountryCode(country ?? "ZA");
  return code ? COUNTRY_CURRENCIES[code] : "";
}

function formatAmount(amount: number | null | undefined, currency = "ZAR", fallback?: string): string {
  if (typeof amount === "number" && Number.isFinite(amount)) {
    return `${CURRENCY_SYMBOLS[currency] ?? (currency ? `${currency} ` : "")}${amount.toFixed(2)}`;
  }
  return fallback || "Price unavailable";
}

function formatPricedAt(pricedAt?: Record<string, string>, selection?: StoreSelection): string[] {
  const lines = formatPriceLocations(pricedAt, selection);
  return lines.length ? ["**Retailer pricing locations**", ...lines.map((line) => `- ${line}`)] : [];
}

function formatNoticesAndErrors(
  notices?: Notice[],
  errors?: Record<string, string>,
): string[] {
  const lines: string[] = [];
  if (notices && notices.length > 0) {
    lines.push("**Notices:**");
    for (const notice of notices) {
      const planSuffix = notice.requiredPlan ? ` (requires ${notice.requiredPlan})` : "";
      lines.push(`- \`${notice.code}\`: ${notice.message}${planSuffix}`);
    }
  }
  if (errors && Object.keys(errors).length > 0) {
    lines.push("**Retailer Errors:**");
    for (const [store, message] of Object.entries(errors)) {
      lines.push(`- \`${store}\`: ${message}`);
    }
  }
  return lines;
}

function formatRateLimitLine(rateLimit?: RateLimitInfo): string | null {
  if (!rateLimit) return null;
  const parts: string[] = [];
  if (rateLimit.remaining !== null && rateLimit.limit !== null) {
    parts.push(`daily remaining ${rateLimit.remaining}/${rateLimit.limit}`);
  }
  if (rateLimit.monthlyRemaining !== null) {
    parts.push(`monthly remaining ${rateLimit.monthlyRemaining}`);
  }
  parts.push(...formatCreditStatus(rateLimit));
  return parts.length > 0 ? `_Quota: ${parts.join(" | ")}_` : null;
}

function formatProductOfferLine(offer: Product, currency = "ZAR"): string {
  const parts: string[] = [
    `**${offer.storeName}** (\`${offer.store}\`, id: \`${offer.productId}\`)`,
    offer.priceFormatted || formatAmount(offer.price, currency),
    formatPriceEvidence(offer),
  ];
  if (typeof offer.memberPrice === "number") {
    parts.push(`member: ${formatAmount(offer.memberPrice, currency)}`);
  }
  if (offer.unitPrice?.label) {
    parts.push(offer.unitPrice.label);
  }
  const stock = offer.stockState ?? (offer.inStock ? "in_stock" : "out_of_stock");
  parts.push(`stock: ${stock}`);
  if (offer.promotions?.length) {
    parts.push(`promos: ${offer.promotions.join("; ")}`);
  }
  if (offer.url) {
    parts.push(`[Buy link](${offer.url})`);
  }
  return `- ${parts.join(" | ")}`;
}

function withJsonBlock(markdownLines: string[], payload: unknown): string {
  return `${markdownLines.join("\n")}\n\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``;
}

export function formatCompareResult(result: WithRateLimit<CompareResponse>, country = "ZA"): string {
  const currency = result.currency ?? currencyForCountry(result.country ?? country);
  const lines: string[] = [
    `## Price Comparison: "${result.query}"`,
    `${country === "ZA" ? `Area: \`${result.area ?? "western-cape"}\`` : `Country: \`${country}\``}${result.fetchedAt ? ` | Fetched: ${result.fetchedAt}` : ""}`,
  ];

  lines.push(...formatPricedAt(result.pricedAt, result.storeSelection));

  if (result.matches.length === 0) {
    lines.push("No cross-retailer matched products were found.");
  } else {
    lines.push(`### Matched Products (${result.matches.length})`);
    for (const match of result.matches) {
      const sizeText = match.size ? ` (${match.size})` : "";
      const matchedBy = match.matchedBy ? ` [matchedBy: ${match.matchedBy}]` : "";
      lines.push(`\n#### ${match.name}${sizeText}${matchedBy}`);

      const cheapest = match.cheapestStores.length ? match.cheapestStores.join(", ") : "none confirmed in stock";
      const lowest = match.lowestPriceStores.length ? match.lowestPriceStores.join(", ") : "none";
      lines.push(`- **Cheapest (confirmed in stock, \`cheapestStores\`):** ${cheapest}`);
      lines.push(`- **Lowest price (\`lowestPriceStores\`):** ${lowest}`);

      const differs =
        match.cheapestStores.join(",") !== match.lowestPriceStores.join(",");
      if (differs) {
        lines.push(
          "- _Note: `cheapestStores` and `lowestPriceStores` differ because some retailers publish prices without live stock confirmation._",
        );
      }
      if (typeof match.saving === "number" && match.saving > 0) {
        lines.push(`- **Potential saving:** ${formatAmount(match.saving, currency)}`);
      }
      for (const offer of match.offers) {
        lines.push(formatProductOfferLine(offer, currency));
      }
    }
  }

  const unmatchedEntries = Object.entries(result.unmatched ?? {}).filter(
    ([, items]) => Array.isArray(items) && items.length > 0,
  );
  if (unmatchedEntries.length > 0) {
    const summary = unmatchedEntries.map(([store, items]) => `${store}: ${items.length}`).join(", ");
    lines.push(`\n**Unmatched retailer listings:** ${summary}`);
  }

  lines.push(...formatRecovery(result, currency), ...formatNoticesAndErrors(result.notices, result.errors));
  const quotaLine = formatRateLimitLine(result.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, result);
}

export function formatSearchResult(result: WithRateLimit<SearchResponse>, country = "ZA"): string {
  const currency = result.currency ?? currencyForCountry(result.country ?? country);
  const lines: string[] = [
    `## Grocery Search: "${result.query}"`,
    `Stores: ${result.stores.map((s) => `\`${s}\``).join(", ")} | ${country === "ZA" ? `Area: \`${result.area ?? "western-cape"}\`` : `Country: \`${country}\``}${result.fetchedAt ? ` | Fetched: ${result.fetchedAt}` : ""}`,
  ];

  lines.push(...formatPricedAt(result.pricedAt, result.storeSelection));

  if (result.products.length === 0) {
    lines.push("No products returned.");
  } else {
    lines.push(`### Products (${result.products.length})`);
    for (const product of result.products) {
      lines.push(`- **${product.name}**: ${formatProductOfferLine(product, currency).slice(2)}`);
    }
  }

  lines.push(...formatRecovery(result, currency), ...formatNoticesAndErrors(result.notices, result.errors));
  const quotaLine = formatRateLimitLine(result.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, result);
}

export function formatBarcodeResult(result: WithRateLimit<BarcodeResponse>): string {
  const lines: string[] = [
    `## Barcode Lookup: \`${result.barcode}\` (${result.format})`,
    `Found: **${result.found ? "Yes" : "No"}** | Area: \`${result.area ?? "western-cape"}\`${result.fetchedAt ? ` | Fetched: ${result.fetchedAt}` : ""}`,
  ];

  lines.push(...formatPricedAt(result.pricedAt, result.storeSelection));

  if (result.lookup.seed) {
    const storeSuffix = result.lookup.seed.store ? ` via \`${result.lookup.seed.store}\`` : "";
    lines.push(
      `**Lookup Seed:** "${result.lookup.seed.name}" (\`${result.lookup.seed.source}\`${storeSuffix})`,
    );
  } else {
    lines.push("**Lookup Seed:** None available.");
  }

  lines.push("### Retailer Verification (`lookup.retailers`)");
  for (const [store, info] of Object.entries(result.lookup.retailers)) {
    const pid = info.productId ? ` (productId: \`${info.productId}\`)` : "";
    const note = info.note ? `: ${info.note}` : "";
    lines.push(`- \`${store}\`: **${info.status}**${pid}${note}`);
  }
  lines.push(
    "_Important: Only treat a retailer as not stocking this barcode when status is `not_found`. Status `unverifiable` (e.g. Makro), `not_searched`, or `not_in_plan` does not mean out of range._",
  );

  if (result.matches.length > 0) {
    lines.push("### Verified Offers");
    for (const match of result.matches) {
      lines.push(`#### ${match.name}${match.size ? ` (${match.size})` : ""}`);
      lines.push(
        `- **Cheapest (in stock):** ${match.cheapestStores.join(", ") || "none confirmed"} | **Lowest price:** ${match.lowestPriceStores.join(", ") || "none"}`,
      );
      if (match.cheapestStores.join(",") !== match.lowestPriceStores.join(",")) {
        lines.push(
          "- _Note: `cheapestStores` and `lowestPriceStores` differ due to unconfirmed stock at one or more retailers._",
        );
      }
      for (const offer of match.offers) {
        lines.push(formatProductOfferLine(offer));
      }
    }
  }

  const unmatchedEntries = Object.entries(result.unmatched ?? {}).filter(
    ([, items]) => Array.isArray(items) && items.length > 0,
  );
  if (unmatchedEntries.length > 0) {
    lines.push("### Unverified / Additional Candidates (`unmatched`)");
    for (const [store, items] of unmatchedEntries) {
      for (const item of items) {
        lines.push(`- \`${store}\` (unverified candidate): ${item.name}: ${formatAmount(item.price, "ZAR", item.priceFormatted)} | ${formatPriceEvidence(item)}${item.url ? ` | [Buy link](${item.url})` : ""}`);
      }
    }
  }

  lines.push(...formatRecovery(result, "ZAR"), ...formatNoticesAndErrors(result.notices, result.errors));
  const quotaLine = formatRateLimitLine(result.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, result);
}

export function formatBasketResult(result: WithRateLimit<OptimizeBasketResponse>, country = "ZA"): string {
  const currency = result.currency ?? currencyForCountry(result.country ?? country);
  const split = result.optimalSplitBasket;
  const lines: string[] = [
    `## Optimized Grocery Basket (${result.mode})`,
    `${country === "ZA" ? `Area: \`${result.area ?? "western-cape"}\`` : `Country: \`${country}\``}${result.fetchedAt ? ` | Fetched: ${result.fetchedAt}` : ""}`,
  ];

  lines.push(...formatPricedAt(result.pricedAt, result.storeSelection));

  lines.push(...formatRecovery(result, currency));
  if (split.itemsFound === 0) {
    lines.push("No lines priced. Basket total unavailable.", ...formatNoticesAndErrors(result.notices, result.errors));
    const quota = formatRateLimitLine(result.rateLimit);
    if (quota) lines.push(quota);
    return withJsonBlock(lines, result);
  }
  const partial = split.itemsFound < split.itemsRequested;
  if (partial) lines.push("Partial basket. Subtotals exclude unpriced lines.");
  lines.push("### Single-Store Rankings");
  if (result.singleStoreOptions.length === 0) {
    lines.push("No single store fulfilled items in this basket.");
  } else {
    for (const option of result.singleStoreOptions) {
      const missing = option.missingItems.length
        ? ` | missing: ${option.missingItems.join(", ")}`
        : "";
      lines.push(
        `- **${option.storeName}** (\`${option.store}\`): ${option.itemsFound}/${option.itemsRequested} items | subtotal ${formatAmount(option.subtotalZar, currency)}${country === "ZA" ? ` + delivery ${formatAmount(option.deliveryFeeZar, currency)}` : ""} = **${formatAmount(option.totalZar, currency)}** (${basketPriceStatus(option)})${missing}`,
      );
    }
  }

  const comparable = basketPriceStatus(split) === "confirmed" && split.verifiedSavingsVsBestSingleStoreZar != null
    && result.singleStoreOptions.some((s) => basketPriceStatus(s) === "confirmed");
  lines.push(partial ? "### Partial Split Basket" : "### Optimal Split Basket");
  lines.push(
    `- **Stores used:** ${split.storesUsed.join(", ") || "none"} (${split.itemsFound}/${split.itemsRequested} items found)`,
  );
  lines.push(
    `- **Total:** **${formatAmount(split.totalZar, currency)}** (subtotal ${formatAmount(split.subtotalZar, currency)}${country === "ZA" ? ` + delivery ${formatAmount(split.deliveryFeesZar, currency)}` : "; delivery excluded"}) | ${comparable ? `**Savings vs best single store:** ${formatAmount(split.verifiedSavingsVsBestSingleStoreZar, currency)}` : `${basketPriceStatus(split)} split, no comparable savings`}`,
  );

  lines.push("### Line Items");
  for (const item of split.lineItems) {
    if (!item.chosenOffer) {
      lines.push(`- **${item.query}** (x${item.quantity}): No matching offer found`);
      continue;
    }
    const offer = item.chosenOffer;
    const link = offer.url ? ` | [Buy link](${offer.url})` : "";
    const promo = offer.promotions.length ? ` | promos: ${offer.promotions.join("; ")}` : "";
    lines.push(
      `- **${item.query}** (x${item.quantity}) -> **${offer.storeName}**: ${offer.name} @ ${formatAmount(offer.unitPriceZar, currency)} each = **${formatAmount(offer.lineTotalZar, currency)}**${promo} | ${formatPriceEvidence(offer)}${link}`,
    );
  }

  lines.push(...formatNoticesAndErrors(result.notices, result.errors));
  const quotaLine = formatRateLimitLine(result.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, result);
}

export function formatProductResult(result: WithRateLimit<ProductResponse>): string {
  const p = result.product;
  const store = result.store ?? p.store;
  const currency = currencyForCountry(store.includes("_") ? store.split("_")[0] : "ZA");
  const lines: string[] = [
    `## Product Detail: ${p.name}`,
    `- **Retailer:** ${p.storeName} (\`${result.store}\`) | **Product ID:** \`${p.productId}\``,
    `- **Price:** ${p.priceFormatted || formatAmount(p.price, currency)}${typeof p.memberPrice === "number" ? ` | **Member Price:** ${formatAmount(p.memberPrice, currency)}` : ""}${typeof p.oldPrice === "number" ? ` | **Was:** ${formatAmount(p.oldPrice, currency)}` : ""}`,
    `- **Stock:** ${p.stockState ?? (p.inStock ? "in_stock" : "out_of_stock")}${p.unitPrice?.label ? ` | **Unit Price:** ${p.unitPrice.label}` : ""}${p.size ? ` | **Size:** ${p.size}` : ""}`,
  ];
  if (p.promotions?.length) {
    lines.push(`- **Promotions:** ${p.promotions.join("; ")}`);
  }
  if (p.barcodes?.length) {
    lines.push(`- **Barcodes:** ${p.barcodes.join(", ")}`);
  }
  if (p.url) {
    lines.push(`- **Buy Link:** ${p.url}`);
  }
  lines.push(`- **Price source:** ${formatPriceEvidence(p)}`);

  lines.push(...formatRecovery(result, currency), ...formatNoticesAndErrors(result.notices));
  const quotaLine = formatRateLimitLine(result.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, result);
}

export function formatStoresResult(result: WithRateLimit<StoresResponse>): string {
  const lines: string[] = [
    `## Supported Grocery Retailers (${result.country})`,
    `Active Plan: \`${result.plan}\` | Total Retailers: **${result.count}** (0 quota consumed)`,
  ];

  for (const retailer of result.retailers) {
    const planFlag =
      retailer.includedInPlan === undefined
        ? ""
        : retailer.includedInPlan
          ? " [included in plan]"
          : " [upgrade required]";
    lines.push(
      `- **${retailer.name}** (\`${retailer.id}\`)${planFlag}: ${priceSourceLabel(retailer.sourceKind)} | pricing: \`${retailer.pricing}\`, liveStock: \`${retailer.features.liveStock}\`, barcodes: \`${retailer.features.barcodes}\`. ${retailer.pricingNote}`,
    );
    if (retailer.coverage) lines.push(`  Coverage: ${retailer.coverage.readiness} (sample only).`);
  }

  return withJsonBlock(lines, result);
}

function formatMoney(amount: number | null | undefined, currency?: string | null): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "n/a";
  const sym = currency ? (CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `) : "";
  return `${sym}${amount.toFixed(2)}`;
}

export function formatParsedCartResult(parsed: ParsedCart): string {
  const storeTitle = parsed.retailerName || parsed.retailer || "Unknown Store";
  const branch = parsed.storeBranch ? ` (${parsed.storeBranch})` : "";
  const lines: string[] = [
    `## Parsed Grocery Cart: ${storeTitle}${branch}`,
    `Country: \`${parsed.country ?? "unknown"}\` | Currency: \`${parsed.currency ?? "unknown"}\` | Area: \`${parsed.area ?? "unknown"}\` | Reconciled: **${parsed.reconciled ? "Yes" : "No"}**`,
    `- **Items:** ${parsed.computedItemCount} unit(s) across ${parsed.items.length} line(s)${parsed.reportedItemCount !== null ? ` (cart header reported ${parsed.reportedItemCount})` : ""}`,
    `- **Subtotal:** ${formatMoney(parsed.computedSubtotal, parsed.currency)}${parsed.reportedSubtotal !== null ? ` (cart reported ${formatMoney(parsed.reportedSubtotal, parsed.currency)})` : ""}${parsed.reportedSavings !== null ? ` | **Reported Savings:** ${formatMoney(parsed.reportedSavings, parsed.currency)}` : ""}${parsed.loyaltyPoints !== null ? ` | **Loyalty Points:** ${formatMoney(parsed.loyaltyPoints, parsed.currency)}` : ""}`,
  ];

  if (parsed.warnings.length > 0) {
    lines.push("### Warnings");
    for (const warning of parsed.warnings) {
      lines.push(`- ${warning}`);
    }
  }

  lines.push("### Line Items");
  if (parsed.items.length === 0) {
    lines.push("No cart items found.");
  } else {
    for (const item of parsed.items) {
      const qtyTag = `${item.qty}x${item.qtyInferred ? " (inferred)" : ""}`;
      const saveTag = item.lineSavings !== null ? ` | save ${formatMoney(item.lineSavings, parsed.currency)}` : "";
      const urlTag = item.productUrl ? ` | [Link](${item.productUrl})` : "";
      lines.push(
        `- **${qtyTag} ${item.rawName}** -> query: \`${item.searchQuery}\` | unit ${formatMoney(item.unitPrice, parsed.currency)} | total **${formatMoney(item.lineTotal, parsed.currency)}**${saveTag}${urlTag}`,
      );
    }
  }

  return withJsonBlock(lines, parsed);
}

export function formatCartAuditResult(audit: CartAuditResult): string {
  const cur = audit.currency ?? currencyForCountry(audit.country);
  const branch = audit.parsed.storeBranch ? ` (${audit.parsed.storeBranch})` : "";
  const lines: string[] = [
    `## Grocery Cart Price Audit: ${audit.parsed.retailerName || audit.parsed.retailer || "Pasted Cart"}${branch}`,
    `${audit.country === "ZA" ? `Area: \`${audit.area}\` | ` : ""}Country: \`${audit.country}\`${audit.retailers?.length ? ` | Retailers: ${audit.retailers.map((r) => `\`${r}\``).join(", ")}` : ""}`,
    `- **Pasted Subtotal:** **${formatMoney(audit.pastedCartTotal, cur)}** (${audit.parsed.items.length} lines, ${audit.parsed.computedItemCount} units)${audit.pastedCartSavings !== null ? ` | **Reported Savings:** ${formatMoney(audit.pastedCartSavings, cur)}` : ""}${audit.parsed.loyaltyPoints !== null ? ` | **Loyalty Points:** ${formatMoney(audit.parsed.loyaltyPoints, cur)}` : ""}`,
  ];

  lines.push(...formatPricedAt(audit.pricedAt, audit.storeSelection));

  if (audit.warnings.length > 0) {
    lines.push("### Warnings & Reconciled Quantities");
    for (const warning of audit.warnings) {
      lines.push(`- ${warning}`);
    }
  }

  lines.push("### Single-Store Totals vs Pasted Cart", "Differences compare product subtotals before delivery.");
  if (audit.singleStoreOptions.length === 0) {
    lines.push("No single-store totals returned.");
  } else {
    for (const option of audit.singleStoreOptions) {
      const diff = pastedCartDifference(audit, option);
      const diffText = diff === null ? `${basketPriceStatus(option)}, no comparison` :
        diff > 0
          ? `save ${formatMoney(diff, cur)}`
          : diff < 0
            ? `+${formatMoney(Math.abs(diff), cur)}`
            : "even";
      const missing = option.missingItems.length ? ` | missing: ${option.missingItems.join(", ")}` : "";
      lines.push(
        `- **${option.storeName}** (\`${option.store}\`): ${option.itemsFound}/${option.itemsRequested} items | **${formatMoney(option.totalZar, cur)}** (${diffText})${option.deliveryFeeZar ? ` incl. delivery ${formatMoney(option.deliveryFeeZar, cur)}` : ""}${missing}`,
      );
    }
  }

  const split = audit.optimalSplitBasket;
  const splitDiff = pastedCartDifference(audit, split);
  const splitDiffText = splitDiff === null ? `${basketPriceStatus(split)}, no comparison` :
    splitDiff > 0
      ? `save ${formatMoney(splitDiff, cur)} vs pasted`
      : splitDiff < 0
        ? `+${formatMoney(Math.abs(splitDiff), cur)} vs pasted`
        : "matches pasted";
  lines.push("### Optimal Split Basket");
  lines.push(
    `- **Stores used:** ${split.storesUsed.join(", ") || "none"} (${split.itemsFound}/${split.itemsRequested} items) | **Total:** **${formatMoney(split.totalZar, cur)}** (${splitDiffText})`,
  );

  lines.push("### Line-by-Line Comparison");
  for (const line of audit.lines) {
    const qtyTag = `${line.qty}x${line.qtyInferred ? "*" : ""}`;
    const pastedStr = formatMoney(line.pastedLineTotal, cur);
    if (!line.bestOffer) {
      lines.push(`- **${qtyTag} ${line.rawName}** (pasted ${pastedStr}) -> No confirmed match`);
      for (const offer of Object.values(line.offersByStore)) {
        lines.push(`  - Excluded: ${offer.storeName} (${offer.stockState ?? "conditional"}) | ${formatPriceEvidence(offer)}`);
      }
      continue;
    }
    const delta = line.potentialSavingVsPasted;
    const deltaText =
      delta === null
        ? ""
        : delta > 0
          ? ` | save ${formatMoney(delta, cur)}`
          : delta < 0
            ? ` | +${formatMoney(Math.abs(delta), cur)}`
            : " | same price";
    const link = line.bestOffer.url ? ` | [Buy link](${line.bestOffer.url})` : "";
    lines.push(
      `- **${qtyTag} ${line.rawName}** (pasted ${pastedStr}) -> **${line.bestOffer.storeName}**: ${line.bestOffer.name} @ ${formatMoney(line.bestOffer.lineTotalZar, cur)}${deltaText} | ${formatPriceEvidence(line.bestOffer)}${link}`,
    );
  }

  lines.push(...formatNoticesAndErrors(audit.notices, audit.errors));
  const quotaLine = formatRateLimitLine(audit.rateLimit);
  if (quotaLine) lines.push(quotaLine);

  return withJsonBlock(lines, audit);
}
