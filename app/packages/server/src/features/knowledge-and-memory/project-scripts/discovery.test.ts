import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { discoverProjectScripts } from "./index.js";
import {
  getScriptConfigs,
  getWorktreeSetupCommands,
  readAmbleConfig,
  readWorkspaceScriptConfig,
} from "../../../utils/worktree.js";
import { MAX_SCRIPT_METADATA_BYTES } from "./metadata.js";
import { readBoundedExplorerFileSync } from "../../../server/file-explorer/service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { createTestProjectConfigStore } from "../../../test-utils/project-config-store.js";

const roots: string[] = [];
function project(files: Record<string, string>): string {
  const root = realpathSync(createTempDirSync("amble-project-scripts-", { cleanup: "manual" }));
  roots.push(root);
  for (const [name, contents] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), contents);
  }
  return root;
}
const pkg = (value: unknown) => JSON.stringify(value);
const setupOptions = (repoRoot: string) => ({
  repoRoot,
  projectConfigStore: createTestProjectConfigStore(),
});
afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

describe("project script discovery", () => {
  it("limits live defaults while preserving every explicit saved choice and raw config", async () => {
    const saved = JSON.stringify({
      scripts: { dev: {}, special: { command: "custom" }, deploy: { command: "saved-deploy" } },
    });
    const root = project({
      "package.json": pkg({
        scripts: Object.fromEntries(
          ["dev", "build", "test", "lint", "typecheck", "deploy", "audit"].map((name) => [
            name,
            "echo task",
          ]),
        ),
      }),
      "amble.json": saved,
    });
    const config = await readWorkspaceScriptConfig(root);
    expect(config.ok && config.config?.scripts).toEqual({
      dev: {},
      build: { command: "npm run build" },
      test: { command: "npm run test" },
      lint: { command: "npm run lint" },
      typecheck: { command: "npm run typecheck" },
      special: { command: "custom" },
      deploy: { command: "saved-deploy" },
    });
    expect(Object.keys(discoverProjectScripts(root))).toHaveLength(7);
    expect(readFileSync(path.join(root, "amble.json"), "utf8")).toBe(saved);
  });
  it.each(["npm", "pnpm", "yarn", "bun"])(
    "links every declared package script with %s, without copying its body",
    async (runner) => {
      const root = project({
        "package.json": pkg({
          packageManager: `${runner}@10.0.0`,
          scripts: { dev: "custom-server", build: "compile", lint: "check", empty: " " },
        }),
      });
      expect(discoverProjectScripts(root)).toEqual({
        dev: { command: `${runner} run dev` },
        build: { command: `${runner} run build` },
        lint: { command: `${runner} run lint` },
      });
      expect(await readAmbleConfig(root)).toEqual({ ok: true, config: null });
    },
  );

  it("recognizes large and binary lockfiles by presence", () => {
    const root = project({
      "package.json": pkg({ scripts: { start: "custom" } }),
      "yarn.lock": "x".repeat(MAX_SCRIPT_METADATA_BYTES + 1),
    });
    expect(discoverProjectScripts(root).start?.command).toBe("yarn run start");
    writeFileSync(path.join(root, "bun.lockb"), Buffer.from([0xff, 0xfe]));
    rmSync(path.join(root, "yarn.lock"));
    expect(discoverProjectScripts(root).start?.command).toBe("bun run start");
  });

  it("uses the existing readiness gate for a preview and preserves the project's own preview command", () => {
    const root = project({
      "package.json": pkg({
        packageManager: "pnpm@10",
        dependencies: { vite: "7" },
        scripts: { dev: "vite", preview: "vite preview", test: "vitest" },
      }),
    });
    const scripts = discoverProjectScripts(root);
    expect(scripts.dev).toEqual({ command: "pnpm run dev" });
    expect(scripts.preview).toEqual({ command: "pnpm run preview" });
    expect(scripts["amble-preview"]).toEqual({
      type: "service",
      command: "pnpm run dev --host 127.0.0.1 --port 5173 --strictPort",
      port: 5173,
    });
  });

  it("keeps custom or blocked web commands as ordinary scripts", () => {
    const root = project({
      "package.json": pkg({
        dependencies: { vite: "7" },
        scripts: { dev: "vite --host 192.168.1.4", start: "some-custom-wrapper" },
      }),
    });
    expect(discoverProjectScripts(root)).toEqual({
      dev: { command: "npm run dev" },
      start: { command: "npm run start" },
    });
  });

  it("preserves saved overrides, disabled entries, preview choice and hooks byte for byte", async () => {
    const saved = pkg({
      scripts: {
        dev: { command: "my-dev" },
        test: {},
        web: { type: "service", command: "my-web", port: 1234 },
      },
      worktree: { setup: "explicit-only" },
    });
    const root = project({
      "amble.json": saved,
      "package.json": pkg({
        dependencies: { vite: "7" },
        scripts: { dev: "vite", test: "test-tool", build: "build-tool" },
      }),
    });
    const result = await readWorkspaceScriptConfig(root);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...getScriptConfigs(result.config).keys()].sort()).toEqual(["build", "dev", "web"]);
    expect(result.config?.scripts?.dev?.command).toBe("my-dev");
    expect(await getWorktreeSetupCommands(setupOptions(root))).toEqual(["explicit-only"]);
    expect(readFileSync(path.join(root, "amble.json"), "utf8")).toBe(saved);
  });

  it("does not replace malformed explicit config with discovered defaults", async () => {
    const root = project({
      "amble.json": "{",
      "package.json": pkg({ scripts: { start: "custom" } }),
    });
    expect((await readWorkspaceScriptConfig(root)).ok).toBe(false);
  });

  it("reflects additions/removals at the next read and keeps edits separate from defaults", async () => {
    const root = project({ "package.json": pkg({ scripts: { start: "old" } }) });
    expect(discoverProjectScripts(root).start).toBeDefined();
    writeFileSync(path.join(root, "package.json"), pkg({ scripts: { dev: "new" } }));
    expect(discoverProjectScripts(root)).toEqual({ dev: { command: "npm run dev" } });
    expect(await getWorktreeSetupCommands(setupOptions(root))).toEqual([]);
  });

  it("links declared nested workspace scripts in their own directories with inherited package manager", () => {
    const root = project({
      "package.json": pkg({ packageManager: "pnpm@10", scripts: { dev: "turbo dev" } }),
      "pnpm-workspace.yaml": "packages:\n  - apps/*\n  - packages/**\n  - '!apps/excluded'\n",
      "apps/web/package.json": pkg({ dependencies: { vite: "7" }, scripts: { dev: "vite" } }),
      "apps/my api/package.json": pkg({ scripts: { start: "api" } }),
      "apps/excluded/package.json": pkg({ scripts: { dev: "excluded" } }),
      "packages/group/utils/package.json": pkg({ scripts: { test: "tests" } }),
      "examples/demo/package.json": pkg({ scripts: { dev: "example" } }),
      "node_modules/danger/package.json": pkg({ scripts: { dev: "dependency" } }),
    });
    const scripts = discoverProjectScripts(root);
    expect(scripts["apps/web:dev"]).toEqual({ command: 'pnpm --dir "apps/web" run dev' });
    expect(scripts["apps/web:preview"]).toEqual({
      type: "service",
      command: `pnpm --dir "apps/web" run dev --host 127.0.0.1 --port ${process.platform === "win32" ? "%AMBLE_PORT%" : "$AMBLE_PORT"} --strictPort`,
    });
    expect(scripts["apps/my api:start"]).toEqual({ command: 'pnpm --dir "apps/my api" run start' });
    expect(scripts["packages/group/utils:test"]).toEqual({
      command: 'pnpm --dir "packages/group/utils" run test',
    });
    expect(Object.keys(scripts).some((name) => /excluded|examples|node_modules/.test(name))).toBe(
      false,
    );
  });

  it("supports npm workspace objects and child package-manager declarations", () => {
    const root = project({
      "package.json": pkg({ workspaces: { packages: ["apps/*"] } }),
      "apps/site/package.json": pkg({ packageManager: "bun@1", scripts: { dev: "custom" } }),
    });
    expect(discoverProjectScripts(root)).toEqual({
      "apps/site:dev": { command: 'bun --cwd "apps/site" run dev' },
    });
  });

  it("keeps multiple nested framework previews on independently allocated ports", () => {
    const root = project({
      "package.json": pkg({ workspaces: ["apps/*"] }),
      "apps/first/package.json": pkg({ dependencies: { vite: "7" }, scripts: { dev: "vite" } }),
      "apps/second/package.json": pkg({ dependencies: { vite: "7" }, scripts: { dev: "vite" } }),
    });
    const scripts = discoverProjectScripts(root, { platform: "win32" });
    for (const name of ["apps/first:preview", "apps/second:preview"]) {
      expect(scripts[name]).toEqual({
        type: "service",
        command: `npm --prefix "${name.split(":")[0]}" run dev -- --host 127.0.0.1 --port %AMBLE_PORT% --strictPort`,
      });
    }
  });

  it("does not overwrite project scripts that also use Amble's inferred preview name", () => {
    const root = project({
      "package.json": pkg({
        dependencies: { vite: "7" },
        scripts: { dev: "vite", preview: "vite preview", "amble-preview": "custom-preview" },
      }),
    });
    const scripts = discoverProjectScripts(root);
    expect(scripts.preview).toEqual({ command: "npm run preview" });
    expect(scripts["amble-preview"]).toEqual({ command: "npm run amble-preview" });
    expect(scripts["amble-preview-2"]).toMatchObject({ type: "service", port: 5173 });
  });

  it("discovers task runners statically while omitting private, parameterized and incompatible tasks", () => {
    const root = project({
      Makefile:
        ".PHONY: dev test\ndev test: setup\n\techo run\nFILES := value\n%.o: %.c\ninclude secret.mk\n",
      justfile:
        "dev:\n  echo dev\n[private]\nhidden:\n  echo hidden\n_private:\n  echo private\nargs target:\n  echo target\n",
      "Taskfile.yml":
        "version: '3'\ntasks:\n  dev:\n    cmds: [npm run dev]\n  private:\n    internal: true\n    cmds: [secret]\n  needs-input:\n    requires: {vars: [INPUT]}\n    cmds: [run]\n  linux:\n    platforms: [linux]\n    cmds: [run]\n",
      "deno.jsonc":
        '{ // comment\n "tasks": {"dev": "deno run https://example.com/main.ts", "build": {"command": "build"},},}',
      "composer.json": pkg({ scripts: { serve: "php artisan serve", test: ["phpunit"] } }),
      "Procfile.dev": "web: bundle exec rails server\nworker: bundle exec jobs\n",
      Procfile: "web: production-only\n",
    });
    expect(discoverProjectScripts(root, { platform: "win32" })).toEqual({
      "make:dev": { command: "make -f Makefile -- dev" },
      "make:test": { command: "make -f Makefile -- test" },
      "just:dev": { command: "just --justfile justfile dev" },
      "task:dev": { command: "task --taskfile Taskfile.yml dev" },
      "deno:dev": { command: "deno task --config deno.jsonc dev" },
      "deno:build": { command: "deno task --config deno.jsonc build" },
      "composer:serve": { command: "composer --no-interaction run-script serve" },
      "composer:test": { command: "composer --no-interaction run-script test" },
      "procfile:web": { command: "bundle exec rails server" },
      "procfile:worker": { command: "bundle exec jobs" },
    });
  });

  it("links conventional launch files and manifest-backed runtime defaults", () => {
    const root = project({
      "scripts/dev.sh": "exit 1",
      "start.ps1": "exit 1",
      "bin/dev": "#!/usr/bin/env ruby\nexit 1",
      "run.cmd": "exit 1",
      "manage.py": "raise Exception()",
      "go.mod": "module demo",
      "main.go": "package main",
      "Cargo.toml": "[package]\nname='app'",
      "src/main.rs": "fn main() {}",
      "compose.yaml": "services:\n  web:\n    image: example",
    });
    const scripts = discoverProjectScripts(root, { platform: "win32" });
    expect(scripts["scripts/dev.sh"]).toEqual({ command: 'bash "scripts/dev.sh"' });
    expect(scripts["bin/dev"]).toEqual({ command: 'ruby "bin/dev"' });
    expect(scripts["start.ps1"]).toEqual({ command: 'powershell -NoProfile -File "start.ps1"' });
    expect(scripts["run.cmd"]).toEqual({ command: '"run.cmd"' });
    expect(scripts["go:run"]).toEqual({ command: "go run ." });
    expect(scripts["cargo:run"]).toEqual({ command: "cargo run" });
    expect(scripts["compose:up"]).toEqual({ command: "docker compose -f compose.yaml up" });
    expect(Object.values(scripts).every((s) => s.type !== "service")).toBe(true);
    expect(discoverProjectScripts(root, { platform: "linux" })["run.cmd"]).toBeUndefined();
  });

  it("does not evaluate executable configs or expand includes", () => {
    const root = project({
      "vite.config.js": 'throw new Error("must never execute");',
      Makefile: "include $(shell touch injected)\ndev:\n\techo run\n",
      "Taskfile.yml":
        "version: '3'\nincludes:\n  external: https://invalid.example/task.yml\ntasks:\n  start: echo start",
    });
    expect(discoverProjectScripts(root)).toHaveProperty("make:dev");
    expect(readFileSync(path.join(root, "vite.config.js"), "utf8")).toContain("must never execute");
  });

  it("skips malformed/oversized optional metadata and unsafe script names without hiding other tasks", () => {
    const root = project({
      "package.json": pkg({
        scripts: { "dev;whoami": "x", "bad\nname": "x", "--help": "x", valid: "okay" },
      }),
      "deno.json": "{",
      "Taskfile.yml": "tasks: [broken",
      Makefile: "x".repeat(MAX_SCRIPT_METADATA_BYTES + 1),
    });
    expect(discoverProjectScripts(root)).toEqual({ valid: { command: "npm run valid" } });
    expect(() =>
      readBoundedExplorerFileSync({ root, relativePath: "Makefile" }, MAX_SCRIPT_METADATA_BYTES),
    ).toThrow("FILE_READ_LIMIT_EXCEEDED");
  });

  it("denies traversal and external directory junctions before metadata reads", () => {
    const outside = project({ "package.json": pkg({ scripts: { danger: "outside" } }) });
    const root = project({ "package.json": pkg({ workspaces: ["apps/*", "../../*"] }) });
    mkdirSync(path.join(root, "apps"));
    symlinkSync(
      outside,
      path.join(root, "apps", "outside"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(discoverProjectScripts(root)).toEqual({});
    expect(() =>
      readBoundedExplorerFileSync({ root, relativePath: "apps/outside/package.json" }, 1024),
    ).toThrow("outside of workspace");
    expect(() =>
      readBoundedExplorerFileSync({ root, relativePath: "../../package.json" }, 1024),
    ).toThrow("outside of workspace");
  });
});
