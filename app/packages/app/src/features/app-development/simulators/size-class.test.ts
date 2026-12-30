import { describe, expect, it } from "vitest";
import { simulatorSizeClass, targetSizeClass } from "./size-class";

const ios = (name: string) => simulatorSizeClass({ name, detail: "iOS 18.5" });

describe("simulatorSizeClass", () => {
  it("splits phones at 400 points and tablets at 800", () => {
    expect(ios("iPhone SE (3rd generation)")).toBe("phone-small");
    expect(ios("iPhone 16 Pro Max")).toBe("phone-large");
    expect(ios("iPad mini")).toBe("tablet-small");
    expect(ios("iPad Pro 12.9-inch")).toBe("tablet-large");
  });

  it("reads a watch from its system or its name", () => {
    expect(simulatorSizeClass({ name: "Anything", detail: "watchOS 11.5" })).toBe("watch");
    expect(simulatorSizeClass({ name: "Wear OS Large Round", detail: "Android emulator" })).toBe(
      "watch",
    );
  });

  it("does not guess from a generated or unfamiliar name", () => {
    expect(ios("Amble-9c21de08-eb81-4d7d-93c0-123456789abc")).toBe("unknown");
    expect(ios("My test phone")).toBe("unknown");
  });
});

describe("targetSizeClass", () => {
  it("matches the device part of a label and ignores the project and scheme", () => {
    expect(targetSizeClass({ platform: "ios", label: "iPad Pro / iPhone SE / iOS 18.5" })).toBe(
      "phone-small",
    );
    expect(targetSizeClass({ platform: "ios", label: "Trail / iPad mini / iOS 18.5" })).toBe(
      "tablet-small",
    );
  });

  it("reads an Android emulator's device name", () => {
    expect(targetSizeClass({ platform: "android", label: "Android emulator · Pixel_7" })).toBe(
      "phone-large",
    );
  });

  it("treats watch platforms as watches and stays unsure otherwise", () => {
    expect(targetSizeClass({ platform: "watchos", label: "Watch app" })).toBe("watch");
    expect(targetSizeClass({ platform: "wearos", label: "Wear app" })).toBe("watch");
    expect(targetSizeClass({ platform: "ios", label: "iOS app" })).toBe("unknown");
    expect(targetSizeClass(undefined)).toBe("unknown");
  });
});
