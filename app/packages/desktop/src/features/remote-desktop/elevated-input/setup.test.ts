import { describe, expect, test } from "vitest";
import { runElevatedSetup } from "./setup.js";

const base = {
  platform: "win32" as const,
  programFiles: "C:\\Program Files",
  exists: () => true,
};

describe("runElevatedSetup", () => {
  test("elevates only the program in an all-users install", async () => {
    const asked: string[] = [];
    const elevate = (program: string, argument: string) => {
      asked.push(`${program} ${argument}`);
      return Promise.resolve(true);
    };
    const own = { ...base, elevate, resourcesPath: "C:\\Users\\a\\AppData\\Amble\\resources" };
    await expect(runElevatedSetup("setup", own)).resolves.toMatchObject({
      state: "needs-all-users",
    });
    expect(asked).toEqual([]);
    const all = { ...base, elevate, resourcesPath: "C:\\Program Files\\Amble\\resources" };
    await expect(runElevatedSetup("remove", all)).resolves.toMatchObject({ state: "started" });
    expect(asked).toEqual([
      "C:\\Program Files\\Amble\\resources\\native-elevated-input\\amble-elevated-input.exe --remove-all",
    ]);
  });

  test("a refused prompt is reported, and other systems offer nothing", async () => {
    const resourcesPath = "C:\\Program Files\\Amble\\resources";
    await expect(
      runElevatedSetup("setup", {
        ...base,
        resourcesPath,
        elevate: () => Promise.resolve(false),
      }),
    ).resolves.toMatchObject({ state: "declined" });
    await expect(
      runElevatedSetup("status", { ...base, platform: "darwin", resourcesPath }),
    ).resolves.toEqual({ state: "unavailable", installed: false });
  });
});
