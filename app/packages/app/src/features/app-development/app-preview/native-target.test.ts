import { expect, test } from "vitest";
import {
  createStartAction,
  describeNativeTarget,
  nativeInspectionAction,
  nativeTargetGrant,
} from "./native-target";

const target = {
  id: "target",
  platform: "ios" as const,
  label: "App",
  variants: [],
  schemes: ["App"],
};
test("does not send new fields to older hosts", () => {
  expect(nativeInspectionAction(false, false)).toEqual({ kind: "inspect" });
  expect(nativeInspectionAction(true, false)).toEqual({
    kind: "inspect",
    includeProjectSetup: true,
  });
  expect(createStartAction(target, "target")).toEqual({
    kind: "start",
    targetId: "target",
    scheme: "App",
  });
  expect(nativeTargetGrant(target)).toBe("control");
});
test("negotiates watch inventory; only a host's viewOnly keeps it from control", () => {
  const watch = { ...target, platform: "watchos" as const, viewOnly: true };
  expect(nativeInspectionAction(false, true)).toEqual({ kind: "inspect", includeWatchos: true });
  expect(createStartAction(watch, "target")).toEqual({
    kind: "start",
    targetId: "target",
    scheme: "App",
    includeWatchos: true,
  });
  expect(nativeTargetGrant(watch)).toBe("view");
  expect(nativeTargetGrant({ ...watch, viewOnly: undefined })).toBe("control");
});
test("retains Android variant selection", () => {
  expect(
    createStartAction({ ...target, platform: "android", variants: ["demoDebug"] }, "target"),
  ).toEqual({ kind: "start", targetId: "target", variant: "demoDebug" });
});

test("negotiates Wear separately and starts the chosen debug variant with control authority", () => {
  const wear = { ...target, platform: "wearos" as const, schemes: [], variants: ["demoDebug"] };
  expect(nativeInspectionAction(false, false, true)).toEqual({
    kind: "inspect",
    includeWearos: true,
  });
  expect(nativeInspectionAction(false, true, true)).toEqual({
    kind: "inspect",
    includeWatchos: true,
    includeWearos: true,
  });
  expect(createStartAction(wear, "target")).toEqual({
    kind: "start",
    targetId: "target",
    variant: "demoDebug",
    includeWearos: true,
  });
  expect(nativeTargetGrant(wear)).toBe("control");
  // An older host still says its Wear targets are view-only.
  expect(nativeTargetGrant({ ...wear, viewOnly: true })).toBe("view");
});

test("shows the device first and the project and computer second", () => {
  expect(describeNativeTarget("Trail / iPhone 16 Pro Max / iOS 18.5", "Studio Mac")).toEqual({
    title: "iPhone 16 Pro Max / iOS 18.5",
    subtitle: "Trail · Studio Mac",
  });
  expect(describeNativeTarget("Android app", "Studio Mac")).toEqual({
    title: "Android app",
    subtitle: "Studio Mac",
  });
});
