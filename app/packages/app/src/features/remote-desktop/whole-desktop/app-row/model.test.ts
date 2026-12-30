import { describe, expect, it } from "vitest";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { appRowSources, isAppRowSwitchOn, isAppRowVisible } from "./model";

const source = (sourceId: string): StreamSource => ({
  sourceId,
  kind: "file",
  title: sourceId,
  launchAvailable: true,
});

describe("app row defaults", () => {
  it("follows the Quick Access apps until the person decides", () => {
    expect(isAppRowSwitchOn(null, true)).toBe(true);
    expect(isAppRowSwitchOn(null, false)).toBe(false);
  });

  it("keeps a deliberate choice whatever the apps are", () => {
    expect(isAppRowSwitchOn(false, true)).toBe(false);
    expect(isAppRowSwitchOn(true, false)).toBe(true);
  });

  it("shows nothing without apps, and nothing when turned off", () => {
    expect(isAppRowVisible(null, [])).toBe(false);
    expect(isAppRowVisible(true, null)).toBe(false);
    expect(isAppRowVisible(false, [source("a")])).toBe(false);
    expect(isAppRowVisible(null, [source("a")])).toBe(true);
    expect(isAppRowVisible(true, [source("a")])).toBe(true);
  });

  it("keeps the saved order of the apps", () => {
    const sources = [source("c"), source("a"), source("b")];
    expect(appRowSources(sources).map((item) => item.sourceId)).toEqual(["c", "a", "b"]);
    expect(appRowSources(null)).toEqual([]);
  });
});
