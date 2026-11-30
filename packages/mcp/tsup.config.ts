import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    cli: "src/cli.ts",
  },
  format: ["esm"],
  dts: {
    entry: "src/index.ts",
  },
  sourcemap: true,
  clean: true,
  splitting: false,
  target: "node18",
  platform: "node",
});
