import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, expect, test, vi } from "vitest";
import {
  OwnerOnlyAclError,
  createPrivateFileAtomicSync,
  keepExistingFilePrivate,
  keepPrivateToOwner,
  restrictFileToCurrentUserWindows,
  writePrivateFileAtomicSync,
} from "./private-files.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const hooks = vi.hoisted(() => ({
  exec: null as null | ((command: string, args: string[]) => unknown),
}));
vi.mock("node:child_process", async (original) => {
  const actual = await original<typeof import("node:child_process")>();
  return {
    ...actual,
    execFileSync: ((command: string, args: string[], ...rest: unknown[]) =>
      hooks.exec
        ? hooks.exec(command, args)
        : (actual.execFileSync as (...a: unknown[]) => unknown)(
            command,
            args,
            ...rest,
          )) as typeof actual.execFileSync,
  };
});

const homes: string[] = [];
afterEach(() => {
  hooks.exec = null;
  vi.restoreAllMocks();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});
function fixture() {
  const home = createTempDirSync("amble-initial-config-", { cleanup: "manual" });
  homes.push(home);
  return { home, file: path.join(home, "config.json") };
}

test("initial private publication creates complete bytes and retires its temporary link", () => {
  const { home, file } = fixture();
  expect(createPrivateFileAtomicSync(file, '{"version":1}\n')).toBe(true);
  expect(readFileSync(file, "utf8")).toBe('{"version":1}\n');
  expect(readdirSync(home)).toEqual(["config.json"]);
  expect(statSync(file).nlink).toBe(1);
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
});

test("a config published by another initializer or user wins without replacement", () => {
  const { home, file } = fixture();
  writeFileSync(file, '{"daemon":{"listen":"127.0.0.1:7999"}}\n');
  const original = readFileSync(file);
  expect(createPrivateFileAtomicSync(file, '{"daemon":{"listen":"/new.sock"}}\n')).toBe(false);
  expect(readFileSync(file)).toEqual(original);
  expect(readdirSync(home)).toEqual(["config.json"]);
});

test("failed initialization preserves a non-file target and removes only its temporary file", () => {
  const { home, file } = fixture();
  mkdirSync(file);
  expect(createPrivateFileAtomicSync(file, "new config")).toBe(false);
  expect(statSync(file).isDirectory()).toBe(true);
  expect(readdirSync(home)).toEqual(["config.json"]);
  expect(readdirSync(file)).toEqual([]);
});

const SID = "S-1-5-21-111-222-333-1001";
const isTool = (command: string | undefined, tool: string) =>
  new RegExp(`${tool}\\.exe$`, "i").test(command ?? "");
const fakeWindows = (calls: string[][], failIcacls = false) => {
  vi.spyOn(process, "platform", "get").mockReturnValue("win32");
  hooks.exec = (command, args) => {
    calls.push([command, ...args]);
    if (isTool(command, "whoami")) return `"HOST\\user","${SID}"\r\n`;
    if (failIcacls) throw new Error("icacls failed");
    return "";
  };
};

test("Windows credential writes drop the inherited ACL and grant only the current user's SID", () => {
  const { file } = fixture();
  const calls: string[][] = [];
  const contents: string[] = [];
  fakeWindows(calls);
  const record = hooks.exec!;
  hooks.exec = (command, args) => {
    if (isTool(command, "icacls")) contents.push(readFileSync(args[0]!, "utf8"));
    return record(command, args);
  };
  writePrivateFileAtomicSync(file, "secret", { ownerOnlyAcl: true });
  expect(readFileSync(file, "utf8")).toBe("secret");
  const icacls = calls.filter((call) => isTool(call[0], "icacls"));
  expect(icacls.map((call) => call.slice(2))).toEqual([
    ["/reset"],
    ["/inheritance:r", "/grant:r", `*${SID}:(F)`],
  ]);
  // Access is set on the temporary file while it is empty, before it takes the final name.
  expect(contents).toEqual(["", ""]);
  expect(icacls.every((call) => call[1] !== file)).toBe(true);
  expect(readdirSync(path.dirname(file))).toEqual([path.basename(file)]);
});

test("Windows credential writes fail closed and publish nothing when the ACL cannot be set", () => {
  const { file, home } = fixture();
  fakeWindows([], true);
  expect(() => writePrivateFileAtomicSync(file, "secret", { ownerOnlyAcl: true })).toThrow(
    OwnerOnlyAclError,
  );
  expect(readdirSync(home)).toEqual([]);
});

test("an unreadable account SID is a failure, not a broader grant", () => {
  const calls: string[][] = [];
  const run = ((command: string, args: string[]) => {
    calls.push([command, ...args]);
    return "garbage";
  }) as unknown as typeof execFileSync;
  expect(() => restrictFileToCurrentUserWindows("C:/x", run)).toThrow(OwnerOnlyAclError);
  expect(calls.every((call) => isTool(call[0], "whoami"))).toBe(true);
});

