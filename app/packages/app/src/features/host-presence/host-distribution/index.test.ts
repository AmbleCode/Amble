import { beforeEach, expect, test, vi } from "vitest";
import { allowsHostInstallers, getDesktopDistribution, isMacAppStoreDesktop } from "./index";

const fixture = vi.hoisted(() => ({
  host: null as { distribution?: "direct" | "mac-app-store-host" } | null,
}));
vi.mock("@/desktop/electron/host", () => ({ getElectronHost: () => fixture.host }));

beforeEach(() => {
  fixture.host = null;
});

test("old desktop preloads and ordinary web keep direct-distribution behavior", () => {
  expect(getDesktopDistribution()).toBe("direct");
  fixture.host = {};
  expect(isMacAppStoreDesktop()).toBe(false);
  expect(allowsHostInstallers({ serverId: "local", localServerId: "local" })).toBe(true);
});

test("store client suppresses its own installer without changing a connected computer", () => {
  fixture.host = { distribution: "mac-app-store-host" };
  expect(isMacAppStoreDesktop()).toBe(true);
  expect(allowsHostInstallers({ serverId: "local", localServerId: "local" })).toBe(false);
  expect(allowsHostInstallers({ serverId: "remote", localServerId: "local" })).toBe(true);
  // Until local identity resolves, the selected host's capability remains the owner.
  expect(allowsHostInstallers({ serverId: "remote", localServerId: null })).toBe(true);
});
