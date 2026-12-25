import { Argument, Command, Option } from "commander";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createCli } from "../../cli.js";
import {
  createDescribeCommand,
  describeCommand,
  setCommandOutputMetadata,
  type DescribedCommand,
} from "./index.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Warm the command registry once at import time. The first full build imports every
// command module, and that cold import can exceed a single test's default budget.
await createCli();

/** Run the real CLI through describe and capture both streams. */
async function runDescribe(argv: readonly string[]) {
  const root = (await createCli()).exitOverride();
  let stdout = "";
  let stderr = "";
  const describeNode = root.commands.find((command) => command.name() === "describe")!;
  describeNode.exitOverride();
  // Commander shares one output configuration by reference with its subcommands.
  describeNode.configureOutput({
    writeOut: (value) => {
      stdout += value;
    },
    writeErr: (value) => {
      stderr += value;
    },
  });
  const failure = await root
    .parseAsync(["describe", ...argv], { from: "user" })
    .then(() => null)
    .catch((error: unknown) => error);
  return { stdout, stderr, failure };
}

describe("offline command discovery", () => {
  test("reads arguments, choices, aliases and defaults from Commander without executing", () => {
    const action = vi.fn();
    const root = new Command("fixture").option("--global <value>", "Global option", "static");
    const child = root
      .command("group")
      .alias("g")
      .command("pick")
      .alias("p")
      .addArgument(new Argument("[target...]", "Targets").choices(["one", "two"]).default(["one"]))
      .addOption(new Option("--mode <mode>", "Selection mode").choices(["a", "b"]).default("a"))
      .requiredOption("--token <token>", "Token")
      .option("--no-cache", "Disable cache")
      .action(action);
    setCommandOutputMetadata(child, { kind: "single", description: "Selection", fields: ["id"] });

    const result = describeCommand(root, ["g", "p"]);

    expect(result.path).toEqual(["group", "pick"]);
    expect(result.name).toEqual("pick");
    expect(result.aliases).toEqual(["p"]);
    expect(result.arguments).toEqual([
      {
        name: "target",
        syntax: "[target...]",
        description: "Targets",
        required: false,
        variadic: true,
        choices: ["one", "two"],
        default: ["one"],
      },
    ]);
    expect(result.options).toEqual([
      {
        flags: "--mode <mode>",
        description: "Selection mode",
        mandatory: false,
        value: "required",
        variadic: false,
        negated: false,
        choices: ["a", "b"],
        default: "a",
      },
      {
        flags: "--token <token>",
        description: "Token",
        mandatory: true,
        value: "required",
        variadic: false,
        negated: false,
        choices: [],
      },
      {
        flags: "--no-cache",
        description: "Disable cache",
        mandatory: false,
        value: "none",
        variadic: false,
        negated: true,
        choices: [],
      },
    ]);
    expect(result.inheritedOptions).toEqual([
      {
        flags: "--global <value>",
        description: "Global option",
        mandatory: false,
        value: "required",
        variadic: false,
        negated: false,
        choices: [],
        default: "static",
      },
    ]);
    expect(result.output).toEqual({ kind: "single", description: "Selection", fields: ["id"] });
    expect(result.commands).toEqual([]);
    expect(action).not.toHaveBeenCalled();
  });

  test("does not hand live Commander arrays to callers", () => {
    const root = new Command("fixture");
    root
      .command("pick")
      .alias("p")
      .addOption(new Option("--mode <mode>", "Mode").choices(["a", "b"]));
    const first = describeCommand(root, ["pick"]);
    first.options[0]!.choices.length = 0;
    first.options[0]!.flags = "--mutated";
    first.aliases.length = 0;

    const second = describeCommand(root, ["p"]);
    expect(second.options[0]).toMatchObject({ flags: "--mode <mode>", choices: ["a", "b"] });
    expect(second.aliases).toEqual(["p"]);
  });

  test("summaries by default and complete nodes with --all, in registration order", async () => {
    const root = await createCli();
    const preview = root.commands.find((command) => command.name() === "preview")!;

    const shallow = describeCommand(root, []);
    expect(shallow.path).toEqual([]);
    expect(shallow.commands.map((command) => command.name)).toEqual(
      root.commands.map((command) => command.name()),
    );
    expect(Object.keys(shallow.commands[0]!)).toEqual(["name", "aliases", "description"]);

    const deep = describeCommand(root, [], true);
    expect(Object.keys(deep.commands[0]!)).toEqual([
      "path",
      "name",
      "aliases",
      "description",
      "arguments",
      "options",
      "inheritedOptions",
      "output",
      "commands",
    ]);

    const describedPreview = deep.commands.find(
      (command): command is DescribedCommand => command.name === "preview",
    )!;
    expect(describedPreview.path).toEqual(["preview"]);
    expect(describedPreview.commands.map((command) => command.name)).toEqual(
      preview.commands.map((command) => command.name()),
    );
    expect(Object.keys(describedPreview.commands[0]!)).toContain("options");
  });

  test("reports real arguments, choices and defaults from the registered tree", async () => {
    const root = await createCli();
    expect(
      describeCommand(root, ["clone"]).options.find(
        (option) => option.flags === "--protocol <protocol>",
      )?.choices,
    ).toEqual(["https", "ssh"]);
    expect(describeCommand(root, ["preview", "plan"]).arguments[0]?.default).toBe(".");
    expect(describeCommand(root, ["clone"]).arguments[0]?.syntax).toBe("<repo>");
    // Hidden compatibility aliases stay discoverable rather than becoming a secret surface.
    expect(describeCommand(root, ["worktree"]).name).toEqual("worktree");
  });

  test("carries output metadata only where registration declared it", async () => {
    const root = await createCli();
    expect(describeCommand(root, ["describe"]).output?.kind).toEqual("single");
    expect(describeCommand(root, ["describe"]).output?.fields).toContain("inheritedOptions");
    expect(describeCommand(root, ["clone"]).output).toBeNull();
  });

  test("every alias in the real tree resolves to its canonical path", async () => {
    const root = await createCli();
    let checked = 0;
    const visit = (command: Command, path: string[]) => {
      for (const child of command.commands) {
        for (const alias of child.aliases()) {
          expect(describeCommand(root, [...path, alias]).path).toEqual([...path, child.name()]);
          checked++;
        }
        visit(child, [...path, child.name()]);
      }
    };
    visit(root, []);
    expect(checked).toBeGreaterThan(0);
  });

  test("the tree is a pure function of registration", async () => {
    expect(JSON.stringify(describeCommand(await createCli(), [], true))).toEqual(
      JSON.stringify(describeCommand(await createCli(), [], true)),
    );
  });

  test("omitting the path describes the CLI root", async () => {
    const { stdout, failure } = await runDescribe(["--json"]);
    expect(failure).toBeNull();
    const described = JSON.parse(stdout) as DescribedCommand;
    expect(described.path).toEqual([]);
    expect(described.commands).toHaveLength((await createCli()).commands.length);
  });

  test("--all expands descendants through the CLI", async () => {
    const { stdout, failure } = await runDescribe(["preview", "--all", "--json"]);
    expect(failure).toBeNull();
    const described = JSON.parse(stdout) as DescribedCommand;
    expect(described.path).toEqual(["preview"]);
    for (const child of described.commands) expect(Object.keys(child)).toContain("options");
  });

  test("--format json agrees with --json on either side of the command", async () => {
    const root = (await createCli()).exitOverride();
    let captured = "";
    root.commands
      .find((command) => command.name() === "describe")!
      .configureOutput({ writeOut: (value) => (captured += value) });

    for (const argv of [
      ["describe", "--format", "json", "preview"],
      ["describe", "preview", "--format", "json"],
    ]) {
      captured = "";
      await root.parseAsync(argv, { from: "user" });
      expect((JSON.parse(captured) as DescribedCommand).path).toEqual(["preview"]);
    }

    captured = "";
    await root.parseAsync(["--format", "json", "describe", "preview"], { from: "user" });
    expect((JSON.parse(captured) as DescribedCommand).path).toEqual(["preview"]);
  });

  test("human output stays readable without --json", async () => {
    const { stdout, failure } = await runDescribe(["preview", "plan"]);
    expect(failure).toBeNull();
    expect(stdout).toContain("\n  ");
    expect((JSON.parse(stdout) as DescribedCommand).path).toEqual(["preview", "plan"]);
  });

  test("stays offline: no network, no daemon target resolution, no env or parsed values", async () => {
    const fetch = vi.fn(() => {
      throw new Error("Network is forbidden");
    });
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("AMBLE_GITHUB_TOKEN", "discovery-secret-sentinel");
    // A home and a host together make utils/daemon-target reject the invocation, so a successful
    // describe proves it never resolved a daemon target.
    vi.stubEnv("AMBLE_HOME", "C:\\discovery-home-sentinel");
    vi.stubEnv("AMBLE_HOST", "discovery-host-sentinel:6767");

    const { stdout, failure } = await runDescribe([
      "preview",
      "plan",
      "--json",
      "--host",
      "explicit-sentinel",
    ]);

    expect(failure).toBeNull();
    expect((JSON.parse(stdout) as DescribedCommand).path).toEqual(["preview", "plan"]);
    for (const secret of [
      "discovery-secret-sentinel",
      "discovery-home-sentinel",
      "discovery-host-sentinel",
      "explicit-sentinel",
    ])
      expect(stdout).not.toContain(secret);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("unknown paths fail with a diagnostic code and no success output", async () => {
    const root = new Command("fixture").exitOverride();
    const command = createDescribeCommand(root).exitOverride();
    root.addCommand(command);
    let stdout = "";
    let stderr = "";
    command.configureOutput({
      writeOut: (value) => {
        stdout += value;
      },
      writeErr: (value) => {
        stderr += value;
      },
    });

    await expect(
      root.parseAsync(["describe", "missing", "--json"], { from: "user" }),
    ).rejects.toMatchObject({ code: "UNKNOWN_COMMAND_PATH", exitCode: 1 });
    expect(stdout).toBe("");
    expect(stderr).toContain("UNKNOWN_COMMAND_PATH");

    await expect(
      root.parseAsync(["describe", "missing", "--all"], { from: "user" }),
    ).rejects.toMatchObject({ code: "UNKNOWN_COMMAND_PATH", exitCode: 1 });
  });

  test("an unsupported --format is rejected unless --json overrides it", async () => {
    const { stdout, stderr, failure } = await runDescribe(["preview", "--format", "nope"]);
    expect(failure).toMatchObject({ code: "INVALID_FORMAT", exitCode: 1 });
    expect(stdout).toBe("");
    expect(stderr).toContain("Supported formats: table, json, yaml");

    const reported = await runDescribe(["preview", "--format", "nope", "--json"]);
    expect(reported.failure).toBeNull();
    expect(reported.stderr).toBe("");
    expect((JSON.parse(reported.stdout) as DescribedCommand).path).toEqual(["preview"]);
  });
});
