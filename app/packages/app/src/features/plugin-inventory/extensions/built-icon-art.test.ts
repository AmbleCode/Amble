import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { builtExtensionIconSource } from "./built-icon-art";
import catalog from "./built-catalog.json";

const extensions = path.resolve(__dirname, "../../../../../../extensions");
const assets = path.resolve(__dirname, "assets");

describe("built add-on artwork", () => {
  it("covers every catalog add-on", () => {
    const missing = catalog.map(({ id }) => id).filter((id) => !builtExtensionIconSource(id));
    expect(missing).toEqual([]);
  });

  it("matches the icon each add-on ships", () => {
    const drifted = readdirSync(extensions).filter((id) => {
      const bundled = path.join(assets, `${id}.png`);
      const shipped = path.join(extensions, id, "assets", "icon.png");
      if (!existsSync(bundled) || !existsSync(shipped)) return false;
      return !readFileSync(bundled).equals(readFileSync(shipped));
    });
    expect(drifted).toEqual([]);
  });

  it("has no artwork for an unknown plugin", () => {
    expect(builtExtensionIconSource("someone-else")).toBeUndefined();
    expect(builtExtensionIconSource("toString")).toBeUndefined();
  });
});
