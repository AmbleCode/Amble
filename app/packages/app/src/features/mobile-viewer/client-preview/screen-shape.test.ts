import { expect, test } from "vitest";
import { deviceControlsFor, screenGeometry, screenShapeFor } from "./screen-shape";

const shape = (device: string, os = "iOS") => screenShapeFor(`App / App / ${device} / ${os} 27.2`);

test("shapes each device family and leaves unknown screens rectangular", () => {
  expect(shape("iPhone 18 Pro")?.cutout).toBe("island");
  expect(shape("iPhone Air")?.cutout).toBe("island");
  expect(shape("iPhone 14 Pro Max")?.cutout).toBe("island");
  for (const name of ["iPhone 14", "iPhone 14 Plus", "iPhone 16e", "iPhone 17e", "iPhone 13 mini"])
    expect(shape(name)?.cutout).toBe("notch");
  expect(shape("iPhone SE (3rd generation)")).toBeNull();
  expect(shape("iPad Pro 11-inch (M5)")).toEqual({ cornerRadius: 0.025, cutout: null });
  expect(shape("Apple Watch Ultra 3 (49mm)", "watchOS")?.cornerRadius).toBe(0.25);
  expect(screenShapeFor("Flutter · iPhone 17 / iOS 27.2")?.cutout).toBe("island");
  expect(screenShapeFor("Wear OS · app · debug · Wear OS Large Round")?.cornerRadius).toBe(0.5);
  expect(screenShapeFor("Android · app · debug · Pixel 9")).toBeNull();
  // The scheme is not the device.
  expect(screenShapeFor("App / iPad / iPhone SE (3rd generation) / iOS 27.2")).toBeNull();
  expect(screenShapeFor(undefined)).toBeNull();
});

test("fits the outline to the picture and moves the cut-out to the left in landscape", () => {
  const phone = shape("iPhone 17")!;
  const portrait = screenGeometry(phone, { width: 800, height: 874 }, { width: 402, height: 874 });
  expect(portrait.screen).toMatchObject({ left: 199, top: 0, width: 402, height: 874 });
  expect(portrait.cutout!.width).toBeGreaterThan(portrait.cutout!.height);
  const landscape = screenGeometry(phone, { width: 874, height: 800 }, { width: 874, height: 402 });
  expect(landscape.screen).toMatchObject({ left: 0, top: 199 });
  expect(landscape.cutout!.height).toBeGreaterThan(landscape.cutout!.width);
  expect(landscape.cutout!.left).toBeLessThan(20);
});

test("offers only the buttons a device has", () => {
  const controls = (device: string, os = "iOS") =>
    deviceControlsFor(`App / App / ${device} / ${os} 27.2`);
  expect(controls("iPhone 18 Pro")).toEqual({
    watch: false,
    car: false,
    fold: false,
    home: true,
    action: true,
  });
  expect(controls("iPhone Duo")).toMatchObject({ fold: true, home: true });
  for (const name of ["iPhone 16e", "iPhone 17e", "iPhone Air", "iPhone 15 Pro Max"])
    expect(controls(name).action).toBe(true);
  for (const name of ["iPhone 15", "iPhone 14 Pro", "iPad Pro 11-inch (M5)"])
    expect(controls(name).action).toBe(false);
  expect(controls("Apple Watch Ultra 3 (49mm)", "watchOS")).toEqual({
    watch: true,
    car: false,
    fold: false,
    home: false,
    action: true,
  });
  expect(controls("Apple Watch Series 11 (46mm)", "watchOS").action).toBe(false);
  for (const label of ["Android · app · debug · Pixel 9", "Android emulator · Pixel 9"])
    expect(deviceControlsFor(label)).toMatchObject({ home: true, watch: false, action: false });
  expect(deviceControlsFor("Wear OS · app · debug · Large round")).toMatchObject({
    home: true,
    watch: true,
    action: false,
  });
  expect(deviceControlsFor("Android application target").home).toBe(false);
});

test("treats a CarPlay screen as a car, not as the phone it is attached to", () => {
  const label = "App / App / CarPlay on iPhone 17 Pro / iOS 27.2";
  expect(deviceControlsFor(label)).toMatchObject({ car: true, home: false, action: false });
  expect(screenShapeFor(label)).toBeNull();
});
