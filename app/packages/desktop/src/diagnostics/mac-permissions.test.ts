import { expect, it } from "vitest";
import {
  mapAccessibilityStatus,
  mapScreenRecordingStatus,
  readMacDesktopPermissions,
} from "./mac-permissions";

it("maps macOS screen and Accessibility status without requesting a grant", () => {
  expect(mapScreenRecordingStatus("granted")).toEqual({ state: "granted", code: null });
  expect(mapScreenRecordingStatus("denied")).toEqual({
    state: "denied",
    code: "MAC_SCREEN_RECORDING_DENIED",
  });
  expect(mapScreenRecordingStatus("not-determined")).toEqual({
    state: "not-checked",
    code: "MAC_SCREEN_RECORDING_NOT_DETERMINED",
  });
  expect(mapAccessibilityStatus(false)).toEqual({
    state: "denied",
    code: "MAC_ACCESSIBILITY_DENIED",
  });
  expect(
    readMacDesktopPermissions({
      platform: "darwin",
      getScreenRecordingStatus: () => "granted",
      isAccessibilityTrusted: () => true,
    }),
  ).toEqual({
    screenRecording: { state: "granted", code: null },
    accessibility: { state: "granted", code: null },
    inputHelper: { state: "not-checked", code: "MAC_INPUT_HELPER_TRUST_NOT_CHECKED" },
  });
});

it("keeps failures and other platforms honest", () => {
  expect(
    readMacDesktopPermissions({
      platform: "darwin",
      getScreenRecordingStatus: () => {
        throw new Error("failed");
      },
      isAccessibilityTrusted: () => {
        throw new Error("failed");
      },
    }),
  ).toMatchObject({
    screenRecording: { state: "not-checked", code: "MAC_SCREEN_RECORDING_CHECK_FAILED" },
    accessibility: { state: "not-checked", code: "MAC_ACCESSIBILITY_CHECK_FAILED" },
  });
  expect(
    readMacDesktopPermissions({
      platform: "win32",
      getScreenRecordingStatus: () => {
        throw new Error("must not read");
      },
      isAccessibilityTrusted: () => {
        throw new Error("must not read");
      },
    }),
  ).toBeNull();
});
