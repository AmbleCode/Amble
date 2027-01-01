// Portions Copyright (c) 2025 Nous Research (MIT).
// See legal/licenses/hermes-agent-3a0b609-MIT.txt.
//
// Only stable Chromium-family browsers are supported. A recognized pre-release channel
// (Beta/Dev/Canary) fails closed instead of resolving to the stable profile, because
// driving a different account's profile would be a wrong-principal bug.
import path from "node:path";

export type ChromiumKey = "chrome" | "chromium" | "brave" | "brave-origin" | "edge";
export const UNSUPPORTED_CHANNEL = "unsupported-channel" as const;
export type DefaultBrowser = ChromiumKey | typeof UNSUPPORTED_CHANNEL | null;
export type PlatformName = "win32" | "darwin" | "linux";

interface BrowserSpec {
  key: ChromiumKey;
  label: string;
  macApp: string;
  macSupport: string[];
  winInstall: string[][];
  winProfile: string[];
  linuxBins: string[];
  linuxPaths: string[];
  linuxConfig: string[];
}

const BROWSERS: BrowserSpec[] = [
  {
    key: "chrome",
    label: "Google Chrome",
    macApp: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    macSupport: ["Google", "Chrome"],
    winInstall: [["Google", "Chrome", "Application", "chrome.exe"]],
    winProfile: ["Google", "Chrome", "User Data"],
    linuxBins: ["google-chrome", "google-chrome-stable"],
    linuxPaths: [
      "/opt/google/chrome/chrome",
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
    ],
    linuxConfig: ["google-chrome"],
  },
  {
    key: "chromium",
    label: "Chromium",
    macApp: "/Applications/Chromium.app/Contents/MacOS/Chromium",
    macSupport: ["Chromium"],
    winInstall: [
      ["Chromium", "Application", "chrome.exe"],
      ["Chromium", "Application", "chromium.exe"],
    ],
    winProfile: ["Chromium", "User Data"],
    linuxBins: ["chromium-browser", "chromium"],
    linuxPaths: ["/usr/bin/chromium-browser", "/usr/bin/chromium"],
    linuxConfig: ["chromium"],
  },
  {
    key: "brave",
    label: "Brave",
    macApp: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    macSupport: ["BraveSoftware", "Brave-Browser"],
    winInstall: [["BraveSoftware", "Brave-Browser", "Application", "brave.exe"]],
    winProfile: ["BraveSoftware", "Brave-Browser", "User Data"],
    linuxBins: ["brave-browser", "brave-browser-stable", "brave"],
    linuxPaths: [
      "/usr/bin/brave-browser",
      "/usr/bin/brave",
      "/snap/bin/brave",
      "/opt/brave.com/brave/brave",
    ],
    linuxConfig: ["BraveSoftware", "Brave-Browser"],
  },
  {
    // Brave Origin installs side by side with Brave and has its own profile directory.
    key: "brave-origin",
    label: "Brave Origin",
    macApp: "/Applications/Brave Origin.app/Contents/MacOS/Brave Origin",
    macSupport: ["BraveSoftware", "Brave-Origin"],
    winInstall: [
      ["BraveSoftware", "Brave-Origin", "Application", "brave.exe"],
      ["BraveSoftware", "Brave-Origin", "Application", "brave-origin.exe"],
    ],
    winProfile: ["BraveSoftware", "Brave-Origin", "User Data"],
    linuxBins: ["brave-origin"],
    linuxPaths: ["/usr/bin/brave-origin", "/opt/brave.com/brave-origin/brave-origin"],
    linuxConfig: ["BraveSoftware", "Brave-Origin"],
  },
  {
    key: "edge",
    label: "Microsoft Edge",
    macApp: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    macSupport: ["Microsoft Edge"],
    winInstall: [["Microsoft", "Edge", "Application", "msedge.exe"]],
    winProfile: ["Microsoft", "Edge", "User Data"],
    linuxBins: ["microsoft-edge", "microsoft-edge-stable", "msedge"],
    linuxPaths: [
      "/usr/bin/microsoft-edge",
      "/usr/bin/microsoft-edge-stable",
      "/opt/microsoft/msedge/msedge",
    ],
    linuxConfig: ["microsoft-edge"],
  },
];

const BY_KEY = new Map(BROWSERS.map((b) => [b.key, b]));

export function browserLabel(key: ChromiumKey): string {
  return BROWSERS.find((b) => b.key === key)?.label ?? key;
}

