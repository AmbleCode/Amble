import { createHash } from "node:crypto";
import { z } from "zod";

// Apple ships some devices their own runtime, named for the hardware (iPhone Duo's ends in iPhone19-4).
const runtimeId = z
  .string()
  .regex(
    /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9-]{1,20}(?:-iPhone[0-9]{1,3}-[0-9]{1,3})?$/u,
  );
const deviceId = z
  .string()
  .regex(/^com\.apple\.CoreSimulator\.SimDeviceType\.(?:iPhone|iPad)-[A-Za-z0-9-]{1,90}$/u);
const version = z.string().regex(/^[0-9]{1,3}(?:\.[0-9]{1,3}){0,2}$/u);
const families = {
  ios: { runtimeId, deviceId, label: "iOS" },
  watchos: {
    runtimeId: z.string().regex(/^com\.apple\.CoreSimulator\.SimRuntime\.watchOS-[0-9-]{1,20}$/u),
    deviceId: z
      .string()
      .regex(/^com\.apple\.CoreSimulator\.SimDeviceType\.Apple-Watch-[A-Za-z0-9-]{1,90}$/u),
    label: "watchOS",
  },
};
const Runtime = z.object({
  identifier: z.string(),
  version,
  isAvailable: z.boolean(),
  supportedArchitectures: z.array(z.string()).max(4).optional(),
  supportedDeviceTypes: z
    .array(z.object({ identifier: z.string() }))
    .max(256)
    .optional(),
});
const Device = z.object({
  identifier: z.string(),
  name: z.string().max(128),
  productFamily: z.string().optional(),
  minRuntimeVersion: z.number().int().nonnegative().optional(),
  maxRuntimeVersion: z.number().int().nonnegative().optional(),
});
export interface IosDestination {
  id: string;
  runtime: string;
  deviceType: string;
  label: string;
}
function parseJson(text: string): unknown {
  if (Buffer.byteLength(text) > 1024 * 1024) throw new Error("NATIVE_IOS_SELECTION_INVALID");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("NATIVE_IOS_SELECTION_INVALID");
  }
}
/** simctl metadata only; no project evaluation and no use of another user's simulator. */
export function inspectIosDestinations(
  runtimeJson: string,
  deviceJson: string,
  architecture: string,
  family: "ios" | "watchos" = "ios",
): IosDestination[] {
  const selectedFamily = families[family];
  const runtimes = z
    .object({ runtimes: z.array(Runtime).max(128) })
    .parse(parseJson(runtimeJson)).runtimes;
  const devices = z
    .object({ devicetypes: z.array(Device).max(256) })
    .parse(parseJson(deviceJson)).devicetypes;
  const found: RankedDestination[] = [];
  for (const runtime of runtimes) {
    if (
      !runtime.isAvailable ||
      !selectedFamily.runtimeId.safeParse(runtime.identifier).success ||
      (runtime.supportedArchitectures &&
        !runtime.supportedArchitectures.includes(architecture === "x64" ? "x86_64" : architecture))
    )
      continue;
    const [major = 0, minor = 0, patch = 0] = runtime.version.split(".").map(Number);
    const encoded = major * 65536 + minor * 256 + patch;
    for (const device of devices) {
      if (
        !selectedFamily.deviceId.safeParse(device.identifier).success ||
        /[\p{Cc}\p{Cf}]/u.test(device.name)
      )
        continue;
      if (
        runtime.supportedDeviceTypes &&
        !runtime.supportedDeviceTypes.some(
          (candidate) => candidate.identifier === device.identifier,
        )
      )
        continue;
      if (device.minRuntimeVersion !== undefined && encoded < device.minRuntimeVersion) continue;
      if (device.maxRuntimeVersion !== undefined && encoded > device.maxRuntimeVersion) continue;
      found.push({
        id: createHash("sha256")
          .update(`${runtime.identifier}\0${device.identifier}`)
          .digest("hex")
          .slice(0, 20),
        runtime: runtime.identifier,
        deviceType: device.identifier,
        label: `${device.name} / ${selectedFamily.label} ${runtime.version}`,
        runtimeVersion: encoded,
        generation: deviceGeneration(device.minRuntimeVersion),
      });
    }
  }
  return newestFirst(found);
}

export function isTablet(deviceType: string): boolean {
  return deviceType.includes(".SimDeviceType.iPad");
}

/** The newest iPad of each family (Pro, Air, mini and the base model), newest-first order kept. */
export function offeredTablets<T extends { deviceType: string }>(destinations: T[]): T[] {
  const seenFamilies = new Set<string>();
  return destinations.filter((item) => {
    if (!isTablet(item.deviceType)) return false;
    // "iPad-mini-A20-Pro" is a mini, so the family is only the word right after "iPad".
    const family = /\.iPad-(Pro|Air|mini)\b/u.exec(item.deviceType)?.[1] ?? "base";
    if (seenFamilies.has(family)) return false;
    seenFamilies.add(family);
    return true;
  });
}

type RankedDestination = IosDestination & { runtimeVersion: number; generation: number };

/** The major OS a device shipped with is the closest simctl metadata to its age. */
function deviceGeneration(minRuntimeVersion: number | undefined): number {
  return Math.floor((minRuntimeVersion ?? 0) / 65536);
}

/**
 * Newest runtime, then newest device first, because callers offer only the first few and select
 * the first one. The stable sort keeps simctl's own order among devices of one generation.
 */
function newestFirst(found: RankedDestination[]): IosDestination[] {
  return found
    .sort((a, b) => b.runtimeVersion - a.runtimeVersion || b.generation - a.generation)
    .map(({ id, runtime, deviceType, label }) => ({ id, runtime, deviceType, label }));
}
