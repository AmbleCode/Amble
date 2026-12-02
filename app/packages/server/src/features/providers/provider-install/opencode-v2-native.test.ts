import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { materializeOpenCodeV2Native, openCodeNativePackage } from "./opencode-v2-native.js";

let root: string;
let tools: string;
let cli: string;
let native: string;
let lock: string;
let signal: AbortSignal;
const target = { platform: "win32", arch: "x64" };
const name = "@opencode/cli-windows-x64-baseline";
const placeholder = Buffer.from("placeholder is not an executable");
let binary: Buffer;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "amble-native-copy-"));
  tools = path.join(root, "tools");
  cli = path.join(tools, "node_modules", "@opencode", "cli");
  native = path.join(tools, "node_modules", ...name.split("/"));
  await mkdir(path.join(cli, "bin"), { recursive: true });
  await mkdir(path.join(native, "bin"), { recursive: true });
  lock = await readFile(path.join(__dirname, "assets/opencode.json"), "utf8");
  await writeFile(
    path.join(cli, "package.json"),
    JSON.stringify({
      name: "@opencode/cli",
      version: "2.1.2",
      bin: { opencode: "./bin/opencode.exe" },
      optionalDependencies: { [name]: "2.1.2" },
    }),
  );
  await writeFile(
    path.join(native, "package.json"),
    JSON.stringify({
      name,
      version: "2.1.2",
      os: ["win32"],
      cpu: ["x64"],
    }),
  );
  await writeFile(path.join(cli, "bin/opencode.exe"), placeholder);
  binary = Buffer.alloc(1024 * 1024, 0x23);
  binary.write("MZ");
  await writeFile(path.join(native, "bin/opencode.exe"), binary);
  signal = new AbortController().signal;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const input = () => ({ tools, lock, signal, target, version: "2.1.2" });
async function expectPlaceholder() {
  expect(await readFile(path.join(cli, "bin/opencode.exe"))).toEqual(placeholder);
  expect(await readdir(path.join(cli, "bin"))).toEqual(["opencode.exe"]);
}

/** Observe actual staged bytes between chunks without sleeps or filesystem mocks. */
function onPartialCopy(effect: () => void) {
  const original = signal.throwIfAborted.bind(signal);
  let observed = 0;
  vi.spyOn(signal, "throwIfAborted").mockImplementation(() => {
    const directory = path.join(cli, "bin");
    for (const entry of readdirSync(directory)) {
      if (!entry.startsWith(".amble-native-")) continue;
      const bytes = statSync(path.join(directory, entry, "opencode.exe")).size;
      if (bytes > 0 && bytes < binary.length) {
        observed = bytes;
        effect();
      }
    }
    original();
  });
  return () => observed;
}

test.each([
  [{ platform: "win32", arch: "x64" }, "@opencode/cli-windows-x64-baseline"],
  [{ platform: "win32", arch: "arm64" }, "@opencode/cli-windows-arm64"],
  [{ platform: "darwin", arch: "x64" }, "@opencode/cli-darwin-x64-baseline"],
  [{ platform: "darwin", arch: "arm64" }, "@opencode/cli-darwin-arm64"],
  [{ platform: "linux", arch: "x64", libc: "glibc" }, "@opencode/cli-linux-x64-baseline"],
  [{ platform: "linux", arch: "x64", libc: "musl" }, "@opencode/cli-linux-x64-baseline-musl"],
  [{ platform: "linux", arch: "arm64", libc: "glibc" }, "@opencode/cli-linux-arm64"],
  [{ platform: "linux", arch: "arm64", libc: "musl" }, "@opencode/cli-linux-arm64-musl"],
] as const)("selects a fixed compatible package without a CPU process: %j", (value, expected) => {
  expect(openCodeNativePackage(value)).toBe(expected);
});

test.each([
  { platform: "win32", arch: "ia32" },
  { platform: "freebsd", arch: "x64" },
  { platform: "linux", arch: "x64" },
])("rejects unsupported/unknown target before copying: %j", (value) => {
  expect(() => openCodeNativePackage(value)).toThrow("PROVIDER_INSTALL_BINARY");
});