// Windows ProgId prefixes (case-insensitive prefix match).
const WINDOWS_PROGIDS: [string, ChromiumKey][] = [
  ["chromehtml", "chrome"],
  ["msedgehtm", "edge"],
  ["braveohtml", "brave-origin"],
  ["bravehtml", "brave"],
  ["chromiumhtm", "chromium"],
];
const WINDOWS_CHANNEL_PROGIDS = [
  "chromebhtml",
  "chromedhtml",
  "chromesshtml",
  "chromecanaryhtml",
  "msedgebhtml",
  "msedgedhtml",
  "msedgechtml",
  "bravebetahtml",
  "bravenightlyhtml",
  "braveobhtml",
  "braveodhtml",
  "braveoshtm",
];

// Linux .desktop fragments (substring match). Order matters: brave-origin contains "brave".
const LINUX_DESKTOP: [string, ChromiumKey][] = [
  ["google-chrome", "chrome"],
  ["com.google.chrome", "chrome"],
  ["chromium", "chromium"],
  ["brave-origin", "brave-origin"],
  ["brave", "brave"],
  ["microsoft-edge", "edge"],
  ["com.microsoft.edge", "edge"],
  ["msedge", "edge"],
];
const LINUX_CHANNEL_FRAGMENTS = [
  "google-chrome-beta",
  "google-chrome-unstable",
  "google-chrome-canary",
  "com.google.chrome.beta",
  "com.google.chrome.dev",
  "com.google.chrome.canary",
  "microsoft-edge-beta",
  "microsoft-edge-dev",
  "microsoft-edge-canary",
  "brave-browser-beta",
  "brave-browser-nightly",
  "brave-browser-dev",
  "brave-origin-beta",
  "brave-origin-nightly",
  "brave-origin-dev",
];

// macOS bundle ids: exact match, so ".beta" never reads as stable.
const DARWIN_BUNDLES: [string, ChromiumKey][] = [
  ["com.google.chrome", "chrome"],
  ["com.microsoft.edgemac", "edge"],
  ["com.brave.browser", "brave"],
  ["com.brave.browser.origin", "brave-origin"],
  ["org.chromium.chromium", "chromium"],
];
const DARWIN_CHANNEL_BUNDLES = [
  "com.google.chrome.beta",
  "com.google.chrome.dev",
  "com.google.chrome.canary",
  "com.microsoft.edgemac.beta",
  "com.microsoft.edgemac.dev",
  "com.microsoft.edgemac.canary",
  "com.brave.browser.beta",
  "com.brave.browser.nightly",
  "com.brave.browser.origin.beta",
  "com.brave.browser.origin.dev",
  "com.brave.browser.origin.nightly",
];

function classify(
  value: string,
  channels: string[],
  table: [string, ChromiumKey][],
  match: (value: string, fragment: string) => boolean,
): DefaultBrowser {
  if (channels.some((c) => match(value, c))) return UNSUPPORTED_CHANNEL;
  return table.find(([fragment]) => match(value, fragment))?.[1] ?? null;
}

export function classifyWindowsProgId(progId: string): DefaultBrowser {
  return classify(progId.toLowerCase(), WINDOWS_CHANNEL_PROGIDS, WINDOWS_PROGIDS, (v, f) =>
    v.startsWith(f),
  );
}
export function classifyLinuxDesktop(name: string): DefaultBrowser {
  return classify(name.trim().toLowerCase(), LINUX_CHANNEL_FRAGMENTS, LINUX_DESKTOP, (v, f) =>
    v.includes(f),
  );
}
export function classifyDarwinBundle(bundle: string): DefaultBrowser {
  return classify(bundle.toLowerCase(), DARWIN_CHANNEL_BUNDLES, DARWIN_BUNDLES, (v, f) => v === f);
}

/** Bundle id registered for https in `defaults read ... LSHandlers` output. */
export function launchServicesHttpsHandler(dump: string): string | null {
  const entries: string[] = [];
  let depth = 0;
  let buffer: string[] = [];
  for (const ch of dump) {
    depth += (ch === "{" ? 1 : 0) - (ch === "}" ? 1 : 0);
    if (ch === "{" && depth === 1) buffer = [];
    else if (ch === "}" && depth === 0) entries.push(buffer.join(""));
    else if (depth >= 1) buffer.push(ch);
  }
  for (const entry of entries) {
    let low = entry.toLowerCase();
    if (!/lshandlerurlscheme\s*=\s*"?https"?\s*;/.test(low)) continue;
    // macOS 26 puts a version number in the nested block; strip it before reading roles.
    low = low.replace(/lshandlerpreferredversions\s*=\s*\{[^}]*\}\s*;/g, "");
    const roles = [...low.matchAll(/lshandlerrole(?:all|viewer)\s*=\s*"?([a-z0-9.-]+)"?\s*;/g)].map(
      (m) => m[1],
    );
    return roles.find((role) => role !== "-") ?? null;
  }
  return null;
}

