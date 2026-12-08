import { describe, expect, it } from "vitest";
import { normalizeSearchQuery, parseCartText } from "../src/cartParser";
import { AUBREY_VERBATIM_PNP_CART } from "./fixtures";

describe("parseCartText — Aubrey verbatim Pick n Pay paste", () => {
  it("extracts metadata, ignores upsell carousels, and reconciles hidden <input> quantity", () => {
    const parsed = parseCartText(AUBREY_VERBATIM_PNP_CART);

    expect(parsed.retailer).toBe("pnp");
    expect(parsed.retailerName).toBe("Pick n Pay");
    expect(parsed.country).toBe("ZA");
    expect(parsed.currency).toBe("ZAR");
    expect(parsed.storeBranch).toBe("Pick n Pay Kenilworth");
    expect(parsed.area).toBe("western-cape");
    expect(parsed.reportedItemCount).toBe(10);
    expect(parsed.reportedSubtotal).toBe(396.9);
    expect(parsed.reportedSavings).toBe(15.0);
    expect(parsed.loyaltyPoints).toBe(6.9);

    expect(parsed.items).toHaveLength(9);
    expect(parsed.computedItemCount).toBe(10);
    expect(parsed.computedSubtotal).toBe(396.9);
    expect(parsed.reconciled).toBe(true);

    // Zero upsell items captured
    const names = parsed.items.map((i) => i.rawName);
    expect(names).not.toContain("PnP Pepper Burger 400g 4 Pack");
    expect(names).not.toContain("All Gold Tomato Sauce 700ml");
    expect(names).not.toContain("PnP Mini Corn");
    expect(names).not.toContain("PnP Crisp Lettuce Head");

    // Check specific items, categories, SKUs, and normalized search queries
    expect(parsed.items[0]).toMatchObject({
      rawName: "PnP White Mushrooms 250g",
      searchQuery: "White Mushrooms 250g",
      sku: "000000000000672927_EA",
      qty: 1,
      unitPrice: 34.99,
      lineTotal: 34.99,
      qtyInferred: false,
      category: "Fresh Fruit & Vegetables",
    });

    expect(parsed.items[1]).toMatchObject({
      rawName: "PnP Let's Cook Butternut 500g",
      searchQuery: "Butternut 500g",
      qty: 1,
      lineTotal: 27.99,
      category: "Fresh Fruit & Vegetables",
    });

    expect(parsed.items[6]).toMatchObject({
      rawName: "PnP Ground Beef 800g",
      searchQuery: "Ground Beef 800g",
      qty: 1,
      lineTotal: 94.99,
      category: "Fresh Meat, Poultry & Seafood",
    });

    expect(parsed.items[7]).toMatchObject({
      rawName: "Sunlight Original Dishwashing Liquid 750ml",
      searchQuery: "Sunlight Original Dishwashing Liquid 750ml",
      qty: 1,
      lineTotal: 31.99,
      lineSavings: 5.0,
      qtyInferred: false,
      category: "Household & Cleaning",
    });

    const cream = parsed.items[8];
    expect(cream).toMatchObject({
      rawName: "PnP Fresh Cream 500ml",
      searchQuery: "Fresh Cream 500ml",
      sku: "000000000000351116_EA",
      qty: 2,
      unitPrice: 44.99,
      lineTotal: 89.98,
      lineSavings: 10.0,
      qtyInferred: true,
      category: "Milk, Dairy & Eggs",
    });

    expect(parsed.warnings.length).toBeGreaterThan(0);
    expect(parsed.warnings[0]).toContain("PnP Fresh Cream 500ml");
  });
});

