// No test here reads or writes this computer's registry: the store is faked, and the PowerShell
// scripts run with the registry key replaced by an in-memory object.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  addToUserPath,
  createRegistryUserPathStore,
  READ_SCRIPT,
  WRITE_SCRIPT,
  type UserPathStore,
  type UserPathValue,
} from "./windows-path.js";

const env = { USERPROFILE: "C:\\Users\\Sam" };
const directory = "C:\\Users\\Sam\\.local\\bin";

function fakeStore(initial: UserPathValue | null) {
  const state = { value: initial, writes: 0, notified: 0 };
  const store: UserPathStore = {
    read: async () => state.value,
    write: async (next, previous) => {
      expect(previous).toEqual(state.value);
      state.value = next;
      state.writes += 1;
    },
    notify: async () => {
      state.notified += 1;
    },
  };
  return { state, store };
}

describe("addToUserPath", () => {
  it("appends once, keeping every entry and the expandable type", async () => {
    const before = '%SystemRoot%\\tools;"C:\\with;semi";;C:\\Программы\\bin';
    const { state, store } = fakeStore({ value: before, type: "ExpandString" });

    expect(await addToUserPath({ store, directory, env })).toBe("added");
    expect(await addToUserPath({ store, directory, env })).toBe("present");

    expect(state.value).toEqual({
      value: `${before};%USERPROFILE%\\.local\\bin`,
      type: "ExpandString",
    });
    expect(state).toMatchObject({ writes: 1, notified: 1 });
  });

  it("does not double a trailing separator", async () => {
    const { state, store } = fakeStore({ value: "C:\\a;", type: "ExpandString" });

    await addToUserPath({ store, directory, env });

    expect(state.value?.value).toBe("C:\\a;%USERPROFILE%\\.local\\bin");
  });

  it("writes the folder itself into a plain string value", async () => {
    const { state, store } = fakeStore({ value: "C:\\a", type: "String" });

    await addToUserPath({ store, directory, env });

    expect(state.value).toEqual({ value: `C:\\a;${directory}`, type: "String" });
  });

  it("creates an expandable value when the user has none", async () => {
    const { state, store } = fakeStore(null);

    await addToUserPath({ store, directory, env });

    expect(state.value).toEqual({ value: "%USERPROFILE%\\.local\\bin", type: "ExpandString" });
  });

  it.each([
    "c:\\users\\sam\\.LOCAL\\bin",
    "C:\\Users\\Sam\\.local\\bin\\",
    "C:/Users/Sam/.local/bin/",
    "%userprofile%\\.local\\bin",
    ' "C:\\Users\\Sam\\.local\\bin" ',
  ])("recognises the folder already listed as %s", async (entry) => {
    const { state, store } = fakeStore({ value: `C:\\a;${entry};C:\\b`, type: "ExpandString" });

    expect(await addToUserPath({ store, directory, env })).toBe("present");
    expect(state).toMatchObject({ writes: 0, notified: 0 });
  });

  it("writes nothing when the value cannot be read", async () => {
    const { state, store } = fakeStore({ value: "C:\\a", type: "String" });
    store.read = async () => {
      throw new Error("access denied");
    };

    await expect(addToUserPath({ store, directory, env })).rejects.toThrow("access denied");
    expect(state).toMatchObject({ writes: 0, notified: 0 });
  });
});

describe("registry store", () => {
  it.each([
    "",
    "not json",
    "{}",
    '{"exists":true,"type":"MultiString","value":"QQ=="}',
    '{"exists":true,"type":"ExpandString","value":null}',
  ])("refuses the unusable answer %j", async (answer) => {
    await expect(createRegistryUserPathStore(async () => answer).read()).rejects.toThrow();
  });
});

// Runs the real scripts against a stand-in for HKCU\Environment.
function runAgainstFakeKey(script: string, stored: string, stdin = "") {
  const fakeKey = [
    "$key = New-Object psobject",
    "$key | Add-Member ScriptMethod GetValueNames { ,@('Path') }",
    "$key | Add-Member ScriptMethod GetValueKind { 'ExpandString' }",
    `$key | Add-Member ScriptMethod GetValue { '${stored}' }`,
    "$key | Add-Member ScriptMethod SetValue { param($name, $value, $kind) Write-Output ('SET|' + $name + '|' + $value + '|' + $kind) }",
  ].join("\n");
  const replaced = script.replace(/^\$key = \[Microsoft\.Win32\.Registry\].*$/m, () => fakeKey);
  expect(replaced).not.toContain("CurrentUser");
  return spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", replaced], {
    input: stdin,
    encoding: "utf8",
  });
}

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

describe.skipIf(process.platform !== "win32")("PowerShell scripts", () => {
  const stored = "%SystemRoot%\\tools;C:\\a b";

  it("reads the value unexpanded with its type", async () => {
    const store = createRegistryUserPathStore(async (script) => {
      expect(script).toBe(READ_SCRIPT);
      return runAgainstFakeKey(script, stored).stdout;
    });

    expect(await store.read()).toEqual({ value: stored, type: "ExpandString" });
  });

  it("writes only over the value that was read", () => {
    const request = (previous: string) =>
      JSON.stringify({
        value: base64(`${stored};C:\\new`),
        type: "ExpandString",
        previousValue: base64(previous),
        previousType: "ExpandString",
      });

    const written = runAgainstFakeKey(WRITE_SCRIPT, stored, request(stored));
    const refused = runAgainstFakeKey(WRITE_SCRIPT, stored, request("C:\\old"));

    expect(written.stdout.trim()).toBe(`SET|Path|${stored};C:\\new|ExpandString`);
    expect(refused.status).not.toBe(0);
    expect(refused.stdout).not.toContain("SET|");
  });
});