export interface BrowserEnvironment {
  platform: PlatformName;
  env: Record<string, string | undefined>;
  homedir: string;
  isDirectory(p: string): boolean;
  isFile(p: string): boolean;
  /** Resolve a bare command on PATH. */
  which(name: string): string | null;
  /** Run a command and return stdout, or null on any failure. */
  runStdout(file: string, args: string[]): Promise<string | null>;
}

function pathFor(platform: PlatformName): typeof path.posix {
  // A simulated environment (tests, previews) names real files on this host, so the host's path
  // rules join it. Only a process that really runs on Windows needs Windows separators.
  if (platform !== process.platform) return path as typeof path.posix;
  return platform === "win32" ? (path.win32 as typeof path.posix) : path.posix;
}

export function realProfileDataDir(key: ChromiumKey, env: BrowserEnvironment): string | null {
  const spec = BY_KEY.get(key);
  if (!spec) return null;
  const p = pathFor(env.platform);
  if (env.platform === "darwin") {
    return p.join(env.homedir, "Library", "Application Support", ...spec.macSupport);
  }
  if (env.platform === "win32") {
    const local = env.env.LOCALAPPDATA || p.join(env.homedir, "AppData", "Local");
    return p.join(local, ...spec.winProfile);
  }
  const config = env.env.XDG_CONFIG_HOME || p.join(env.homedir, ".config");
  const candidates = [p.join(config, ...spec.linuxConfig)];
  if (key === "chromium")
    candidates.push(p.join(env.homedir, "snap", "chromium", "common", "chromium"));
  if (key === "brave") {
    candidates.push(
      p.join(env.homedir, "snap", "brave", "current", ".config", "BraveSoftware", "Brave-Browser"),
    );
  }
  const flatpak: Partial<Record<ChromiumKey, string>> = {
    chrome: "com.google.Chrome",
    chromium: "org.chromium.Chromium",
    brave: "com.brave.Browser",
    edge: "com.microsoft.Edge",
  };
  const id = flatpak[key];
  if (id) candidates.push(p.join(env.homedir, ".var", "app", id, "config", ...spec.linuxConfig));
  return candidates.find((c) => env.isDirectory(c)) ?? candidates[0];
}

export function chromiumExecutable(key: ChromiumKey, env: BrowserEnvironment): string | null {
  const spec = BY_KEY.get(key);
  if (!spec) return null;
  const p = pathFor(env.platform);
  if (env.platform === "darwin") {
    const own = p.join(env.homedir, spec.macApp);
    return [spec.macApp, own].find((c) => env.isFile(c)) ?? null;
  }
  if (env.platform === "win32") {
    const bases = [
      env.env.PROGRAMFILES || "C:\\Program Files",
      env.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)",
      env.env.LOCALAPPDATA || p.join(env.homedir, "AppData", "Local"),
    ];
    for (const base of bases) {
      for (const parts of spec.winInstall) {
        const candidate = p.join(base, ...parts);
        if (env.isFile(candidate)) return candidate;
      }
    }
    return null;
  }
  for (const bin of spec.linuxBins) {
    const found = env.which(bin);
    if (found) return found;
  }
  return spec.linuxPaths.find((c) => env.isFile(c)) ?? null;
}

async function detectWindows(env: BrowserEnvironment): Promise<DefaultBrowser> {
  const base = "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https";
  for (const sub of ["UserChoiceLatest\\ProgId", "UserChoice"]) {
    const out = await env.runStdout("reg", ["query", `${base}\\${sub}`, "/v", "ProgId"]);
    const match = out ? /ProgId\s+REG_SZ\s+(\S+)/i.exec(out) : null;
    if (match) return classifyWindowsProgId(match[1]);
  }
  return null;
}

/** The default browser if it is a supported stable Chromium, an unsupported-channel marker, or null. */
export async function detectDefaultChromium(env: BrowserEnvironment): Promise<DefaultBrowser> {
  if (env.platform === "win32") return detectWindows(env);
  if (env.platform === "darwin") {
    const out = await env.runStdout("defaults", [
      "read",
      "com.apple.LaunchServices/com.apple.launchservices.secure",
      "LSHandlers",
    ]);
    const bundle = out ? launchServicesHttpsHandler(out) : null;
    return bundle ? classifyDarwinBundle(bundle) : null;
  }
  const out = await env.runStdout("xdg-settings", ["get", "default-web-browser"]);
  return classifyLinuxDesktop(out ?? "");
}
