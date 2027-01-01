import { describe, expect, it, vi } from "vitest";

vi.mock("@/desktop/host", () => ({ getDesktopHost: () => undefined }));
vi.mock("@/features/host-presence/host-distribution", () => ({
  isMacAppStoreDesktop: () => false,
}));
vi.mock("./vscodium-plugin-gate", () => ({ VSCODIUM_PLUGIN_ID: "vscodium-ide" }));

import { installCompanionApp } from "./companion-app";

describe("installCompanionApp", () => {
  const bridge = () => ({ vscodium: vi.fn(async () => ({})) });

  it("starts the IDE download with the VSCodium plugin", async () => {
    const desktop = bridge();
    await installCompanionApp("vscodium-ide", desktop as never);
    expect(desktop.vscodium).toHaveBeenCalledWith({ action: "install" });
  });

  it("does nothing for other plugins", async () => {
    const desktop = bridge();
    await installCompanionApp("video-editor", desktop as never);
    expect(desktop.vscodium).not.toHaveBeenCalled();
  });
});
