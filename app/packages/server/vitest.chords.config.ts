import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "./vitest.config.js";

// Validate this source change against its freshly built contract. The shared
// installation still resolves a published beta.182 protocol copy.
export default defineConfig({
  ...base,
  resolve: {
    ...base.resolve,
    alias: Object.assign({}, base.resolve?.alias, {
      "@getpaseo/protocol/client-capabilities": path.resolve(
        __dirname,
        "../protocol/dist/client-capabilities.js",
      ),
    }),
  },
});
