import { expect, test } from "vitest";
import { inspectIosDestinations, offeredTablets } from "./ios-destinations.js";
import { offeredPhones } from "./ios-driver.js";
const device = {
  identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-16",
  name: "iPhone 16",
  minRuntimeVersion: 18 * 65536,
  maxRuntimeVersion: 27 * 65536,
};
const runtime = {
  identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
  version: "27.0",
  isAvailable: true,
  supportedArchitectures: ["arm64"],
  supportedDeviceTypes: [{ identifier: device.identifier }],
};
test("selects only compatible watchOS destinations and preserves the iPhone default", () => {
  const watchDevice = {
    ...device,
    identifier: "com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Series-11-46mm",
    name: "Apple Watch Series 11",
  };
  const watchRuntime = {
    ...runtime,
    identifier: "com.apple.CoreSimulator.SimRuntime.watchOS-27-0",
    supportedDeviceTypes: [{ identifier: watchDevice.identifier }],
  };
  const runtimes = JSON.stringify({ runtimes: [runtime, watchRuntime] });
  const devices = JSON.stringify({ devicetypes: [device, watchDevice] });
  expect(
    inspectIosDestinations(runtimes, devices, "arm64").map((entry) => entry.deviceType),
  ).toEqual([device.identifier]);
  expect(inspectIosDestinations(runtimes, devices, "arm64", "watchos")).toMatchObject([
    {
      runtime: watchRuntime.identifier,
      deviceType: watchDevice.identifier,
      label: "Apple Watch Series 11 / watchOS 27.0",
    },
  ]);
  expect(inspectIosDestinations(runtimes, devices, "x64", "watchos")).toEqual([]);
  expect(
    inspectIosDestinations(
      JSON.stringify({ runtimes: [{ ...watchRuntime, isAvailable: false }] }),
      devices,
      "arm64",
      "watchos",
    ),
  ).toEqual([]);
});
test("matches actual available runtime architectures and device support without isAvailable on device types", () => {
  const destinations = inspectIosDestinations(
    JSON.stringify({ runtimes: [runtime] }),
    JSON.stringify({ devicetypes: [device] }),
    "arm64",
  );
  expect(destinations).toHaveLength(1);
  expect(destinations[0]).toMatchObject({
    runtime: runtime.identifier,
    deviceType: device.identifier,
  });
  expect(
    inspectIosDestinations(
      JSON.stringify({ runtimes: [runtime] }),
      JSON.stringify({ devicetypes: [device] }),
      "x64",
    ),
  ).toEqual([]);
});
test("offers the newest runtime and newest phones first, not the last name alphabetically", () => {
  const phone = (slug: string, name: string, major: number) => ({
    identifier: `com.apple.CoreSimulator.SimDeviceType.iPhone-${slug}`,
    name,
    minRuntimeVersion: major * 65536,
  });
  // simctl order, which lists the current line first.
  const duo = phone("Duo", "iPhone Duo", 27);
  const pro = phone("17-Pro", "iPhone 17 Pro", 26);
  const air = phone("Air", "iPhone Air", 26);
  const se = phone("SE-3rd-generation", "iPhone SE (3rd generation)", 15);
  const older = phone("16", "iPhone 16", 18);
  const supports = (...devices: Array<{ identifier: string }>) =>
    devices.map(({ identifier }) => ({ identifier }));
  const labels = inspectIosDestinations(
    JSON.stringify({
      runtimes: [
        { ...runtime, version: "26.5", supportedDeviceTypes: supports(pro, air, se, older) },
        {
          ...runtime,
          identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-1",
          version: "27.1",
          supportedDeviceTypes: supports(duo),
        },
      ],
    }),
    JSON.stringify({ devicetypes: [duo, pro, air, se, older] }),
    "arm64",
  ).map((entry) => entry.label);
  expect(labels).toEqual([
    "iPhone Duo / iOS 27.1",
    "iPhone 17 Pro / iOS 26.5",
    "iPhone Air / iOS 26.5",
    "iPhone 16 / iOS 26.5",
    "iPhone SE (3rd generation) / iOS 26.5",
  ]);
});
test("empty, unavailable or incompatible runtimes cannot create ready destinations", () => {
  for (const entry of [
    [],
    [{ ...runtime, isAvailable: false }],
    [{ ...runtime, supportedDeviceTypes: [] }],
    [{ ...runtime, version: "17.0" }],
  ]) {
    expect(
      inspectIosDestinations(
        JSON.stringify({ runtimes: entry }),
        JSON.stringify({ devicetypes: [device] }),
        "arm64",
      ),
    ).toEqual([]);
  }
});
test("fails closed on malformed and oversized simulator metadata", () => {
  expect(() => inspectIosDestinations("{", JSON.stringify({ devicetypes: [] }), "arm64")).toThrow(
    "NATIVE_IOS_SELECTION_INVALID",
  );
  expect(() =>
    inspectIosDestinations(
      "x".repeat(1024 * 1024 + 1),
      JSON.stringify({ devicetypes: [] }),
      "arm64",
    ),
  ).toThrow("NATIVE_IOS_SELECTION_INVALID");
});

