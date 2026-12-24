// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { configureAppUpdateFeed } from "./app-update-feed";
import type { AppReleaseChannel } from "./app-update-types";

function configure(releaseChannel: AppReleaseChannel) {
  const updater = { allowPrerelease: false, channel: null as string | null, allowDowngrade: true };
  configureAppUpdateFeed(updater, releaseChannel);
  return updater;
}

describe("configureAppUpdateFeed", () => {
  it("reads the latest release on Stable and never downgrades", () => {
    expect(configure("stable")).toEqual({
      allowPrerelease: false,
      channel: "latest",
      allowDowngrade: false,
    });
  });

  it("reads prereleases on Beta and never downgrades", () => {
    expect(configure("beta")).toEqual({
      allowPrerelease: true,
      channel: "beta",
      allowDowngrade: false,
    });
  });
});
