import { describe, expect, it, vi } from "vitest";

const openTab = vi.fn(async () => ({ ok: true, browserId: "b1", url: "https://a.test/" }));

vi.mock("electron", () => ({ app: { getPath: () => "unused" } }));
vi.mock("../../../settings/desktop-settings-electron.js", () => ({
  getDesktopSettingsStore: () => ({ get: async () => ({ browser: { useRealProfile: true } }) }),
}));
vi.mock("./runtime.js", () => ({
  RealProfileRuntime: class {
    openTab = openTab;
    sweep = async () => {};
    onSettingChanged = async () => {};
  },
}));

const { createRealProfileCommandHandlers } = await import("./runtime-electron.js");

const request = { workspaceId: "ws", url: "https://a.test/" };

describe("real_profile_open_tab", () => {
  it("opens only for agents of this computer's own host", async () => {
    const handlers = createRealProfileCommandHandlers({}, { localServerId: async () => "mine" });
    const open = handlers.real_profile_open_tab!;

    expect(await open({ ...request, serverId: "someone-elses" })).toMatchObject({
      ok: false,
      code: "REAL_PROFILE_OTHER_COMPUTER",
    });
    expect(openTab).not.toHaveBeenCalled();
    expect(await open({ ...request, serverId: "mine" })).toMatchObject({ ok: true });
  });

  it("refuses when this computer's host is unknown", async () => {
    openTab.mockClear();
    const handlers = createRealProfileCommandHandlers({}, { localServerId: async () => null });

    expect(await handlers.real_profile_open_tab!({ ...request, serverId: "any" })).toMatchObject({
      code: "REAL_PROFILE_OTHER_COMPUTER",
    });
    expect(openTab).not.toHaveBeenCalled();
  });
});
