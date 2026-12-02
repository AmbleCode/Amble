import { describe, expect, it, vi } from "vitest";
import { lazyUpdater, migrateAutomaticDownload } from "./amble-update-policy.js";
import { DEFAULT_DESKTOP_SETTINGS } from "../settings/desktop-settings.js";

describe("Amble update defaults", () => {
  it("downloads updates in the background by default", () => {
    expect(DEFAULT_DESKTOP_SETTINGS.updates.mode).toBe("automatic");
  });

  it("keeps an explicit Notify choice instead of returning to the default", () => {
    const store = { updates: { mode: "notify" } };
    expect(migrateAutomaticDownload(store)).toBe(store);
  });

  it.each([
    [{ automaticDownload: true }, "automatic"],
    [{ automaticDownload: false }, "automatic"],
  ])("moves the legacy saved value %o to the default %s", (saved, mode) => {
    expect(migrateAutomaticDownload(saved)).toEqual({ ...saved, mode });
  });

  it("leaves a saved update mode alone", () => {
    const saved = { mode: "off", automaticDownload: true };
    expect(migrateAutomaticDownload(saved)).toBe(saved);
  });

  it("loads the updater only when a member is first used", () => {
    const real = {
      channel: "latest",
      check: vi.fn(function (this: unknown) {
        return this;
      }),
    };
    const load = vi.fn(() => real);
    const updater = lazyUpdater<typeof real>(load);
    expect(load).not.toHaveBeenCalled();
    updater.channel = "beta";
    expect(real.channel).toBe("beta");
    expect(updater.check()).toBe(real);
    expect(load).toHaveBeenCalledOnce();
  });
});
