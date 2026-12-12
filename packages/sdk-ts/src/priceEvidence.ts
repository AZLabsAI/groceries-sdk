import type { PriceEvidence, PriceHistoryResponse, RetailerSourceKind, StoreSelection } from "./types";

const sourceLabels: Record<RetailerSourceKind, string> = {
  catalogue: "Retailer catalogue",
  observation: "Historical observation",
  promotion: "Advertised promotion",
  mixed: "Multiple price sources",
  sample: "Saved example",
  unknown: "Source unknown",
};

export function priceSourceLabel(kind?: RetailerSourceKind): string {
  return kind && Object.hasOwn(sourceLabels, kind) ? sourceLabels[kind] : sourceLabels.unknown;
}

/** Never derive an observation date or a live-price claim from the retrieval time. */
export function formatPriceEvidence(price: PriceEvidence & { priceObservedAt?: string | null }): string {
  const parts = [priceSourceLabel(price.sourceKind)];
  const day = price.observedAt === undefined ? price.priceObservedAt : price.observedAt;
  if (day) parts.push(`observed ${day}`);
  else if (price.sourceKind === "observation") parts.push("observation date unknown");
  if (price.cacheStatus === "stale" || price.cacheStatus === "cached") {
    const age = price.cacheAgeSeconds;
    const label = price.cacheStatus === "stale" ? "STALE cache" : "Cached";
    parts.push(typeof age === "number" ? `${label} (${age}s old)` : label);
  }
  if (price.fetchedAt) parts.push(`retrieved ${price.fetchedAt}`);
  if (price.priceLocation) parts.push(price.priceLocation);
  if (price.locationStatus) parts.push(`location ${price.locationStatus}`);
  const terms = price.offerTerms;
  if (terms?.requiresMembership) parts.push("membership required");
  if (terms?.minimumQuantity) parts.push(`minimum quantity ${terms.minimumQuantity}`);
  if (terms?.validFrom) parts.push(`from ${terms.validFrom}`);
  if (terms?.validTo) parts.push(`until ${terms.validTo}`);
  if (terms?.conditions?.length) parts.push(...terms.conditions);
  return parts.join(" · ");
}

export function formatPriceLocations(pricedAt?: Record<string, string>, selection?: StoreSelection): string[] {
  const applied = selection?.applied ?? {};
  const defaults = selection?.defaultsUsed ?? {};
  const locations = { ...pricedAt, ...applied, ...defaults };
  return Object.entries(locations).map(([store, label]) => {
    const context = Object.hasOwn(defaults, store) ? " (reference)" : Object.hasOwn(applied, store) ? " (applied)" : "";
    return `${store}${context}: ${label}`;
  });
}

/** Keep individual records distinct, including the exact product, location and origin. */
export function formatPriceHistory(history: PriceHistoryResponse): string {
  const lines = [
    `Price history · ${history.country} · ${history.from} to ${history.to}`,
    "Stored prices only. Missing dates have no record. Stock refers to the recorded listing.",
  ];
  if (history.truncated) lines.push("Results truncated. Narrow the date range or product filters.");
  if (!history.points.length) lines.push("No stored prices match these filters.");
  for (const point of history.points) {
    const tags = [
      point.date, point.store, point.productId, point.name, point.size, point.area,
      `${point.currency} ${point.price}`,
      point.memberPrice === null ? undefined : `member ${point.currency} ${point.memberPrice}`,
      point.promotions.join(", "), point.stockState,
      point.origin === "basket" ? "Public basket edition" : "Account capture",
      formatPriceEvidence(point),
    ];
    lines.push(tags.filter(Boolean).join(" · "));
  }
  return lines.join("\n");
}
