// Zapier Platform CLI app fragment. Keep credentials on the connection.
const base = "https://azlabs.ai/api/v1/grocery";

async function request(z, bundle, path, params) {
  const key = bundle.authData.apiKey;
  if (!key) throw new Error("Connect an AZ Labs API key first.");
  const response = await z.request({
    method: "GET",
    url: base + path,
    params,
    headers: { Authorization: `Bearer ${key}` },
    redirect: "error",
  });
  response.throwForStatus();
  return response.data;
}

const compare = {
  key: "compare_groceries",
  noun: "Comparison",
  display: {
    label: "Compare Grocery Prices",
    description: "Compares a product across retailers in a single market.",
  },
  operation: {
    inputFields: [
      { key: "q", label: "Product and size", required: true, default: "2L Coke" },
      { key: "country", label: "Country code", required: true, default: "ZA" },
    ],
    perform: async (z, bundle) => {
      const q = bundle.inputData.q.trim();
      const country = bundle.inputData.country.trim().toUpperCase();
      if (!q || q.length > 80 || !/^[A-Z]{2}$/.test(country)) {
        throw new Error("Use a product of up to 80 characters and a two-letter country code.");
      }
      const data = await request(z, bundle, "/compare", { q, country });
      if (!Array.isArray(data.matches)) throw new Error("Expected an AZ Labs compare response");
      return {
        ...data,
        partial: Object.keys(data.errors ?? {}).length > 0,
        noMatches: data.matches.length === 0,
      };
    },
    sample: { query: "2L Coke", partial: false, noMatches: true, matches: [], errors: {} },
    outputFields: [
      { key: "query", label: "Product query" },
      { key: "country", label: "Country" },
      { key: "currency", label: "Price currency" },
      { key: "partial", type: "boolean", label: "Some retailers failed" },
      { key: "noMatches", type: "boolean", label: "No comparable products" },
      { key: "fetchedAt", type: "datetime", label: "Retrieved at" },
    ],
  },
};

module.exports = {
  authentication: {
    type: "custom",
    fields: [{ key: "apiKey", label: "AZ Labs API Key", type: "password", required: true }],
    test: (z, bundle) => request(z, bundle, "/stores", { country: "ZA" }),
  },
  creates: { [compare.key]: compare },
};