describe("parseCartText — Checkers, Woolworths, SPAR, Makro, Shoprite & international carts", () => {
  it("parses plain-text Checkers Sixty60 mobile selection with explicit button quantities and Gauteng area", () => {
    const paste = `
Checkers Sixty60 Sandton
Your trolley (4)
Simple Truth Organic Almond Milk 1L
-
2
+
R99.98
Forage and Feast Free Range Beef Burger 400g
Qty: 1
R74.99
Albany Superior Brown Bread 700g
1 x R17.99
Frequently bought together
Checkers Bottled Water 6 x 500ml
R29.99
Add to cart
Cart total R192.96
Xtra Savings: R12.50
`;
    const parsed = parseCartText(paste);
    expect(parsed.retailer).toBe("checkers");
    expect(parsed.country).toBe("ZA");
    expect(parsed.currency).toBe("ZAR");
    expect(parsed.storeBranch).toBe("Checkers Sixty60 Sandton");
    expect(parsed.area).toBe("gauteng");
    expect(parsed.reportedItemCount).toBe(4);
    expect(parsed.computedItemCount).toBe(4);
    expect(parsed.computedSubtotal).toBe(192.96);
    expect(parsed.reconciled).toBe(true);
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]).toMatchObject({
      rawName: "Simple Truth Organic Almond Milk 1L",
      searchQuery: "Organic Almond Milk 1L",
      qty: 2,
      unitPrice: 49.99,
      lineTotal: 99.98,
      qtyInferred: false,
    });
    expect(parsed.items[1]).toMatchObject({
      searchQuery: "Free Range Beef Burger 400g",
      qty: 1,
      lineTotal: 74.99,
    });
  });

  it("parses Woolworths KZN cart with WCellar house brand and SKU extraction", () => {
    const paste = `
[Woolworths Umhlanga](https://www.woolworths.co.za/store/select)
Your basket (3)
[Woolworths Full Cream Ayrshire Milk 2L](https://www.woolworths.co.za/prod/Food/Milk/_/A-6009175123456)
Qty 2
R85.98
[WCellar Cabernet Sauvignon 750ml](https://www.woolworths.co.za/prod/Wine/_/A-6009188999001)
Qty 1
R129.99
You may also like
[Woolworths Chocolate Chunk Cookies 200g](https://www.woolworths.co.za/prod/Bakery/_/A-111)
R44.99
Add to cart
Basket total R215.97
WRewards: R24.00
`;
    const parsed = parseCartText(paste);
    expect(parsed.retailer).toBe("woolworths");
    expect(parsed.area).toBe("kwazulu-natal");
    expect(parsed.storeBranch).toBe("Woolworths Umhlanga");
    expect(parsed.reportedItemCount).toBe(3);
    expect(parsed.computedItemCount).toBe(3);
    expect(parsed.computedSubtotal).toBe(215.97);
    expect(parsed.loyaltyPoints).toBe(24.0);
    expect(parsed.reconciled).toBe(true);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]?.sku).toBe("6009175123456");
    expect(parsed.items[0]?.searchQuery).toBe("Full Cream Ayrshire Milk 2L");
    expect(parsed.items[1]?.searchQuery).toBe("Cabernet Sauvignon 750ml");
  });

  it("parses SPAR, Makro, and Shoprite carts", () => {
    const spar = parseCartText(`
https://www.spar.co.za/
Your cart (2)
SPAR Full Cream Milk 2L - R34.99
Ritebrand White Sugar 2.5kg - R49.99
Cart total R84.98
`);
    expect(spar.retailer).toBe("za_spar");
    expect(spar.items[0]?.searchQuery).toBe("Full Cream Milk 2L");
    expect(spar.items[1]?.searchQuery).toBe("White Sugar 2.5kg");

    const makro = parseCartText(`
https://www.makro.co.za/
Your cart (1)
Makro Coke Original 2L 6 Pack
R139.00
Subtotal R139.00
`);
    expect(makro.retailer).toBe("makro");
    expect(makro.items[0]?.searchQuery).toBe("Coke Original 2L 6 Pack");

    const shoprite = parseCartText(`
https://www.shoprite.co.za/
Your cart (1)
Ritebrand Maize Meal 5kg
R54.99
Cart total R54.99
`);
    expect(shoprite.retailer).toBe("shoprite");
    expect(shoprite.items[0]?.searchQuery).toBe("Maize Meal 5kg");
  });

  it("parses international carts (US, GB, FR, CA, AU) and European comma decimals", () => {
    const fr = parseCartText(`
https://www.carrefour.fr/
Votre panier
Carrefour Lait Demi-Ecreme 1L
2 × €1,15
€2,30
Beurre Doux 250g
€2,49
Subtotal €4,79
`);
    expect(fr.retailer).toBe("fr_carrefour");
    expect(fr.country).toBe("FR");
    expect(fr.currency).toBe("EUR");
    expect(fr.items).toHaveLength(2);
    expect(fr.items[0]).toMatchObject({ qty: 2, unitPrice: 1.15, lineTotal: 2.3 });
    expect(fr.computedSubtotal).toBe(4.79);

    const gb = parseCartText(`
https://www.tesco.com/
Your basket (2)
Tesco Semi Skimmed Milk 2L   £1.65
Warburtons Toastie Loaf 800g   £1.45
Subtotal £3.10
`);
    expect(gb.retailer).toBe("gb_tesco");
    expect(gb.country).toBe("GB");
    expect(gb.currency).toBe("GBP");
    expect(gb.computedSubtotal).toBe(3.1);

    const us = parseCartText(`
https://www.walmart.com/
Your cart (2)
2x Whole Milk 1 Gallon $7.96
Subtotal $7.96
`);
    expect(us.retailer).toBe("us_walmart");
    expect(us.country).toBe("US");
    expect(us.currency).toBe("USD");
    expect(us.items[0]).toMatchObject({ qty: 2, unitPrice: 3.98, lineTotal: 7.96 });
  });

  it("reconciles multiple inferred quantities and flags un-reconcilable mismatches", () => {
    const multi = parseCartText(`
Pick n Pay Claremont
Your cart (5)
[PnP Milk 2L](https://www.pnp.co.za/milk/p/1_EA)
Qty
R71.98
[PnP Eggs 6 Pack](https://www.pnp.co.za/eggs/p/2_EA)
Qty
R74.97
Cart total R146.95
`);
    expect(multi.reconciled).toBe(true);
    expect(multi.computedItemCount).toBe(5);
    expect(multi.items[0]).toMatchObject({ qty: 2, unitPrice: 35.99, qtyInferred: true });
    expect(multi.items[1]).toMatchObject({ qty: 3, unitPrice: 24.99, qtyInferred: true });

    const mismatch = parseCartText(`
Pick n Pay Claremont
Your cart (5)
[PnP Milk 2L](https://www.pnp.co.za/milk/p/1_EA)
Qty
R35.99
Cart total R99.99
`);
    expect(mismatch.reconciled).toBe(false);
    expect(mismatch.warnings.length).toBeGreaterThan(0);
  });
});

describe("normalizeSearchQuery", () => {
  it("strips retailer house brands while preserving pack sizes and national brands", () => {
    expect(normalizeSearchQuery("PnP Let's Cook Butternut 500g")).toBe("Butternut 500g");
    expect(normalizeSearchQuery("Checkers Forage & Feast Beef Mince 500g")).toBe("Beef Mince 500g");
    expect(normalizeSearchQuery("Woolworths Full Cream Milk 2L")).toBe("Full Cream Milk 2L");
    expect(normalizeSearchQuery("Sunlight Original Dishwashing Liquid 750ml")).toBe(
      "Sunlight Original Dishwashing Liquid 750ml",
    );
  });
});
