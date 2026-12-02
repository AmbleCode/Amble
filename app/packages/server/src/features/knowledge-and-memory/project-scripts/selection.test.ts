import { describe, expect, it } from "vitest";
import { selectDefaultProjectScripts, type ProjectScriptEntries } from "./index.js";

const scripts = (...names: string[]): ProjectScriptEntries =>
  Object.fromEntries(names.map((name) => [name, { command: `npm run ${name}` }]));

describe("initial script selection", () => {
  it("keeps small catalogs intact, including unusual names", () => {
    const entries = scripts("custom-a", "custom-b", "custom-c", "custom-d", "custom-e");
    expect(selectDefaultProjectScripts(entries)).toEqual(entries);
  });

  it("chooses root conventions ahead of alphabetic maintenance and nested tasks", () => {
    const entries = scripts(
      "audit",
      "deploy",
      "apps/web:dev",
      "apps/web:test",
      "pretest",
      "format:fix",
      "build",
      "dev",
      "test",
      "lint",
      "typecheck",
    );
    expect(Object.keys(selectDefaultProjectScripts(entries))).toEqual([
      "dev",
      "build",
      "test",
      "lint",
      "typecheck",
    ]);
    expect(Object.keys(entries)).toHaveLength(11);
  });

  it("retains a recognized root preview without letting nested previews fill the menu", () => {
    const entries = scripts("dev", "build", "test", "lint", "typecheck", "publish");
    entries.preview = { command: "npm run dev", type: "service", port: 3000 };
    for (let n = 0; n < 7; n++)
      entries[`apps/web-${n}:preview`] = { command: "npm run dev", type: "service" };
    expect(Object.keys(selectDefaultProjectScripts(entries))).toEqual([
      "preview",
      "dev",
      "build",
      "test",
      "lint",
    ]);
  });

  it("recognizes task runners, scoped tasks and nested packages as fallbacks", () => {
    const entries = scripts(
      "make:dev",
      "task:test",
      "deno:lint",
      "apps/web:build",
      "test:unit",
      "audit",
      "publish",
      "postinstall",
    );
    expect(Object.keys(selectDefaultProjectScripts(entries))).toEqual([
      "make:dev",
      "task:test",
      "deno:lint",
      "test:unit",
      "apps/web:build",
    ]);
  });

  it("does not fill unused slots with unrelated commands", () => {
    expect(
      selectDefaultProjectScripts(scripts("dev", "audit", "publish", "deploy", "release", "clean")),
    ).toEqual(scripts("dev"));
  });

  it("recognizes launch files and native runtime conventions", () => {
    expect(
      Object.keys(
        selectDefaultProjectScripts(
          scripts(
            "scripts/dev.sh",
            "start.ps1",
            "go:run",
            "cargo:run",
            "django:run",
            "audit",
            "publish",
          ),
        ),
      ),
    ).toEqual(["scripts/dev.sh", "start.ps1", "cargo:run", "django:run", "go:run"]);
  });
});
