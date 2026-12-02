import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import { compilePlugin } from "./compiler.js";
import { readPluginManifest } from "./manifest.js";

// git-insights, research-* and whisper-dictation are example plugins that this branch does not
// ship, so only the extensions built into this branch are qualified here.
// Compile real entries without evaluating bundles or activating external services.
const candidates = [
  { id: "amble-teams", parent: "extensions", server: true, stable: "0.1.6", exactTest: true },
  { id: "amble-context", parent: "extensions", server: true, stable: "0.1.6", exactTest: true },
  { id: "terminal-appearance", parent: "extensions", server: false, stable: "0.1.8" },
];

describe.each(candidates)("built source candidate $id", (candidate) => {
  const directory = path.resolve(__dirname, "../../../../..", candidate.parent, candidate.id);

  it("passes the actual host manifest/compiler and targeted compatibility gates", async () => {
    const manifest = await readPluginManifest(directory);
    expect(manifest.id).toBe(candidate.id);
    const input = {
      ...manifest,
      version: "0.11.2",
      productVersion: "0.1.8-test",
      runtime: "app" as const,
      capabilities: manifest.requirements?.capabilities ?? [],
    };
    expect(() => assertPluginCompatibility(input)).not.toThrow();
    if (candidate.stable) {
      for (const productVersion of [candidate.stable, "0.1.9", "0.1.11-test"])
        expect(() => assertPluginCompatibility({ ...input, productVersion })).not.toThrow();
    }
    const compiled = await compilePlugin({
      client: path.join(directory, "index.client.tsx"),
      server: candidate.server ? path.join(directory, "index.server.ts") : null,
    });
    expect(compiled.clientBundle).toEqual(expect.any(String));
    if (candidate.server) expect(compiled.serverBundle).toEqual(expect.any(String));
    else expect(compiled.serverBundle).toBeNull();
  });

  it("retains unsupported runtime, product and missing-capability denials", async () => {
    const manifest = await readPluginManifest(directory);
    const input = {
      ...manifest,
      version: "0.11.2",
      productVersion: "0.1.8-test",
      runtime: "app" as const,
      capabilities: manifest.requirements?.capabilities ?? [],
    };
    // The manifests declare `<1.0.0`, so the first runtime they do not support is 1.0.0.
    expect(() => assertPluginCompatibility({ ...input, version: "1.0.0" })).toThrow(
      "requires runtime",
    );
    for (const missing of input.capabilities) {
      const capabilities = input.capabilities.filter((capability) => capability !== missing);
      expect(() =>
        assertPluginCompatibility({
          ...input,
          capabilities,
        }),
      ).toThrow("PLUGIN_CAPABILITY_UNAVAILABLE");
    }
    if (candidate.exactTest) {
      // A prerelease inside the declared range is admitted (a 0.1.11-test build runs these
      // plugins); unknown, below-minimum and out-of-range versions, prereleases included, are not.
      const stable = candidate.stable as string;
      for (const productVersion of [
        null,
        "0.1.5",
        "0.1.5-x",
        "0.1.6-test",
        `${stable}-beta.1`,
        "1.0.0",
        "1.0.0-test",
      ])
        expect(() => assertPluginCompatibility({ ...input, productVersion })).toThrow(
          "PLUGIN_PRODUCT_INCOMPATIBLE",
        );
    }
  });
});
