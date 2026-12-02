/** @vitest-environment jsdom */
import { expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  platform: "native" as "native" | "electron" | "web",
  fdroid: false,
}));
vi.mock("@/constants/platform", () => ({
  get isNative() {
    return fixture.platform === "native";
  },
  get isWeb() {
    return fixture.platform !== "native";
  },
  isDev: false,
  getIsElectron: () => fixture.platform === "electron",
  getIsElectronMac: () => false,
}));
vi.mock("@/constants/build-profile", () => ({
  get isFdroidBuild() {
    return fixture.fdroid;
  },
}));

import { availableConnectionMethods } from "./connection-methods";

test("a native client offers every method", () => {
  fixture.platform = "native";
  expect(availableConnectionMethods()).toEqual(["nearby", "qr", "link"]);
});

test("a desktop keeps Nearby and Link but never a scanner", () => {
  fixture.platform = "electron";
  expect(availableConnectionMethods()).toEqual(["nearby", "link"]);
});

test("a plain browser offers camera QR and Link", () => {
  fixture.platform = "web";
  expect(availableConnectionMethods()).toEqual(["qr", "link"]);
});

test("an F-Droid build without a camera drops the QR method", () => {
  fixture.platform = "native";
  fixture.fdroid = true;
  expect(availableConnectionMethods()).toEqual(["nearby", "link"]);
  fixture.fdroid = false;
});

test("a host that displays a QR keeps it on desktop", () => {
  fixture.platform = "electron";
  expect(availableConnectionMethods("display")).toEqual(["nearby", "qr", "link"]);
});
