import { defineConfig } from "tsup";

export default defineConfig([
  {
    // Library: dual ESM + CJS with types. Browser/Edge/Workers safe, zero runtime dependencies.
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    sourcemap: true,
    clean: true,
    splitting: false,
    treeshake: true,
    target: "es2022",
    outExtension({ format }) {
      return {
        js: format === "esm" ? ".mjs" : ".cjs",
      };
    },
  },
  {
    // CLI: Node-only ESM executable. Never imported by the library entry.
    entry: { cli: "src/cli-entry.ts" },
    format: ["esm"],
    platform: "node",
    target: "node18",
    sourcemap: true,
    clean: false,
    splitting: false,
    outExtension() {
      return { js: ".js" };
    },
  },
]);
