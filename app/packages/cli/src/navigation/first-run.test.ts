import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCli } from "../cli.js";
import { createCliParseArgv } from "../run.js";

const mocks = vi.hoisted(() => ({
  onboard: vi.fn(async (_options: unknown) => {}),
  home: vi.fn(async (..._args: unknown[]) => {}),
}));
vi.mock("../commands/onboard.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../commands/onboard.js")>()),
  runOnboard: mocks.onboard,
}));
vi.mock("../interactive/session.js", () => ({ runInteractive: mocks.home }));

const streams = [process.stdin, process.stdout];
const originalTty = streams.map((stream) => Object.getOwnPropertyDescriptor(stream, "isTTY"));

function setTerminal(isTTY: boolean): void {
  for (const stream of streams) {
    Object.defineProperty(stream, "isTTY", { value: isTTY, configurable: true });
  }
}

async function runBare(argv: string[]): Promise<string> {
  const cli = (await createCli()).exitOverride();
  let output = "";
  cli.configureOutput({
    writeOut: (text) => {
      output += text;
    },
  });
  await cli.parseAsync(argv, { from: "user" });
  return output;
}

describe("amble with no command", { timeout: 60_000 }, () => {
  let home: string;

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), "amble-first-run-"));
    vi.stubEnv("PASEO_HOME", home);
    vi.stubEnv("PASEO_HOST", "");
    mocks.onboard.mockClear();
    mocks.home.mockClear();
    setTerminal(true);
  });

  afterEach(async () => {
    streams.forEach((stream, index) => {
      const descriptor = originalTty[index];
      if (descriptor) Object.defineProperty(stream, "isTTY", descriptor);
      else Reflect.deleteProperty(stream, "isTTY");
    });
    vi.unstubAllEnvs();
    await rm(home, { recursive: true, force: true });
  });

  it("sets up a home that has never been set up", async () => {
    await runBare([]);
    expect(mocks.onboard).toHaveBeenCalledWith({
      daemonTarget: { kind: "instance", home },
      voice: "ask",
    });
    expect(mocks.home).not.toHaveBeenCalled();
  });

  it("opens the home view once set up, whether or not the daemon runs", async () => {
    await writeFile(path.join(home, "config.json"), "{}\n");
    await runBare([]);
    expect(mocks.onboard).not.toHaveBeenCalled();
    expect(mocks.home).toHaveBeenCalledOnce();
  });

  it("prints help in a pipe without setting up", async () => {
    setTerminal(false);
    expect(await runBare([])).toContain("Start here:");
    expect(mocks.onboard).not.toHaveBeenCalled();
    expect(mocks.home).not.toHaveBeenCalled();
  });

  it("never sets up this computer for a remote --host", async () => {
    await runBare(["--host", "devbox:6767"]);
    expect(mocks.onboard).not.toHaveBeenCalled();
    expect(mocks.home).toHaveBeenCalledOnce();
  });

  it("never sets up this computer when the environment names a remote host", async () => {
    vi.stubEnv("PASEO_HOME", "");
    vi.stubEnv("PASEO_HOST", "devbox:6767");
    await runBare([]);
    expect(mocks.onboard).not.toHaveBeenCalled();
    expect(mocks.home).toHaveBeenCalledOnce();
  });

  it("keeps the root relay flags and the onboard command going to setup", () => {
    const parse = (argv: string[]) =>
      createCliParseArgv({ argv, cwd: home, nodeArgv: ["node", "amble"] });
    expect(parse(["--relay"])).toEqual(["node", "amble", "onboard", "--relay"]);
    expect(parse(["--no-relay"])).toEqual(["node", "amble", "onboard", "--no-relay"]);
    expect(parse(["onboard"])).toEqual(["node", "amble", "onboard"]);
  });
});
