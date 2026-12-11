import { normalizeCountryCode } from "./constants";
import { STARTER_DATA } from "./starterData";

export interface MarketStarters {
  readonly chips: readonly string[];
  readonly comparisons: readonly string[];
  readonly basket: readonly string[];
  readonly currency: string;
}

/** Offline examples, not product availability or prices. UK is accepted for GB. */
export function getMarketStarters(country = "ZA"): MarketStarters {
  const code = normalizeCountryCode(country);
  if (!code) throw new RangeError(`Unsupported country: ${country}`);
  const data = STARTER_DATA[code];
  return { ...data, chips: [...data.chips], comparisons: [...data.comparisons], basket: [...data.basket] };
}
