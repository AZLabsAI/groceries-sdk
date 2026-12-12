# Compare a grocery item in n8n, Make or Zapier

Each example requests `GET https://azlabs.ai/api/v1/grocery/compare` with `q=2L Coke` and `country=ZA`. Use a private [AZ Labs key](https://azlabs.ai/account) in the platform's credential store. Run once before scheduling. Live requests count against your plan.

## n8n

1. Import [n8n.json](./n8n.json) into a new workflow. It starts with a manual trigger.
2. In **AZ Labs compare**, select **Generic Credential Type**, then [Bearer Auth](https://docs.n8n.io/integrations/builtin/credentials/httprequest/). Save just the key as the token.
3. Execute the workflow. **Normalise** preserves the response and adds `partial` and `noMatches`. Route either flag to a review branch before sending a price alert. Change `q` and `country` under Query Parameters.

## Make

1. Import [make.json](./make.json) as a scenario blueprint. Open the [HTTP v4](https://apps.make.com/http) module and create an API key credential.
2. Set placement to **Header**, name to `Authorization` and value to `Bearer ` followed by the key, including the space. Select the new keychain and save the module.
3. Choose **Run once**. The second module keeps `country`, `currency`, `area`, `stores`, `locationStatus`, matched and unmatched products, retrieval time, errors and notices. Add a filter for a nonempty `matches` array and an empty `errors` collection before routing individual results to a sheet. Use an iterator for multiple matches.

## Zapier Platform CLI

Use [zapier.js](./zapier.js) in a new private Zapier Platform CLI project. It defines a connection and a **Compare Grocery Prices** action. Copy the file beside the project's `index.js`. In a new CommonJS project, use this entry point.

```js
module.exports = {
  version: require("./package.json").version,
  platformVersion: require("zapier-platform-core").version,
  ...require("./zapier.js"),
};
```

Run `zapier-platform validate` in the project. Connect the app with your key in the password field. The connection test calls `/stores?country=ZA`. Add the action, choose a product and country, then use the `partial` and `noMatches` fields in a Filter step. The app reads the key from the saved connection. Keep it out of Zap input fields and task history.

## Check your results

When a retailer has no usable price, inspect `recovery.reason` and `recovery.message`. Treat `recovery.alternatives.products` as offers from other retailers. Keep `lastKnownPrices` in a historical column with each record's store and date. Preserve `sourceAttribution` with the price. Neither list belongs in price alerts based on current matches.

[This synthetic example](./compare.synthetic.json) shows why stock matters. The cheaper offer has unknown stock and another retailer timed out. A workflow should flag the comparison as partial, retain both offers and avoid claiming the cheaper one is in stock.

- `cheapestStores` covers confirmed stock. `lowestPriceStores` also considers offers with unknown stock. Treat missing prices as missing and label `memberPrice` separately.
- Keep each offer's `sourceKind`, `observedAt`, `fetchedAt`, `cacheStatus`, `cacheAgeSeconds` and `priceLocation`. The source can record a price well before the API retrieves it. Flag stale results and distinguish advertised promotions from historical observations and catalogue prices.
- Fall back to `pricedAt` and `locations` for retailer coverage. Check `storeSelection` and notices for reference stores. Separate matches by pack size and keep the requested country and currency.
- Check `errors` even after HTTP 200. On 401 check your saved credential. On 429 follow `Retry-After` before trying again.

Run `node --test scripts/automations.test.mjs` from the SDK repository root to check the templates against synthetic responses without a key. See [market-specific queries](https://azlabs.ai/groceries/starters) and the [data source comparison](https://azlabs.ai/guides/grocery-data-sources).
