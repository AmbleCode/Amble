import { expect, test } from "vitest";
import { HOST_PLATFORM_MARK_ICONS, resolveHostPlatformIcon } from "./platform-mark-icons";

const GenericComputerIcon = () => null;

test("maps every platform the daemon advertises to its own mark", () => {
  expect(Object.keys(HOST_PLATFORM_MARK_ICONS).sort()).toEqual(["linux", "macos", "windows"]);
});

test("resolves each platform to its mark", () => {
  expect(resolveHostPlatformIcon("macos", GenericComputerIcon)).toBe(
    HOST_PLATFORM_MARK_ICONS.macos,
  );
  expect(resolveHostPlatformIcon("windows", GenericComputerIcon)).toBe(
    HOST_PLATFORM_MARK_ICONS.windows,
  );
  expect(resolveHostPlatformIcon("linux", GenericComputerIcon)).toBe(
    HOST_PLATFORM_MARK_ICONS.linux,
  );
});

test("keeps the generic computer icon when the platform is unknown", () => {
  expect(resolveHostPlatformIcon(null, GenericComputerIcon)).toBe(GenericComputerIcon);
  expect(resolveHostPlatformIcon(undefined, GenericComputerIcon)).toBe(GenericComputerIcon);
});
