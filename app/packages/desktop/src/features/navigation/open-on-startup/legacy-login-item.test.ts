import { describe, expect, it, vi } from "vitest";
import {
  createWindowsRunKey,
  legacyWindowsExecutablePaths,
  migrateLegacyLoginItem,
  parseRunCommand,
  type RunKeyAccess,
} from "./index";

const NEW_EXE = "C:\\Users\\user\\AppData\\Local\\Programs\\Amble Foundation\\Amble.exe";
// The Amble builds' executable and the 0.1.9-and-earlier executable, in the same folder.
const AMBLE_EXE = "C:\\Users\\user\\AppData\\Local\\Programs\\Amble Foundation\\Amble.exe";
const OLD_EXE = "C:\\Users\\user\\AppData\\Local\\Programs\\Amble Foundation\\Amble Foundation.exe";
const OLD_NAME = "electron.app.Amble Studio";
// Electron names the value after the product name: Amble builds wrote "electron.app.Amble".
const AMBLE_NAME = "electron.app.Amble";
const NEW_NAME = "electron.app.Amble";

/** An in-memory Run key: values keyed by name, as Electron and the migration both see them. */
function registry(initial: Record<string, string>, approvals: Record<string, boolean> = {}) {
  const values = new Map(Object.entries(initial));
  const approved = new Map(Object.entries(approvals));
  const runKey: RunKeyAccess = {
    readRunValue: (name) => values.get(name) ?? null,
    readApproved: (name) => approved.get(name) ?? null,
    deleteRunValue: vi.fn((name: string) => {
      values.delete(name);
      approved.delete(name);
    }),
  };
  // Electron reads and writes only the CURRENT name, whatever path is given.
  const loginItems = {
    getLoginItemSettings: vi.fn((options?: Electron.LoginItemSettingsOptions) => {
      const registered = values.get(NEW_NAME) === options?.path;
      return {
        openAtLogin: registered,
        executableWillLaunchAtLogin: registered && approved.get(NEW_NAME) !== false,
        status: registered ? "enabled" : "not-registered",
        wasOpenedAtLogin: false,
        launchItems: [],
      } as Electron.LoginItemSettings;
    }),
    setLoginItemSettings: vi.fn((value: Electron.Settings) => {
      if (value.openAtLogin) values.set(NEW_NAME, value.path ?? "");
      else values.delete(NEW_NAME);
      if (value.openAtLogin && value.enabled !== undefined) approved.set(NEW_NAME, value.enabled);
    }),
  };
  return { values, approved, runKey, loginItems };
}

const base = { platform: "win32", isPackaged: true, executablePath: NEW_EXE };

