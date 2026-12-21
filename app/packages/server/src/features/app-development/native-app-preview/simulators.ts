/**
 * The computer's own iOS Simulators and Android emulators: list them and turn them on or off.
 * Nothing is created or deleted here, and a preview's disposable simulator is only marked.
 *
 * The workflow (every device in one list, On and Off per row) follows the Devices plugin in
 * ZedObaia/paseo-plugins (MIT). No code is copied.
 */
// oxlint-disable-next-line paseo/no-sync-io -- one-time SDK folder probe when the page lists devices
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  NativeSimulator,
  NativeSimulatorSetting,
} from "@getpaseo/protocol/native-preview-control";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";

const MAX_DEVICES = 128;
const IOS_UUID = /^[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/iu;
const AVD_NAME = /^[A-Za-z0-9._-]{1,120}$/u;
/** Simulators a preview creates for itself; see ios-target.ts and watch-target.ts. */
const PREVIEW_OWNED = /^Amble-[0-9a-f]{8}-/iu;

/** Text size steps, smallest to largest, as each platform names them. */
const TEXT_SIZES = [
  { ios: "extra-small", android: "0.85" },
  { ios: "small", android: "0.9" },
  { ios: "medium", android: "0.95" },
  { ios: "large", android: "1" },
  { ios: "extra-large", android: "1.15" },
  { ios: "extra-extra-large", android: "1.3" },
  { ios: "extra-extra-extra-large", android: "1.5" },
] as const;

/** simctl privacy services (null: not settable on iOS) and Android runtime permissions. */
const PERMISSIONS = {
  location: {
    ios: "location",
    android: [
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
    ],
  },
  camera: { ios: null, android: ["android.permission.CAMERA"] },
  microphone: { ios: "microphone", android: ["android.permission.RECORD_AUDIO"] },
  photos: { ios: "photos", android: ["android.permission.READ_MEDIA_IMAGES"] },
  contacts: { ios: "contacts", android: ["android.permission.READ_CONTACTS"] },
  calendar: { ios: "calendar", android: ["android.permission.READ_CALENDAR"] },
  notifications: { ios: null, android: ["android.permission.POST_NOTIFICATIONS"] },
} as const;

export interface NativeSimulatorControl {
  list(): Promise<NativeSimulator[]>;
  power(id: string, power: "on" | "off"): Promise<void>;
  /** Changes one setting on a running device and says what it did. */
  apply(id: string, change: NativeSimulatorSetting): Promise<string>;
}

export interface SimulatorControlOptions {
  environment?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  home?: string;
  exists?(file: string): boolean;
  run?(executable: string, args: readonly string[]): Promise<string>;
  /** Starts a long-lived emulator that outlives the request. */
  launch?(executable: string, args: readonly string[]): void;
}

export function createSimulatorControl(
  options: SimulatorControlOptions = {},
): NativeSimulatorControl {
  const environment = nativeToolEnvironment(options.environment ?? process.env);
  const platform = options.platform ?? process.platform;
  const home = options.home ?? os.homedir();
  const exists = options.exists ?? existsSync;
  const run =
    options.run ??
    (async (executable: string, args: readonly string[]) => {
      const result = await runNativeCommand(executable, args, {
        cwd: home,
        env: environment,
        signal: new AbortController().signal,
        timeoutMs: 30_000,
        maxOutputBytes: 1024 * 1024,
      });
      if (result.exitCode !== 0) throw new Error(result.stderr.trim().slice(0, 512));
      return result.stdout;
    });
  const launch =
    options.launch ??
    ((executable: string, args: readonly string[]) => {
      const child = spawnOwnedPipedProcess(executable, [...args], {
        cwd: home,
        env: environment,
      });
      child.on("error", () => {});
      // Unread output would fill the pipe and stall the emulator.
      child.stdout.resume();
      child.stderr.resume();
    });

  const sdk = [
    environment.ANDROID_HOME,
    environment.ANDROID_SDK_ROOT,
    platform === "darwin" ? path.join(home, "Library", "Android", "sdk") : undefined,
    platform === "win32" ? path.join(home, "AppData", "Local", "Android", "Sdk") : undefined,
    platform === "linux" ? path.join(home, "Android", "Sdk") : undefined,
  ].find((directory): directory is string => Boolean(directory && exists(directory)));
  const tool = (folder: string, name: string) =>
    sdk ? path.join(sdk, folder, platform === "win32" ? `${name}.exe` : name) : name;
  const adb = tool("platform-tools", "adb");
  const emulator = tool("emulator", "emulator");

  const listIos = async (): Promise<NativeSimulator[]> => {
    if (platform !== "darwin") return [];
    const parsed = JSON.parse(
      await run("xcrun", ["simctl", "list", "devices", "available", "--json"]),
    ) as { devices: Record<string, Array<{ udid: string; name: string; state: string }>> };
    return Object.entries(parsed.devices).flatMap(([runtime, devices]) => {
      const match = /SimRuntime\.(iOS|watchOS)-([0-9]+)-([0-9]+)/u.exec(runtime);
      if (!match) return [];
      return devices
        .filter((device) => IOS_UUID.test(device.udid))
        .map((device) => ({
          id: `ios:${device.udid}`,
          platform: "ios" as const,
          name: device.name.slice(0, 256),
          detail: `${match[1]} ${match[2]}.${match[3]}`,
          state: iosState(device.state),
          preview: PREVIEW_OWNED.test(device.name),
        }));
    });
  };

  /** AVD name to the serial of its running emulator. */
  const running = async (): Promise<Map<string, string>> => {
    const serials = (await run(adb, ["devices"]))
      .split("\n")
      .map((line) => line.split(/\s+/u)[0] ?? "")
      .filter((serial) => /^emulator-[0-9]{1,5}$/u.test(serial));
    const names = await Promise.all(
      serials.map(async (serial) => {
        const output = await run(adb, ["-s", serial, "emu", "avd", "name"]).catch(() => "");
        return [output.split("\n")[0]!.trim(), serial] as const;
      }),
    );
    return new Map(names.filter(([name]) => name));
  };

  const listAndroid = async (): Promise<NativeSimulator[]> => {
    const avds = (await run(emulator, ["-list-avds"]))
      .split("\n")
      .map((line) => line.trim())
      .filter((name) => AVD_NAME.test(name) && !name.startsWith("INFO"));
    const booted = await running().catch(() => new Map<string, string>());
    return avds.map((avd) => ({
      id: `avd:${avd}`,
      platform: "android" as const,
      name: avd.replace(/_/gu, " "),
      detail: "Android emulator",
      state: booted.has(avd) ? ("on" as const) : ("off" as const),
      preview: avd.startsWith("Amble_") || avd.startsWith("amble-"),
    }));
  };

  const list = async () => {
    // A computer without one toolchain still lists the other.
    const [ios, android] = await Promise.all([
      listIos().catch(() => []),
      listAndroid().catch(() => []),
    ]);
    const order = { on: 0, starting: 1, off: 2 };
    return [...ios, ...android]
      .sort((first, second) => order[first.state] - order[second.state])
      .slice(0, MAX_DEVICES);
  };

  return {
    list,
    async apply(id, change) {
      // Only a running device this computer just listed can reach a command line.
      const device = (await list()).find((item) => item.id === id);
      if (!device || device.state !== "on") throw new Error("NATIVE_TARGET_DENIED");
      const name = id.slice(id.indexOf(":") + 1);
      const isIos = device.platform === "ios";
      const serial = isIos ? undefined : (await running()).get(name);
      if (!isIos && !serial) throw new Error("NATIVE_TARGET_DENIED");
      const target: SettingTarget = {
        ios: isIos,
        simctl: (...args) => run("xcrun", ["simctl", ...args]),
        shell: (command) => run(adb, ["-s", serial!, "shell", command]),
        adb: (...args) => run(adb, ["-s", serial!, ...args]),
        name,
      };
      return (await applyLook(target, change)) ?? (await applyWorld(target, change));
    },
    async power(id, power) {
      // Only a device this computer just listed can reach a command line.
      const device = (await list()).find((item) => item.id === id);
      if (!device) throw new Error("NATIVE_TARGET_DENIED");
      const name = id.slice(id.indexOf(":") + 1);
      if (device.platform === "ios") {
        if ((power === "on") === (device.state === "off"))
          await run("xcrun", ["simctl", power === "on" ? "boot" : "shutdown", name]);
        return;
      }
      const serial = (await running()).get(name);
      if (power === "off") {
        if (serial) await run(adb, ["-s", serial, "emu", "kill"]);
      } else if (!serial) launch(emulator, ["-avd", name, "-no-boot-anim"]);
    },
  };
}

interface SettingTarget {
  ios: boolean;
  name: string;
  simctl(...args: string[]): Promise<string>;
  shell(command: string): Promise<string>;
  adb(...args: string[]): Promise<string>;
}

function only(platform: "iOS" | "Android"): never {
  throw new Error(`Only ${platform} devices have this setting.`);
}

/** How the screen looks: appearance, text size, contrast and airplane mode. */
async function applyLook(t: SettingTarget, change: NativeSimulatorSetting): Promise<string | null> {
  switch (change.kind) {
    case "appearance":
      if (t.ios) await t.simctl("ui", t.name, "appearance", change.value);
      else await t.shell(`cmd uimode night ${change.value === "dark" ? "yes" : "no"}`);
      return change.value === "dark" ? "Dark appearance" : "Light appearance";
    case "textSize": {
      const size = TEXT_SIZES[change.value];
      if (!size) throw new Error("NATIVE_TARGET_DENIED");
      if (t.ios) await t.simctl("ui", t.name, "content_size", size.ios);
      else await t.shell(`settings put system font_scale ${size.android}`);
      return `Text size ${change.value + 1} of ${TEXT_SIZES.length}`;
    }
    case "contrast":
      if (!t.ios) return only("iOS");
      await t.simctl("ui", t.name, "increase_contrast", change.value ? "enabled" : "disabled");
      return change.value ? "Increase Contrast on" : "Increase Contrast off";
    case "airplane":
      if (t.ios) return only("Android");
      await t.shell(`cmd connectivity airplane-mode ${change.value ? "enable" : "disable"}`);
      return change.value ? "Airplane mode on" : "Airplane mode off";
    default:
      return null;
  }
}

/** What the device is told about the world: location, links and app permissions. */
async function applyWorld(t: SettingTarget, change: NativeSimulatorSetting): Promise<string> {
  switch (change.kind) {
    case "location": {
      const point = change.value;
      if (t.ios) {
        if (point) await t.simctl("location", t.name, "set", `${point.lat},${point.lon}`);
        else await t.simctl("location", t.name, "clear");
      } else {
        if (!point) throw new Error("An emulator keeps its last location; set another one.");
        await t.adb("emu", "geo", "fix", String(point.lon), String(point.lat));
      }
      return point ? `Location set to ${point.lat}, ${point.lon}` : "Location no longer simulated";
    }
    case "openUrl":
      if (t.ios) await t.simctl("openurl", t.name, change.url);
      else await t.shell(`am start -a android.intent.action.VIEW -d '${change.url}'`);
      return "Opened the link";
    case "permission": {
      const permission = PERMISSIONS[change.permission];
      const verb = change.grant ? "grant" : "revoke";
      if (t.ios) {
        if (!permission.ios)
          throw new Error(`iOS simulators cannot set ${change.permission} access.`);
        await t.simctl("privacy", t.name, verb, permission.ios, change.app);
      } else {
        // Fine and coarse location come together; an app may declare only one.
        const results = await Promise.allSettled(
          permission.android.map((entry) => t.shell(`pm ${verb} ${change.app} ${entry}`)),
        );
        if (results.every((result) => result.status === "rejected"))
          throw new Error("The app does not declare this permission.");
      }
      return `${change.permission} ${change.grant ? "allowed" : "denied"}`;
    }
    default:
      throw new Error("NATIVE_TARGET_DENIED");
  }
}

function iosState(state: string): NativeSimulator["state"] {
  if (state === "Booted") return "on";
  return state === "Booting" ? "starting" : "off";
}
