import { expect, test } from "vitest";
import {
  chooseProjectDataDirectory,
  projectDataPath,
  projectDataPaths,
} from "./project-data-folder.js";

test("looks in .amble before .amble", () => {
  expect(projectDataPaths("project-brief.json")).toEqual([
    ".amble/project-brief.json",
  ]);
  expect(projectDataPath(".amble", "x.json")).toBe(".amble/x.json");
});

test("a file stays where it already lives and new files use .amble", () => {
  expect(chooseProjectDataDirectory([".amble"])).toBe(".amble");
  expect(chooseProjectDataDirectory([".amble"])).toBe(".amble");
  expect(chooseProjectDataDirectory([])).toBe(".amble");
});

test("readProjectData falls through only on a missing file", async () => {
  const { readProjectData } = await import("./project-data-folder.js");
  const enoent = Object.assign(new Error("missing"), { code: "ENOENT" });
  const seen: string[] = [];
  await expect(
    readProjectData("a.json", async (path) => {
      seen.push(path);
      if (path.startsWith(".amble")) throw enoent;
      return path;
    }),
  ).resolves.toBe(".amble/a.json");
  expect(seen).toEqual([".amble/a.json"]);
  await expect(
    readProjectData("a.json", async () => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    }),
  ).rejects.toMatchObject({ code: "EACCES" });
  await expect(
    readProjectData("a.json", async () => {
      throw enoent;
    }),
  ).rejects.toBe(enoent);
});

test("a project with a .amble toolchain keeps it and others use .amble", async () => {
  const { chooseToolDirectory } = await import("./project-data-folder.js");
  expect(chooseToolDirectory(() => false)).toBe(".amble");
  expect(chooseToolDirectory((p) => p === ".amble/tools")).toBe(".amble");
  expect(chooseToolDirectory((p) => p === ".amble/runtime")).toBe(".amble");
  expect(chooseToolDirectory((p) => p === ".amble/tools")).toBe(".amble");
});
