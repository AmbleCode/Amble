import path from "node:path";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import { compilePlugin } from "./compiler.js";

const directory = path.resolve(__dirname, "../../../../../extensions/terminal-appearance");
describe("downloadable Terminal Appearance extension", () => {
  it("compiles the actual client-only package and disposes its settings and command", async () => {
    const compiled = await compilePlugin({
      client: path.join(directory, "index.client.tsx"),
      server: null,
    });
    expect(compiled.serverBundle).toBeNull();
    const registrations: { id: string; onSelect?: (context: unknown) => void }[] = [];
    const removals: string[] = [];
    const factory = (0, eval)(compiled.clientBundle!);
    const { default: contribute } = factory((name: string) => {
      if (name === "react") return {};
      if (name === "react-native") return {};
      if (name === "react/jsx-runtime") return { jsx() {}, jsxs() {} };
      if (name === "@lyre/plugin/client/terminal-appearance") return {};
      throw new Error(`Unexpected external module: ${name}`);
    });
    const cleanup = contribute({
      addSettingsScreen: (entry: (typeof registrations)[number]) => {
        registrations.push(entry);
        return () => removals.push("settings");
      },
      addCommandCenterItem: (entry: (typeof registrations)[number]) => {
        registrations.push(entry);
        return () => removals.push("command");
      },
    });
    const opened: string[] = [];
    registrations[1].onSelect?.({ openSettings: (id: string) => opened.push(id) });
    expect(opened).toEqual(["appearance"]);
    expect(registrations.map(({ id }) => id)).toEqual(["appearance", "appearance"]);
    cleanup();
    expect(removals).toEqual(["command", "settings"]);
  });

  it("requires both the correct product version and the appearance bridge", async () => {
    const { id, requirements } = JSON.parse(
      await readFile(path.join(directory, "paseo-plugin.json"), "utf8"),
    );
    const input = {
      id,
      requirements,
      version: "0.11.2",
      runtime: "app" as const,
      productVersion: "0.1.8-test",
      capabilities: ["terminal-appearance-v1"],
    };
    expect(() => assertPluginCompatibility(input)).not.toThrow();
    expect(() => assertPluginCompatibility({ ...input, productVersion: "0.1.7" })).toThrow(
      "PLUGIN_PRODUCT_INCOMPATIBLE",
    );
    expect(() => assertPluginCompatibility({ ...input, capabilities: [] })).toThrow(
      "PLUGIN_CAPABILITY_UNAVAILABLE",
    );
  });
});
