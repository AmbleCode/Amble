// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createCli, createCliForArgv } from "./cli";
import { createCliParseArgv } from "./run";
import { CLI_NAME } from "./product";
import { runPaseoCli } from "../tests/helpers/test-daemon.js";

const runModuleUrl = new URL("./run.ts", import.meta.url).href;

// Runs the CLI in a child process whose stdout pipe has no reader, as when the
// program that launched it has already closed its end.
async function runCliWithClosedStdout(
  argv: string[],
): Promise<{ code: number | null; stderr: string }> {
  const script = `
    const { runCli } = await import(${JSON.stringify(runModuleUrl)});
    process.exitCode = await runCli(${JSON.stringify(argv)});
    await new Promise((resolve) => setTimeout(resolve, 100));
    process.stderr.write("still running\\n");
  `;
  const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
    cwd: path.dirname(fileURLToPath(import.meta.url)),
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.destroy();
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
  return { code, stderr };
}

describe("runCli", () => {
  beforeAll(async () => {
    // Warm lazy command imports once so per-test timeouts measure parsing, not first-time Vite
    // transform, as the surface tests do.
    await createCli();
  }, 30_000);

  it("prints root help in a pipe without starting setup or connecting", async () => {
    const connect = vi.fn();
    const terminal = vi.fn();
    const cli = (await createCli({ interactive: { connect, terminal } })).exitOverride();
    let output = "";
    cli.configureOutput({
      writeOut: (text) => {
        output += text;
      },
    });
    await cli.parseAsync([], { from: "user" });
    expect(output).toContain("Start here:");
    expect(connect).not.toHaveBeenCalled();
    expect(terminal).not.toHaveBeenCalled();
  });

  it("parses interactive settings and global selectors after the command", async () => {
    const cli = (await createCli()).exitOverride();
    const chat = cli.commands.find((command) => command.name() === "chat")!;
    let received: Record<string, unknown> | undefined;
    chat.action((_prompt, _options, command) => {
      received = command.optsWithGlobals();
    });
    await cli.parseAsync(
      [
        "chat",
        "first task",
        "--provider",
        "codex",
        "--model",
        "model",
        "--workspace",
        "workspace",
        "--host",
        "devbox:6767",
        "--no-color",
      ],
      { from: "user" },
    );
    expect(received).toMatchObject({
      provider: "codex",
      model: "model",
      workspace: "workspace",
      host: "devbox:6767",
      color: false,
    });
  });

  it("queries nested completion offline without interpreting the completed flags", async () => {
    const cli = (await createCli()).exitOverride();
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    try {
      await cli.parseAsync(["completion", "candidates", "--", "workspace", "create", "--iso"], {
        from: "user",
      });
      expect(write).toHaveBeenCalledWith("--isolation\n");
    } finally {
      write.mockRestore();
    }
  });

  it("lets plugin update own --version while preserving global output options", async () => {
    const cli = (await createCliForArgv(["plugin", "update"]))
      .exitOverride()
      .configureOutput({ writeOut: () => {} });
    const update = cli.commands
      .find((command) => command.name() === "plugin")!
      .commands.find((command) => command.name() === "update")!;
    let received: Record<string, unknown> | undefined;
    update.action((_id, options) => {
      received = options;
    });
    await cli.parseAsync(
      ["plugin", "update", "example", "--version", "1.2.0", "--format", "json", "--no-color"],
      { from: "user" },
    );
    expect(received).toMatchObject({ version: "1.2.0" });
    expect(update.optsWithGlobals()).toMatchObject({ format: "json", color: false });
  });

  it("uses the Amble command name when no executable argv is supplied", () => {
    expect(createCliParseArgv({ argv: ["daemon", "status"], cwd: process.cwd() })).toEqual([
      CLI_NAME,
      CLI_NAME,
      "daemon",
      "status",
    ]);
  });

  it("routes an empty invocation to onboard", () => {
    expect(
      createCliParseArgv({
        argv: [],
        cwd: process.cwd(),
        nodeArgv: ["node", "paseo"],
      }),
    ).toEqual(["node", "paseo", "onboard"]);
  });

  it("routes explicit root relay flags to onboard", () => {
    expect(
      createCliParseArgv({
        argv: ["--relay"],
        cwd: process.cwd(),
        nodeArgv: ["node", "paseo"],
      }),
    ).toEqual(["node", "paseo", "onboard", "--relay"]);
    expect(
      createCliParseArgv({
        argv: ["--no-relay"],
        cwd: process.cwd(),
        nodeArgv: ["node", "paseo"],
      }),
    ).toEqual(["node", "paseo", "onboard", "--no-relay"]);
  });

  it("preserves known CLI command argv", () => {
    expect(
      createCliParseArgv({
        argv: ["daemon", "set-password"],
        cwd: process.cwd(),
        nodeArgv: ["node", "paseo"],
      }),
    ).toEqual(["node", "paseo", "daemon", "set-password"]);
  });

  it("preserves the hooks command argv", () => {
    expect(
      createCliParseArgv({
        argv: ["hooks", "claude", "UserPromptSubmit"],
        cwd: process.cwd(),
        nodeArgv: ["node", "paseo"],
      }),
    ).toEqual(["node", "paseo", "hooks", "claude", "UserPromptSubmit"]);
  });

  it("finishes the command quietly when stdout is closed before it writes its output", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "paseo-cli-closed-stdout-"));

    try {
      const result = await runCliWithClosedStdout(["daemon", "status", "--json", "--home", home]);

      expect(result.stderr).toBe("still running\n");
      expect(result.code).toBe(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  }, 30_000);

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
  ])(
    "leaves the working directory alone when the home variable is %s",
    async (_label, blank) => {
      const root = mkdtempSync(path.join(tmpdir(), "amble-cli-blank-home-"));
      const userHome = path.join(root, "user");
      const workingDirectory = path.join(root, "project");
      mkdirSync(userHome);
      mkdirSync(workingDirectory);
      chmodSync(workingDirectory, 0o755);

      try {
        // The client ID is written before the connection attempt, so no daemon is needed.
        // The helper also uses `paseoHome` as the child's HOME.
        const result = await runPaseoCli(
          { paseoHome: userHome, workDir: workingDirectory },
          ["ls", "--host", "127.0.0.1:1"],
          { env: { PASEO_HOME: blank }, timeout: 25_000 },
        );

        expect(existsSync(path.join(userHome, ".amble", "cli-client-id")), result.stderr).toBe(
          true,
        );
        expect(readdirSync(workingDirectory)).toEqual([]);
        if (process.platform !== "win32") {
          expect(statSync(workingDirectory).mode & 0o777).toBe(0o755);
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
    30_000,
  );

  it("classifies existing unknown directories as open-project invocations", () => {
    const root = mkdtempSync(path.join(tmpdir(), "paseo-cli-run-"));
    const project = path.join(root, "repository");
    mkdirSync(project);

    try {
      expect(
        createCliParseArgv({
          argv: ["repository"],
          cwd: root,
          nodeArgv: ["node", "paseo"],
        }),
      ).toEqual({
        kind: "open-project",
        resolvedPath: project,
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
