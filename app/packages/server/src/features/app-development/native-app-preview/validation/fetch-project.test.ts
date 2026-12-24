import { mkdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  fetchPinnedProject,
  pinnedFetchCommands,
  type HarnessCommand,
  type HarnessCommandRunner,
} from "./fetch-project.js";
import {
  forbiddenEnvironmentNames,
  harnessChildEnvironment,
  scrubProcessEnvironment,
} from "./harness-env.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const SHA = "d".repeat(40);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function temporaryRoot(): Promise<string> {
  const root = await createTempDir("validation-fetch-", { cleanup: "manual" });
  roots.push(root);
  return root;
}

describe("pinned project fetch", () => {
  it("fetches exactly the pinned commit with hooks, submodules and LFS disabled", () => {
    const commands = pinnedFetchCommands({
      project: { url: "https://github.com/example/app", sha: SHA },
      destination: "/work/clone",
      emptyHooksDirectory: "/work/no-hooks",
    });
    const verbs = new Set(["fetch", "checkout", "init", "rev-parse", "remote"]);
    const verbOf = (command: { args: string[] }) => command.args.find((arg) => verbs.has(arg));
    expect(commands.map(verbOf)).toEqual(["init", "remote", "fetch", "checkout", "rev-parse"]);
    for (const command of commands) {
      expect(command.args).toContain("core.hooksPath=/work/no-hooks");
      expect(command.args).toContain("submodule.recurse=false");
      expect(command.args).not.toContain("--recurse-submodules");
    }
    expect(commands[2].args.slice(-5)).toEqual(["--quiet", "--depth", "1", "origin", SHA]);
  });

  it("refuses a destination outside the throwaway root", async () => {
    const root = await temporaryRoot();
    await expect(
      fetchPinnedProject({
        project: { url: "https://github.com/example/app", sha: SHA },
        root,
        destination: path.join(root, "..", "elsewhere"),
        emptyHooksDirectory: path.join(root, "hooks"),
        run: async () => ({ code: 0, stdout: SHA, stderr: "" }),
      }),
    ).rejects.toThrow("Refusing to clone outside the throwaway root");
  });

  it("fails when the checked-out commit differs from the pin", async () => {
    const root = await temporaryRoot();
    const run: HarnessCommandRunner = async () => ({ code: 0, stdout: "e".repeat(40), stderr: "" });
    await expect(
      fetchPinnedProject({
        project: { url: "https://github.com/example/app", sha: SHA },
        root,
        destination: path.join(root, "clone"),
        emptyHooksDirectory: path.join(root, "hooks"),
        run,
      }),
    ).rejects.toThrow(`does not match pinned ${SHA}`);
  });

  it("reports the failing git step with its stderr and stops", async () => {
    const root = await temporaryRoot();
    const seen: HarnessCommand[] = [];
    const run: HarnessCommandRunner = async (command) => {
      seen.push(command);
      return seen.length === 3
        ? { code: 128, stdout: "", stderr: "fatal: couldn't find remote ref" }
        : { code: 0, stdout: SHA, stderr: "" };
    };
    await expect(
      fetchPinnedProject({
        project: { url: "https://github.com/example/app", sha: SHA },
        root,
        destination: path.join(root, "clone"),
        emptyHooksDirectory: path.join(root, "hooks"),
        run,
      }),
    ).rejects.toThrow("fatal: couldn't find remote ref");
    expect(seen).toHaveLength(3);
  });

  it("refuses to reuse an existing destination", async () => {
    const root = await temporaryRoot();
    await mkdir(path.join(root, "clone"));
    await expect(
      fetchPinnedProject({
        project: { url: "https://github.com/example/app", sha: SHA },
        root,
        destination: path.join(root, "clone"),
        emptyHooksDirectory: path.join(root, "hooks"),
        run: async () => ({ code: 0, stdout: SHA, stderr: "" }),
      }),
    ).rejects.toThrow("Clone destination already exists");
  });

  it("returns the verified head on success", async () => {
    const root = await temporaryRoot();
    const result = await fetchPinnedProject({
      project: { url: "https://github.com/example/app", sha: SHA },
      root,
      destination: path.join(root, "clone"),
      emptyHooksDirectory: path.join(root, "hooks"),
      run: async () => ({ code: 0, stdout: `${SHA}\n`, stderr: "" }),
    });
    expect(result).toEqual({ head: SHA });
  });
});

describe("harness child environment", () => {
  const owner: NodeJS.ProcessEnv = {
    PATH: "/usr/bin",
    JAVA_HOME: "/jdk",
    ANDROID_HOME: "/sdk",
    AMBLE_TOKEN: "a",
    AMBLE_HOME: "b",
    AMBLE_HOME: "c",
    GITHUB_TOKEN: "d",
    AWS_SECRET_ACCESS_KEY: "e",
    ANTHROPIC_API_KEY: "f",
    NPM_TOKEN: "g",
  };

  it("keeps toolchain locations and drops product, cloud and token variables", () => {
    const child = harnessChildEnvironment(owner);
    expect(child.PATH).toBe("/usr/bin");
    expect(child.JAVA_HOME).toBe("/jdk");
    expect(child.ANDROID_HOME).toBe("/sdk");
    expect(forbiddenEnvironmentNames(child)).toEqual([]);
    expect(child.npm_config_ignore_scripts).toBe("true");
    expect(child.GIT_TERMINAL_PROMPT).toBe("0");
  });

  it("scrubs the harness process in place and reports what it removed", () => {
    const environment: NodeJS.ProcessEnv = { ...owner };
    const removed = scrubProcessEnvironment(environment);
    expect(removed.sort()).toEqual(
      [
        "AMBLE_TOKEN",
        "ANTHROPIC_API_KEY",
        "AWS_SECRET_ACCESS_KEY",
        "GITHUB_TOKEN",
        "AMBLE_HOME",
        "NPM_TOKEN",
        "AMBLE_HOME",
      ].sort(),
    );
    expect(Object.keys(environment).sort()).toEqual(["ANDROID_HOME", "JAVA_HOME", "PATH"]);
  });

  it("flags forbidden names so a leak is caught by the harness self-check", () => {
    expect(forbiddenEnvironmentNames({ PATH: "x", MY_API_KEY: "1", AMBLE_X: "1" })).toEqual([
      "MY_API_KEY",
      "AMBLE_X",
    ]);
  });
});