describe("legacy login item migration (ADR-0092, Amble rename)", () => {
  it("derives the older executables only beside an Amble.exe", () => {
    expect(legacyWindowsExecutablePaths(NEW_EXE)).toEqual([AMBLE_EXE, OLD_EXE]);
    expect(legacyWindowsExecutablePaths(AMBLE_EXE)).toEqual([]);
    expect(legacyWindowsExecutablePaths(OLD_EXE)).toEqual([]);
    expect(legacyWindowsExecutablePaths("C:\\Program Files\\electron\\electron.exe")).toEqual([]);
  });

  it("parses quoted and unquoted Run commands", () => {
    expect(parseRunCommand(`"${OLD_EXE}"`)).toEqual({ executable: OLD_EXE, args: [] });
    expect(parseRunCommand(`"${OLD_EXE}" --hidden --x`)).toEqual({
      executable: OLD_EXE,
      args: ["--hidden", "--x"],
    });
    expect(parseRunCommand("C:\\a\\b.exe --y")).toEqual({
      executable: "C:\\a\\b.exe",
      args: ["--y"],
    });
  });

  it("moves a Amble build's login item (Amble.exe) to Amble.exe", () => {
    const { values, loginItems, runKey } = registry({ [AMBLE_NAME]: `"${AMBLE_EXE}" --hidden` });
    const log = { info: vi.fn(), warn: vi.fn() };
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey, log })).toBe("migrated");
    expect(values.get(NEW_NAME)).toBe(`"${NEW_EXE}"`);
    expect(values.has(AMBLE_NAME)).toBe(false);
    expect(loginItems.setLoginItemSettings).toHaveBeenCalledWith(
      expect.objectContaining({ args: ["--hidden"], openAtLogin: true }),
    );
    expect(log.info).toHaveBeenCalledOnce();
  });

  it("moves a 0.1.9 or earlier login item (Amble Foundation.exe under the Amble name) to Amble.exe", () => {
    // 0.1.9 kept Amble Foundation.exe but registered "electron.app.Amble".
    const { values, loginItems, runKey } = registry({ [AMBLE_NAME]: `"${OLD_EXE}"` });
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("migrated");
    expect(values.get(NEW_NAME)).toBe(`"${NEW_EXE}"`);
    expect(values.has(AMBLE_NAME)).toBe(false);
  });

  it("migrates every earlier value that names this installation and carries over a disabled state", () => {
    const { values, approved, loginItems, runKey } = registry(
      { [OLD_NAME]: `"${OLD_EXE}"`, [AMBLE_NAME]: `"${AMBLE_EXE}"` },
      { [AMBLE_NAME]: false },
    );
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("migrated");
    expect(values.has(OLD_NAME)).toBe(false);
    expect(values.has(AMBLE_NAME)).toBe(false);
    expect(values.get(NEW_NAME)).toBe(`"${NEW_EXE}"`);
    expect(approved.get(NEW_NAME)).toBe(false);
  });

  it("does not take over a Amble login item that belongs to another installation", () => {
    const other = "D:\\Elsewhere\\Amble.exe";
    const { values, loginItems, runKey } = registry({ [AMBLE_NAME]: `"${other}"` });
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("not-needed");
    expect(values.get(AMBLE_NAME)).toBe(`"${other}"`);
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it("moves the 0.1.8 value to the current name so Settings reads on again", () => {
    const { values, loginItems, runKey } = registry({ [OLD_NAME]: `"${OLD_EXE}"` });
    const log = { info: vi.fn(), warn: vi.fn() };
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey, log })).toBe("migrated");
    expect(values.get(NEW_NAME)).toBe(`"${NEW_EXE}"`);
    expect(values.has(OLD_NAME)).toBe(false);
    expect(loginItems.getLoginItemSettings({ path: `"${NEW_EXE}"`, args: [] }).openAtLogin).toBe(
      true,
    );
    expect(log.info).toHaveBeenCalledOnce();
  });

  it("migrates the value when the running executable is an unrenamed one", () => {
    // A process that is not Amble.exe (a development shell) only matches its own path.
    const { values, loginItems, runKey } = registry({ [OLD_NAME]: `"${OLD_EXE}"` });
    expect(migrateLegacyLoginItem({ ...base, executablePath: OLD_EXE, loginItems, runKey })).toBe(
      "migrated",
    );
    expect(values.get(NEW_NAME)).toBe(`"${OLD_EXE}"`);
    expect(values.has(OLD_NAME)).toBe(false);
  });

  it("is idempotent: a second launch changes nothing", () => {
    const { values, loginItems, runKey } = registry({ [OLD_NAME]: `"${OLD_EXE}"` });
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("migrated");
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("not-needed");
    expect(loginItems.setLoginItemSettings).toHaveBeenCalledTimes(1);
    expect(values.get(NEW_NAME)).toBe(`"${NEW_EXE}"`);
  });

  it("never registers a login item the user did not have", () => {
    const { values, loginItems, runKey } = registry({});
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("not-needed");
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
    expect(values.size).toBe(0);
  });

  it("keeps a login item the user disabled in Task Manager disabled", () => {
    const { approved, loginItems, runKey } = registry(
      { [OLD_NAME]: `"${OLD_EXE}"` },
      { [OLD_NAME]: false },
    );
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("migrated");
    expect(approved.get(NEW_NAME)).toBe(false);
    expect(loginItems.setLoginItemSettings).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it("does not overwrite an existing current registration, but still removes the stale value", () => {
    const { values, loginItems, runKey } = registry({
      [OLD_NAME]: `"${OLD_EXE}"`,
      [NEW_NAME]: `"${NEW_EXE}"`,
    });
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("migrated");
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
    expect(values.has(OLD_NAME)).toBe(false);
  });

  it("leaves another installation's login item alone", () => {
    const other = "D:\\Elsewhere\\Amble Foundation.exe";
    const { values, loginItems, runKey } = registry({ [OLD_NAME]: `"${other}"` });
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey })).toBe("not-needed");
    expect(values.get(OLD_NAME)).toBe(`"${other}"`);
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it("keeps the stale value when the current one cannot be written", () => {
    const { values, loginItems, runKey } = registry({ [OLD_NAME]: `"${OLD_EXE}"` });
    loginItems.setLoginItemSettings.mockImplementation(() => {
      throw new Error("registry denied");
    });
    const log = { info: vi.fn(), warn: vi.fn() };
    expect(migrateLegacyLoginItem({ ...base, loginItems, runKey, log })).toBe("failed");
    expect(values.has(OLD_NAME)).toBe(true);
    expect(log.warn).toHaveBeenCalledOnce();
    expect(values.has(OLD_NAME)).toBe(true);
  });

  it("does nothing outside a packaged Windows build", () => {
    const { loginItems, runKey } = registry({ [OLD_NAME]: `"${OLD_EXE}"` });
    const read = vi.spyOn(runKey, "readRunValue");
    for (const override of [{ platform: "darwin" }, { platform: "linux" }, { isPackaged: false }]) {
      expect(migrateLegacyLoginItem({ ...base, ...override, loginItems, runKey })).toBe(
        "not-applicable",
      );
    }
    expect(read).not.toHaveBeenCalled();
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
  });
});

describe("reg.exe Run key access", () => {
  const queryOutput = (name: string, type: string, data: string) =>
    `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    ${name}    ${type}    ${data}\r\n\r\n`;

  it("reads a command and approval state and deletes both records", () => {
    const calls: string[][] = [];
    const exec = vi.fn((_file: string, args: string[]) => {
      calls.push(args);
      const [verb, key, , name] = args;
      if (verb === "delete") return "";
      if (key.endsWith("StartupApproved\\Run")) {
        return name === OLD_NAME ? queryOutput(name, "REG_BINARY", "030000000000000000000000") : "";
      }
      if (name !== OLD_NAME) throw new Error("exit 1");
      return queryOutput(name, "REG_SZ", `"${OLD_EXE}"`);
    });
    const access = createWindowsRunKey(exec);
    expect(access.readRunValue(OLD_NAME)).toBe(`"${OLD_EXE}"`);
    expect(access.readRunValue("electron.app.Missing")).toBeNull();
    expect(access.readApproved(OLD_NAME)).toBe(false);
    access.deleteRunValue(OLD_NAME);
    expect(calls.filter((args) => args[0] === "delete")).toHaveLength(2);
  });

  it("treats an enabled approval record as enabled", () => {
    const exec = () => queryOutput(OLD_NAME, "REG_BINARY", "020000000000000000000000");
    expect(createWindowsRunKey(exec).readApproved(OLD_NAME)).toBe(true);
  });
});
