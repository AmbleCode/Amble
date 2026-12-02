import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, basename, join, resolve } from "node:path";
import { expect, test } from "vitest";
import { resolveWebToolLaunch } from "./web-tool-launch.js";

test.skipIf(process.platform === "win32")(
  "provider tool paths exclude project-relative executable lookup",
  () => {
    const result = resolveWebToolLaunch("vercel", {
      PATH: [".", "relative", "/usr/bin"].join(delimiter),
    });
    expect(result.env.PATH).toBe("/usr/bin");
    expect(result.command).toBe("vercel");
  },
);

test.skipIf(process.platform !== "win32")(
  "Windows lookup ignores a project-local provider executable",
  () => {
    const root = mkdtempSync(join(tmpdir(), "amble-web-tool-test-"));
    const originalCwd = process.cwd();
    try {
      const official = join(root, "official");
      const project = join(root, "project");
      mkdirSync(official);
      mkdirSync(project);
      writeFileSync(join(official, "railway.exe"), "");
      writeFileSync(join(project, "railway.exe"), "");
      process.chdir(project);
      const result = resolveWebToolLaunch("railway", { PATH: `.;${official}`, PATHEXT: ".EXE" });
      expect(result.command).toBe(join(official, "railway.EXE"));
      expect(result.env.PATH).toBe(official);
    } finally {
      process.chdir(originalCwd);
      expect(dirname(resolve(root))).toBe(resolve(tmpdir()));
      expect(basename(root).startsWith("amble-web-tool-test-")).toBe(true);
      rmSync(root, { recursive: true, force: true });
    }
  },
);
