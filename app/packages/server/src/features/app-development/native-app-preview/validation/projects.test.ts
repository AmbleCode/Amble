import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseManifest, selectProjects } from "./projects.js";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("validation project manifest", () => {
  it("pins every committed project to a full commit, a permissive licence and a reason", async () => {
    const manifest = parseManifest(await readFile(path.join(here, "projects.json"), "utf8"));
    expect(manifest.projects.length).toBeGreaterThanOrEqual(8);
    expect(manifest.projects.length).toBeLessThanOrEqual(12);
    for (const project of manifest.projects) {
      expect(project.sha).toMatch(/^[0-9a-f]{40}$/u);
      expect(project.url.startsWith("https://github.com/")).toBe(true);
    }
    expect(manifest.skipped.every((entry) => entry.reason.length > 10)).toBe(true);
  });

  it("covers every project category the validation plan names", async () => {
    const manifest = parseManifest(await readFile(path.join(here, "projects.json"), "utf8"));
    const categories = new Set(manifest.projects.flatMap((project) => project.categories));
    for (const required of [
      "expo-managed",
      "react-native-bare",
      "swift-xcodeproj",
      "swift-xcworkspace",
      "cocoapods",
      "multiple-shared-schemes",
      "swiftui",
      "kotlin",
      "android-multi-module",
      "flutter",
      "monorepo",
    ]) {
      expect(categories.has(required), required).toBe(true);
    }
  });

  it("rejects a project whose subdirectory escapes the clone", () => {
    const text = JSON.stringify({
      schemaVersion: 1,
      verifiedAt: "2026-12-06",
      projects: [
        {
          id: "bad-escape",
          name: "Bad",
          url: "https://github.com/example/bad",
          sha: "b".repeat(40),
          license: "MIT",
          subdir: "../outside",
          platforms: ["android"],
          categories: ["x"],
          why: "Escapes the clone on purpose.",
        },
      ],
      skipped: [],
    });
    expect(() => parseManifest(text)).toThrow(/subdir must stay inside the clone/u);
  });

  it("rejects a licence outside the permissive allowlist and duplicate ids", () => {
    const base = {
      name: "X",
      url: "https://github.com/example/x",
      sha: "c".repeat(40),
      subdir: ".",
      platforms: ["ios"],
      categories: ["x"],
      why: "A reason that is long enough.",
    };
    expect(() =>
      parseManifest(
        JSON.stringify({
          schemaVersion: 1,
          verifiedAt: "x",
          projects: [{ ...base, id: "one-aa", license: "GPL-3.0" }],
          skipped: [],
        }),
      ),
    ).toThrow();
    expect(() =>
      parseManifest(
        JSON.stringify({
          schemaVersion: 1,
          verifiedAt: "x",
          projects: [
            { ...base, id: "dup-aa", license: "MIT" },
            { ...base, id: "dup-aa", license: "MIT" },
          ],
          skipped: [],
        }),
      ),
    ).toThrow(/duplicate project id dup-aa/u);
  });

  it("selects by platform and id and names an unknown id", async () => {
    const manifest = parseManifest(await readFile(path.join(here, "projects.json"), "utf8"));
    const android = selectProjects(manifest, { platform: "android" });
    expect(android.every((project) => project.platforms.includes("android"))).toBe(true);
    const first = manifest.projects[0]!.id;
    expect(selectProjects(manifest, { ids: [first] }).map((p) => p.id)).toEqual([first]);
    expect(() => selectProjects(manifest, { ids: ["nope"] })).toThrow("Unknown project id: nope");
  });
});
