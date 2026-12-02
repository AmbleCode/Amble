import { describe, expect, it } from "vitest";
import { isPermissiveLicense } from "../../../server/plugins/managed-source/license.js";
import { curatedPluginListings, getCuratedArtifact, getCuratedPlugin } from "./index.js";

describe("curated plugins", () => {
  const listings = curatedPluginListings();

  it("lists only permissively licensed plugins, once each", () => {
    expect(listings.length).toBeGreaterThan(0);
    expect(new Set(listings.map((plugin) => plugin.id)).size).toBe(listings.length);
    for (const plugin of listings) expect(isPermissiveLicense(plugin.license)).toBe(true);
  });

  it("gives each listing its install artifact and a detail overview", () => {
    for (const plugin of listings.slice(0, 20)) {
      expect(getCuratedArtifact(plugin.id)).toEqual(plugin.artifact);
      const detail = getCuratedPlugin(plugin.id);
      expect(detail?.readme).toContain(plugin.name);
      expect(detail?.readme).toContain(plugin.license);
    }
    expect(getCuratedPlugin("nobody/unlisted")).toBeNull();
  });
});
