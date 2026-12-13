import { describe, expect, it, vi } from "vitest";
import { appResourcesForExecutable, resolveHostDistribution } from "./edition.js";
import { assertHostOperation, assertHostRequest, restrictedRequestOperation } from "./policy.js";

const marker = JSON.stringify({
  schemaVersion: 1,
  edition: "mac-app-store-host",
  localAgents: true,
});
const bundle = {
  platform: "darwin" as const,
  executable:
    "/Applications/Lyre Foundation.app/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Amble Helper",
  exists: () => true,
  read: () => marker,
};

describe("signed host edition", () => {
  it("restricts executable setup while retaining inspection through the request policy", () => {
    const store = resolveHostDistribution(bundle);
    expect(() =>
      assertHostRequest(store, { type: "native.preview.control.request", action: "setup-install" }),
    ).toThrow("MAC_APP_STORE_UNAVAILABLE");
    expect(() =>
      assertHostRequest(store, { type: "native.preview.control.request", action: "inspect" }),
    ).not.toThrow();
  });
  it("finds the outer application for nested Node helpers", () => {
    expect(appResourcesForExecutable(bundle.executable)).toBe(
      "/Applications/Lyre Foundation.app/Contents/Resources",
    );
    expect(resolveHostDistribution(bundle).edition).toBe("mac-app-store-host");
  });
  it("finds the outer application for a Node host running in the Plugin Helper", () => {
    expect(
      appResourcesForExecutable(
        "/Applications/Lyre Foundation.app/Contents/Frameworks/Amble Helper (Plugin).app/Contents/MacOS/Amble Helper (Plugin)",
      ),
    ).toBe("/Applications/Lyre Foundation.app/Contents/Resources");
  });
  it("still finds the owner of a Node helper named before the Amble rename", () => {
    expect(
      appResourcesForExecutable(
        "/Applications/Lyre Foundation.app/Contents/Frameworks/Lyre Helper.app/Contents/MacOS/Lyre Helper",
      ),
    ).toBe("/Applications/Lyre Foundation.app/Contents/Resources");
  });
  it("still finds the owner of a Node helper named before the Lyre rename", () => {
    expect(
      appResourcesForExecutable(
        "/Applications/Lyre Studio.app/Contents/Frameworks/Lyre Studio Helper.app/Contents/MacOS/Lyre Studio Helper",
      ),
    ).toBe("/Applications/Lyre Studio.app/Contents/Resources");
  });
  it.each([
    "/Applications/Lyre.app",
    "/Outer.app/Contents/Resources/work/Lyre.app",
    "/Outer.app/Contents/MacOS/work/Lyre.app",
    "/folder.app/Contents/arbitrary/Inner.app/Contents/Resources/Lyre.app",
    "/parent\nline\rseparator\u2028\u2029/Lyre.app",
  ])("binds main and exact Node Helper to their actual owner %s", (owner) => {
    const ownerMarker = `${owner}/Contents/Resources/amble-edition.json`;
    const helperMarker = `${owner}/Contents/Frameworks/Amble Helper.app/Contents/Resources/amble-edition.json`;
    for (const executable of [
      `${owner}/Contents/MacOS/Lyre Foundation`,
      `${owner}/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Amble Helper`,
      `${owner}/Contents/Frameworks/Lyre Helper.app/Contents/MacOS/Lyre Helper`,
      `${owner}/Contents/Frameworks/Lyre Studio Helper.app/Contents/MacOS/Lyre Studio Helper`,
    ]) {
      const exists = vi.fn(
        (file: string) =>
          file === ownerMarker ||
          file === helperMarker ||
          file === "/Outer.app/Contents/Resources/amble-edition.json",
      );
      const read = vi.fn((file: string) => (file === ownerMarker ? marker : "{}"));
      expect(resolveHostDistribution({ platform: "darwin", executable, exists, read })).toEqual({
        edition: "mac-app-store-host",
        resourcesPath: `${owner}/Contents/Resources`,
      });
      expect(exists.mock.calls).toEqual([[ownerMarker]]);
      expect(read.mock.calls).toEqual([[ownerMarker]]);
    }
  });
  it("never borrows an enclosing marker when the actual owner is absent or invalid", () => {
    const owner = "/Outer.app/Contents/Resources/work/Lyre.app";
    const actual = `${owner}/Contents/Resources/amble-edition.json`;
    const executable = `${owner}/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Amble Helper`;
    const read = vi.fn(() => marker);
    const exists = vi.fn((file: string) => file !== actual);
    expect(resolveHostDistribution({ platform: "darwin", executable, exists, read }).edition).toBe(
      "direct",
    );
    expect(() =>
      resolveHostDistribution({ platform: "darwin", executable, mas: true, exists, read }),
    ).toThrow("EDITION_MISSING");
    expect(read).not.toHaveBeenCalled();
    expect(exists.mock.calls).toEqual([[actual], [actual]]);
    expect(() =>
      resolveHostDistribution({
        platform: "darwin",
        executable,
        exists: () => true,
        read: (file) => (file === actual ? "{}" : marker),
      }),
    ).toThrow("EDITION_INVALID");
  });
  it.each([
    ["/usr/local/bin/node", null],
    ["/Outer.app/Contents/Resources/node", null],
    ["/Outer.app/Contents/MacOS/work/node", null],
    ["/Lyre.app/Contents/MacOS/.", null],
    ["/Lyre.app/Contents/MacOS/..", null],
    ["/Lyre.app/Contents/MacOS/Lyre\x00", null],
    [
      "/Lyre.app/Contents/Frameworks/Other.app/Contents/MacOS/Other",
      "/Lyre.app/Contents/Frameworks/Other.app/Contents/Resources",
    ],
    [
      "/Lyre.app/Contents/Frameworks/Lyre Helper.app/Contents/MacOS/Other",
      "/Lyre.app/Contents/Frameworks/Lyre Helper.app/Contents/Resources",
    ],
    [
      "/Lyre.app/Contents/Frameworks/Amble Helper.app/Contents/MacOS/Lyre Helper",
      "/Lyre.app/Contents/Frameworks/Amble Helper.app/Contents/Resources",
    ],
    [
      "/Lyre.app/Contents/Frameworks/Lyre Studio Helper.app/Contents/MacOS/Lyre Helper",
      "/Lyre.app/Contents/Frameworks/Lyre Studio Helper.app/Contents/Resources",
    ],
    [
      "/Lyre.app/Contents/Resources/Lyre Helper.app/Contents/MacOS/Lyre Helper",
      "/Lyre.app/Contents/Resources/Lyre Helper.app/Contents/Resources",
    ],
  ])("does not climb unrelated or malformed executable layouts %s", (executable, expected) => {
    expect(appResourcesForExecutable(executable!)).toBe(expected);
  });
  it("requires a valid marker for MAS, including when the file is missing or unreadable", () => {
    expect(() => resolveHostDistribution({ ...bundle, mas: true, exists: () => false })).toThrow(
      "EDITION_MISSING",
    );
    expect(() => resolveHostDistribution({ ...bundle, mas: true, read: () => "{}" })).toThrow(
      "EDITION_INVALID",
    );
    expect(() =>
      resolveHostDistribution({
        ...bundle,
        mas: true,
        read: () => {
          throw Error("denied");
        },
      }),
    ).toThrow("EDITION_INVALID");
  });
  it("rejects a Store marker running in ordinary Electron", () => {
    expect(() => resolveHostDistribution({ ...bundle, mas: false })).toThrow("RUNTIME_REQUIRED");
  });
  it("retains ordinary desktop and standalone behavior", () => {
    expect(resolveHostDistribution({ ...bundle, exists: () => false }).edition).toBe("direct");
    expect(resolveHostDistribution({ platform: "win32" }).edition).toBe("direct");
  });
  it("refuses edition-incompatible mutations without denying local agent or project requests", () => {
    const store = resolveHostDistribution(bundle);
    expect(() => assertHostOperation(store, "provider-install")).toThrow(
      "MAC_APP_STORE_UNAVAILABLE",
    );
    expect(() =>
      assertHostOperation({ edition: "direct", resourcesPath: null }, "provider-install"),
    ).not.toThrow();
    expect(restrictedRequestOperation("provider.install.start.request")).toBe("provider-install");
    expect(restrictedRequestOperation("create_agent_request")).toBeNull();
    expect(restrictedRequestOperation("fs.file.read.request")).toBeNull();
    expect(restrictedRequestOperation("terminal.create.request")).toBeNull();
    expect(restrictedRequestOperation("provider.install.status.request")).toBeNull();
  });
});