test("ordinary private writes and non-Windows hosts never run icacls", () => {
  const { file } = fixture();
  const calls: string[][] = [];
  fakeWindows(calls);
  writePrivateFileAtomicSync(file, "plain");
  expect(calls).toEqual([]);
  vi.restoreAllMocks();
  hooks.exec = (command, args) => {
    calls.push([command, ...args]);
    return "";
  };
  if (process.platform !== "win32") {
    writePrivateFileAtomicSync(file, "secret", { ownerOnlyAcl: true });
    expect(calls).toEqual([]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  }
});

test.runIf(process.platform === "win32")(
  "on real Windows the written file lists only the current user",
  () => {
    const { file } = fixture();
    writePrivateFileAtomicSync(file, "secret", { ownerOnlyAcl: true });
    expect(readFileSync(file, "utf8")).toBe("secret");
    const icacls = path.win32.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "icacls.exe",
    );
    const listing = execFileSync(icacls, [file], { encoding: "utf8" });
    const entries = listing.split(/\r?\n/).filter((line) => /:\(/.test(line));
    expect(entries).toHaveLength(1);
    expect(listing).not.toMatch(/\(I\)/);
  },
);

test.runIf(process.platform === "win32")(
  "on real Windows only the current user is left on a new file and on a replaced one",
  () => {
    const { file } = fixture();
    const icacls = path.win32.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "icacls.exe",
    );
    const entries = () =>
      execFileSync(icacls, [file], { encoding: "utf8" })
        .split(/\r?\n/)
        .filter((line) => /:\(/.test(line));

    writePrivateFileAtomicSync(file, "first", { keepPrivate: true });
    expect(entries()).toHaveLength(1);

    execFileSync(icacls, [file, "/grant", "*S-1-1-0:(R)"], { stdio: "ignore" });
    expect(entries()).toHaveLength(2);
    writePrivateFileAtomicSync(file, "second", { keepPrivate: true });
    expect(entries()).toHaveLength(1);
    expect(readFileSync(file, "utf8")).toBe("second");
  },
);

test("a key is still written, and an existing one left as it was, when access cannot be set", () => {
  const { file, home } = fixture();
  fakeWindows([], true);
  writePrivateFileAtomicSync(file, "key", { keepPrivate: true });
  expect(readFileSync(file, "utf8")).toBe("key");
  expect(keepPrivateToOwner(file)).toBe(false);
  expect(readFileSync(file, "utf8")).toBe("key");
  expect(readdirSync(home)).toEqual([path.basename(file)]);
});

test("an existing file is tried once per run when access cannot be set, and every write still tries", () => {
  const { file } = fixture();
  writeFileSync(file, "key");
  const calls: string[][] = [];
  fakeWindows(calls, true);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const attempts = () => calls.filter((call) => isTool(call[0], "icacls")).length;

  keepExistingFilePrivate(file);
  keepExistingFilePrivate(file);
  expect(attempts()).toBe(1);
  expect(warn).toHaveBeenCalledTimes(1);

  writePrivateFileAtomicSync(file, "next", { keepPrivate: true });
  writePrivateFileAtomicSync(file, "last", { keepPrivate: true });
  expect(attempts()).toBe(3);
  expect(warn).toHaveBeenCalledTimes(3);
  expect(readFileSync(file, "utf8")).toBe("last");
});

test("a host running as a Windows service account leaves access alone", () => {
  const { file } = fixture();
  const calls: string[][] = [];
  vi.spyOn(process, "platform", "get").mockReturnValue("win32");
  hooks.exec = (command, args) => {
    calls.push([command, ...args]);
    return `"NT AUTHORITY\\SYSTEM","S-1-5-18"\r\n`;
  };
  writePrivateFileAtomicSync(file, "key", { keepPrivate: true });
  expect(calls.some((call) => isTool(call[0], "icacls"))).toBe(false);
});

test.runIf(process.platform === "win32")(
  "on real Windows an existing file becomes private to the current user, contents unchanged",
  () => {
    const { file } = fixture();
    writeFileSync(file, "throwaway");
    const icacls = path.win32.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "icacls.exe",
    );
    // An entry set on the file itself, here for Everyone, goes too.
    execFileSync(icacls, [file, "/grant", "*S-1-1-0:(R)"], { stdio: "ignore" });
    keepExistingFilePrivate(file);
    expect(readFileSync(file, "utf8")).toBe("throwaway");
    const listing = execFileSync(icacls, [file], { encoding: "utf8" });
    expect(listing.split(/\r?\n/).filter((line) => /:\(/.test(line))).toHaveLength(1);
    expect(listing).not.toMatch(/\(I\)/);
  },
);
