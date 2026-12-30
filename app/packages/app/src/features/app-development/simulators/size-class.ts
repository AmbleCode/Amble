/**
 * How big a device looks, read from its name. The host sends no dimensions, so a name has to match
 * one built-in viewport preset; its category and shorter logical edge give the class. It changes the
 * icon only. Stream resolution and window width never decide it, and a guess is never made.
 */
import { DEVICE_SIZE_PRESETS } from "@/features/app-development/app-preview/device-sizes";

export type DeviceSizeClass =
  | "phone-small"
  | "phone-large"
  | "tablet-small"
  | "tablet-large"
  | "watch"
  | "unknown";

/** Shorter logical edge at which a phone or tablet counts as the larger of the two. */
const LARGE_PHONE = 400;
const LARGE_TABLET = 800;

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\((?:\d+(?:st|nd|rd|th) generation|[am]\d+(?: pro)?)\)/gu, " ")
    .replace(/[\s-]inch\b/gu, " ")
    .replace(/["'()”″]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/ api \d+$/u, "");
}

/** "iPhone 12 / 13 mini" and "Galaxy A51 / A71" name two devices each. */
function presetNames(name: string): string[] {
  const numbered = /^(.* )(\d+) \/ (\d+)( .*)?$/u.exec(name);
  if (numbered) {
    const [, head = "", first, second, tail = ""] = numbered;
    return [`${head}${first}${tail}`, `${head}${second}${tail}`];
  }
  const lettered = /^(.* )(\S+) \/ (\S+)$/u.exec(name);
  if (lettered) {
    const [, head = "", first, second] = lettered;
    return [`${head}${first}`, `${head}${second}`];
  }
  return [name];
}

let classes: Map<string, DeviceSizeClass> | null = null;

function presetClasses(): Map<string, DeviceSizeClass> {
  if (classes) return classes;
  const built = new Map<string, DeviceSizeClass>();
  for (const preset of DEVICE_SIZE_PRESETS) {
    if (preset.width === null || preset.height === null) continue;
    const edge = Math.min(preset.width, preset.height);
    let found: DeviceSizeClass;
    if (preset.category === "phones") found = edge < LARGE_PHONE ? "phone-small" : "phone-large";
    else if (preset.category === "tablets")
      found = edge < LARGE_TABLET ? "tablet-small" : "tablet-large";
    else if (preset.category === "watches") found = "watch";
    // A foldable changes size and a computer screen is not a simulator.
    else found = "unknown";
    for (const name of presetNames(preset.name)) {
      const key = normalize(name);
      const existing = built.get(key);
      built.set(key, existing && existing !== found ? "unknown" : found);
    }
  }
  classes = built;
  return built;
}

function classForName(name: string): DeviceSizeClass {
  return presetClasses().get(normalize(name)) ?? "unknown";
}

/** A row of the computer's device list. */
export function simulatorSizeClass(device: { name: string; detail: string }): DeviceSizeClass {
  if (/^watchOS\b/u.test(device.detail) || /^Wear OS\b/iu.test(device.name)) return "watch";
  return classForName(device.name);
}

/** A raw preview target label, without the host name the panel adds. Schemes are ignored. */
export function targetSizeClass(
  target: { platform: string; label: string } | undefined,
): DeviceSizeClass {
  if (!target) return "unknown";
  if (target.platform === "watchos" || target.platform === "wearos") return "watch";
  const apple = /(?:^| \/ |· )([^/·]+) \/ (?:iOS|watchOS) [\d.]+$/u.exec(target.label)?.[1];
  if (apple) return classForName(apple);
  const emulator = /^Android emulator · (.+)$/u.exec(target.label)?.[1];
  return emulator ? classForName(emulator.replace(/_/gu, " ")) : "unknown";
}
