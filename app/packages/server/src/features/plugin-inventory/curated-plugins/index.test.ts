import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isPermissiveLicense } from "../../../server/plugins/managed-source/license.js";
import { curatedPluginListings, getCuratedPlugin, getCuratedRelease } from "./index.js";

describe("curated plugins", () => {
  const listings = curatedPluginListings();

  it("lists only Amble's own permissively licensed plugins, once each", () => {
    expect(listings.length).toBeGreaterThan(0);
    expect(new Set(listings.map((plugin) => plugin.id)).size).toBe(listings.length);
    for (const plugin of listings) {
      expect(plugin.id.startsWith("amble/")).toBe(true);
      expect(isPermissiveLicense(plugin.license)).toBe(true);
    }
  });

  it("shows each plugin's current icon", () => {
    const addons: Array<{ id: string; directory: string }> = JSON.parse(
      readFileSync(new URL("./built-addons.json", import.meta.url), "utf8"),
    );
    for (const plugin of listings) {
      const addon = addons.find((entry) => `amble/${entry.id}` === plugin.id);
      const png = readFileSync(
        new URL(`../../../../../../${addon?.directory}/assets/icon.png`, import.meta.url),
      );
      expect(plugin.icon).toBe(`data:image/png;base64,${png.toString("base64")}`);
    }
  });

  it("gives each listing a release to install and a detail overview", () => {
    for (const plugin of listings) {
      expect(plugin.artifact.kind).toBe("release");
      expect(getCuratedRelease(plugin.id)).not.toBeNull();
      const detail = getCuratedPlugin(plugin.id);
      expect(detail?.readme).toContain(plugin.name);
      expect(detail?.readme).toContain(plugin.license);
    }
    expect(getCuratedPlugin("nobody/unlisted")).toBeNull();
  });
});
