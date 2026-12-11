import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_CURRENCIES, getMarketStarters } from "../src/index";
import { runCli } from "../src/cli";

describe("market starters", () => {
  it("covers each market with currency and independent sample lists", () => {
    for (const code of COUNTRIES) {
      const samples = getMarketStarters(code);
      expect(samples.currency).toBe(COUNTRY_CURRENCIES[code]);
      for (const list of [samples.chips, samples.comparisons, samples.basket]) {
        expect(list.length).toBeGreaterThan(0);
        expect(list.every((item) => item.trim().length > 0)).toBe(true);
      }
    }
    expect(getMarketStarters("UK")).toEqual(getMarketStarters("GB"));
    expect(() => getMarketStarters("XX")).toThrow(RangeError);
    const first = getMarketStarters("ZA");
    (first.chips as string[]).push("mutation");
    expect(getMarketStarters("ZA").chips).not.toContain("mutation");
  });

  it("returns offline CLI samples without a key or network", async () => {
    let output = "";
    const exit = await runCli(["starters", "--country", "UK", "--json"], {
      env: {}, stdout: (text) => { output += text; },
      fetch: async () => { throw new Error("unexpected network request"); },
    });
    expect(exit).toBe(0);
    expect(JSON.parse(output)).toEqual({ country: "GB", ...getMarketStarters("GB") });
  });
});
