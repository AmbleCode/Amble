import { existsSync } from "node:fs";
import path from "node:path";
import type { ValidationProject } from "../../src/features/app-development/native-app-preview/validation/projects.js";
import type { HarnessCommand } from "../../src/features/app-development/native-app-preview/validation/fetch-project.js";

function nodeTool(name: "npm" | "corepack" | "pnpm"): string {
  const bin = path.dirname(process.execPath);
  // Windows keeps npm beside node.exe; Unix archives keep it under ../lib.
  const beside = path.join(bin, "node_modules");
  const modules = existsSync(beside) ? beside : path.join(bin, "..", "lib", "node_modules");
  if (name === "npm") return path.join(modules, "npm", "bin", "npm-cli.js");
  if (name === "corepack") return path.join(modules, "corepack", "dist", "corepack.js");
  return path.join(modules, "corepack", "dist", "pnpm.js");
}

/**
 * JavaScript dependency installation for projects that need it. Lifecycle scripts are disabled
 * (the child environment sets npm_config_ignore_scripts); installs never run from inside the
 * downloaded tree except yarn, whose current releases have no directory flag.
 */
export function dependencyInstallCommand(input: {
  project: Pick<ValidationProject, "install" | "subdir">;
  cloneRoot: string;
  scratchDirectory: string;
}): HarnessCommand | undefined {
  if (!input.project.install) return undefined;
  const base =
    input.project.install === "yarn-workspace-root"
      ? input.cloneRoot
      : path.join(input.cloneRoot, input.project.subdir);
  if (input.project.install === "yarn-workspace-root" || existsSync(path.join(base, "yarn.lock"))) {
    return {
      command: process.execPath,
      args: [nodeTool("corepack"), "yarn", "install", "--immutable", "--mode=skip-build"],
      cwd: base,
    };
  }
  if (existsSync(path.join(base, "pnpm-lock.yaml"))) {
    return {
      command: process.execPath,
      args: [nodeTool("pnpm"), "install", "--frozen-lockfile", "--ignore-scripts", "--dir", base],
      cwd: input.scratchDirectory,
    };
  }
  const lock = existsSync(path.join(base, "package-lock.json"));
  return {
    command: process.execPath,
    args: [
      nodeTool("npm"),
      lock ? "ci" : "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--prefix",
      base,
    ],
    cwd: input.scratchDirectory,
  };
}