test("copies only the locked local native package, replacing the placeholder with identical bytes", async () => {
  const result = await materializeOpenCodeV2Native(input());
  expect(result).toEqual({
    packageName: name,
    bytes: binary.length,
    sha256: createHash("sha256").update(binary).digest("hex"),
  });
  expect(await readFile(path.join(cli, "bin/opencode.exe"))).toEqual(binary);
  expect(await readdir(path.join(cli, "bin"))).toEqual(["opencode.exe"]);
});

test.each([
  ["missing", undefined],
  ["wrong version", { version: "2.1.1" }],
  ["unlocked URL", { resolved: "https://example.invalid/native.tgz" }],
  ["missing integrity", { integrity: undefined }],
  ["not optional", { optional: false }],
  ["wrong CPU", { cpu: ["arm64"] }],
] as const)("denies %s lock metadata without replacing the target", async (_kind, change) => {
  const parsed = JSON.parse(lock);
  if (change) Object.assign(parsed.packages[`node_modules/${name}`], change);
  else delete parsed.packages[`node_modules/${name}`];
  lock = JSON.stringify(parsed);
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
  await expectPlaceholder();
});

test.each([
  { name: "@opencode/another" },
  { version: "2.1.1" },
  { os: ["linux"] },
  { scripts: { postinstall: "unreviewed" } },
  { dependencies: { unexpected: "1.0.0" } },
])("denies mismatched installed platform metadata: %j", async (change) => {
  await writeFile(
    path.join(native, "package.json"),
    JSON.stringify({
      name,
      version: "2.1.2",
      os: ["win32"],
      cpu: ["x64"],
      ...change,
    }),
  );
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
  await expectPlaceholder();
});

test("denies missing platform artifact without npm fallback", async () => {
  await rm(path.join(native, "bin/opencode.exe"));
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
  await expectPlaceholder();
});

test("denies a platform package redirected outside the tools tree", async () => {
  const outside = path.join(root, "outside");
  await mkdir(outside);
  await rm(native, { recursive: true, force: true });
  await symlink(outside, native, process.platform === "win32" ? "junction" : "dir");
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
  await expectPlaceholder();
});

test.each([Buffer.from("bad"), Buffer.alloc(1024 * 1024)])(
  "denies a truncated/non-native artifact without touching the placeholder",
  async (value) => {
    await writeFile(path.join(native, "bin/opencode.exe"), value);
    await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
    await expectPlaceholder();
  },
);

test("cancellation preserves the placeholder and creates no receipt or staging residue", async () => {
  const abort = new AbortController();
  abort.abort(new Error("cancelled fixture"));
  await expect(materializeOpenCodeV2Native({ ...input(), signal: abort.signal })).rejects.toThrow(
    "cancelled fixture",
  );
  await expectPlaceholder();
});

test("mid-copy cancellation preserves the placeholder and removes staged partial bytes", async () => {
  binary = Buffer.alloc(2 * 1024 * 1024, 0x23);
  binary.write("MZ");
  await writeFile(path.join(native, "bin/opencode.exe"), binary);
  const abort = new AbortController();
  signal = abort.signal;
  const observed = onPartialCopy(() => abort.abort(new Error("cancelled after partial copy")));
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow(
    "cancelled after partial copy",
  );
  expect(observed()).toBeGreaterThan(0);
  expect(observed()).toBeLessThan(binary.length);
  await expectPlaceholder();
  expect(await readdir(root)).toEqual(["tools"]);
});

test("deadline expiry after a partial write preserves the placeholder and removes staging", async () => {
  binary = Buffer.alloc(2 * 1024 * 1024, 0x23);
  binary.write("MZ");
  await writeFile(path.join(native, "bin/opencode.exe"), binary);
  let clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const observed = onPartialCopy(() => {
    clock = 30_001;
  });
  await expect(materializeOpenCodeV2Native(input())).rejects.toThrow("PROVIDER_INSTALL_BINARY");
  expect(observed()).toBeGreaterThan(0);
  expect(observed()).toBeLessThan(binary.length);
  expect(signal.aborted).toBe(false);
  await expectPlaceholder();
  expect(await readdir(root)).toEqual(["tools"]);
});
