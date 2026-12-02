import { beforeEach, expect, it, vi } from "vitest";
import { resolveAppVersion } from "./app-version";
import ambleVersion from "../../amble-version.json";

const constants = vi.hoisted(() => ({ expoConfig: { version: "" }, manifest: { version: "" } }));
vi.mock("expo-constants", () => ({ default: constants }));

const desktop = vi.hoisted(() => ({ appVersion: null as string | null }));
vi.mock("@/desktop/host", () => ({
  getInstalledDesktopAppVersion: () => desktop.appVersion,
}));

beforeEach(() => {
  constants.expoConfig.version = "";
  constants.manifest.version = "";
  desktop.appVersion = null;
});

it("reports the installed desktop version instead of the bundled release file", () => {
  desktop.appVersion = "0.1.4";
  expect(resolveAppVersion()).toBe("0.1.4");
});

it("ignores an empty installed desktop version", () => {
  desktop.appVersion = "   ";
  expect(resolveAppVersion()).toBe(ambleVersion.version);
});

it("uses Amble release metadata instead of the Expo manifest version", () => {
  constants.expoConfig.version = "0.1.1";
  expect(resolveAppVersion()).toBe(ambleVersion.version);
});

it("keeps the Amble release version when Expo manifests are missing or stale", () => {
  constants.manifest.version = "0.1.2";
  expect(resolveAppVersion()).toBe(ambleVersion.version);
  constants.manifest.version = "";
  expect(resolveAppVersion()).toBe(ambleVersion.version);
});
