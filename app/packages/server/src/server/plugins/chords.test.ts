import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import { compilePlugin } from "./compiler.js";
import {
  isPluginClientOnlySdkSpecifier,
  PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS,
} from "./plugin-sdk-specifiers.js";

const directory = path.resolve(__dirname, "../../../../../plugin-examples/chords-quick-actions");
describe("Chords client extension example", () => {
  it("keeps both SDK spellings external and client-only", () => {
    expect(PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS).toContain("@getpaseo/plugin/client/chords");
    expect(isPluginClientOnlySdkSpecifier("@lyre/plugin/client/chords")).toBe(true);
    expect(isPluginClientOnlySdkSpecifier("@getpaseo/plugin/client/chords")).toBe(true);
  });
  it("compiles the actual client-only package, registers three contributions and cleans up", async () => {
    const compiled = await compilePlugin({
      client: path.join(directory, "index.client.tsx"),
      server: null,
    });
    expect(compiled.serverBundle).toBeNull();
    const contributions: { kind: string }[] = [];
    const removals: string[] = [];
    const factory = (0, eval)(compiled.clientBundle!);
    const { default: contribute } = factory((name: string) => {
      if (name === "react" || name === "react/jsx-runtime") return {};
      if (name.endsWith("/client/ui")) return {};
      if (name.endsWith("/client/chords"))
        return {
          registerChordsContribution: (contribution: { kind: string }) => {
            contributions.push(contribution);
            return () => removals.push(contribution.kind);
          },
        };
      throw new Error(`Unexpected module: ${name}`);
    });
    const cleanup = contribute({});
    expect(contributions.map((c) => c.kind)).toEqual([
      "quick-action",
      "quick-action",
      "settings-section",
    ]);
    cleanup();
    expect(removals).toEqual(["quick-action", "quick-action", "settings-section"]);
  });
  it("rejects a host without chords-v1 and admits an explicitly capable host", () => {
    const plugin = {
      id: "chords-example",
      version: "0.11.2",
      runtime: "daemon" as const,
      requirements: { paseo: ">=0.11.2 <0.12.0", capabilities: ["chords-v1"] },
    };
    expect(() => assertPluginCompatibility({ ...plugin, capabilities: [] })).toThrow();
    expect(() =>
      assertPluginCompatibility({ ...plugin, capabilities: ["chords-v1"] }),
    ).not.toThrow();
  });
});