test("offers every phone size class before filling up with newer phones", () => {
  const names = [
    "iPhone-17-Pro",
    "iPhone-17-Pro-Max",
    "iPhone-17e",
    "iPhone-Air",
    "iPhone-17",
    "iPhone-16-Pro",
    "iPhone-16-Pro-Max",
    "iPhone-16e",
    "iPhone-16",
    "iPhone-16-Plus",
    "iPhone-SE-3rd-generation",
    "iPhone-13-mini",
  ];
  const offered = offeredPhones(
    names.map((name) => ({ deviceType: `com.apple.CoreSimulator.SimDeviceType.${name}` })),
  ).map((item) => item.deviceType.split(".").at(-1));
  expect(offered).toEqual([
    "iPhone-17-Pro",
    "iPhone-17-Pro-Max",
    "iPhone-17e",
    "iPhone-Air",
    "iPhone-17",
    "iPhone-16-Plus",
    "iPhone-SE-3rd-generation",
    "iPhone-13-mini",
  ]);
});

test("a folding phone is offered but never leads the list", () => {
  const offered = offeredPhones(
    ["iPhone-Duo", "iPhone-18-Pro", "iPhone-18-Pro-Max"].map((name) => ({
      deviceType: `com.apple.CoreSimulator.SimDeviceType.${name}`,
    })),
  ).map((item) => item.deviceType.split(".").at(-1));
  expect(offered).toEqual(["iPhone-18-Pro", "iPhone-Duo", "iPhone-18-Pro-Max"]);
});

test("offers a device whose runtime is named for its hardware", () => {
  const duo = {
    identifier: "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo",
    name: "iPhone Duo",
  };
  const own = {
    ...runtime,
    identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4",
    version: "27.2",
    supportedDeviceTypes: [{ identifier: duo.identifier }],
  };
  expect(
    inspectIosDestinations(
      JSON.stringify({ runtimes: [own] }),
      JSON.stringify({ devicetypes: [duo] }),
      "arm64",
    ),
  ).toMatchObject([{ runtime: own.identifier, label: "iPhone Duo / iOS 27.2" }]);
});

test("offers the newest iPad of each family, and a mini named Pro stays a mini", () => {
  const types = [
    "iPad-mini-A20-Pro",
    "iPad-Pro-13-inch-M5-16GB",
    "iPad-Pro-11-inch-M5-12GB",
    "iPhone-17",
    "iPad-Air-11-inch-M4",
    "iPad-A16",
    "iPad-Air-13-inch-M3",
    "iPad-mini-A17-Pro",
    "iPad-10th-generation",
  ].map((name) => ({ deviceType: `com.apple.CoreSimulator.SimDeviceType.${name}` }));
  expect(offeredTablets(types).map((item) => item.deviceType.split(".").at(-1))).toEqual([
    "iPad-mini-A20-Pro",
    "iPad-Pro-13-inch-M5-16GB",
    "iPad-Air-11-inch-M4",
    "iPad-A16",
  ]);
});
