import { expect, test } from "vitest";
import { inspectLocalModel, type LocalModelEnvironment } from "./inspect.js";

interface FakeOptions {
  versionOk?: boolean;
  listOk?: boolean;
  listOutput?: string;
  brewOk?: boolean;
  hostPlatform?: NodeJS.Platform;
}

function fakeEnv(options: FakeOptions = {}): LocalModelEnvironment {
  return {
    async run(command, args) {
      if (command === "brew") return { ok: options.brewOk ?? false, stdout: "", stderr: "" };
      if (args[0] === "--version")
        return { ok: options.versionOk ?? true, stdout: "1.0", stderr: "" };
      return {
        ok: options.listOk ?? true,
        stdout: options.listOutput ?? "NAME ID SIZE\nllama3 abc 4GB\n",
        stderr: "",
      };
    },
    hostPlatform: options.hostPlatform ?? "linux",
  };
}

test("reports a ready Ollama setup with the agent step left manual", async () => {
  const result = await inspectLocalModel(fakeEnv(), "ollama");
  expect(result.status).toBe("ready");
  expect(result.prerequisites.map((item) => item.status)).toEqual([
    "satisfied",
    "satisfied",
    "satisfied",
    "manual",
  ]);
});

test("does not offer to provision Ollama when it is missing on macOS", async () => {
  const result = await inspectLocalModel(
    fakeEnv({ versionOk: false, brewOk: true, hostPlatform: "darwin" }),
    "ollama",
  );
  const item = result.prerequisites.find((entry) => entry.id === "runner-installed");
  expect(result.status).toBe("blocked");
  expect(item?.install).toBeNull();
  expect(item?.docUrl).toBe("https://ollama.com/download");
});

test("has no one-tap install when no package manager is available", async () => {
  const result = await inspectLocalModel(fakeEnv({ versionOk: false }), "ollama");
  const item = result.prerequisites.find((entry) => entry.id === "runner-installed");
  expect(item?.install).toBeNull();
  expect(item?.docUrl).toContain("ollama.com");
});

test("separates installed from running", async () => {
  const result = await inspectLocalModel(fakeEnv({ listOk: false }), "ollama");
  const installed = result.prerequisites.find((entry) => entry.id === "runner-installed");
  const running = result.prerequisites.find((entry) => entry.id === "runner-running");
  expect(installed?.status).toBe("satisfied");
  expect(running?.status).toBe("missing");
  expect(result.status).toBe("blocked");
});

test("asks for a model when the runner lists none", async () => {
  const result = await inspectLocalModel(fakeEnv({ listOutput: "NAME ID SIZE\n" }), "ollama");
  const item = result.prerequisites.find((entry) => entry.id === "model-available");
  expect(item?.status).toBe("missing");
  expect(result.status).toBe("blocked");
});

test("checks LM Studio through its own CLI", async () => {
  const commands: string[] = [];
  const env: LocalModelEnvironment = {
    async run(command) {
      commands.push(command);
      return { ok: true, stdout: "NAME\nmodel\n", stderr: "" };
    },
    hostPlatform: "linux",
  };
  const result = await inspectLocalModel(env, "lmstudio");
  expect(commands).toContain("lms");
  expect(result.runner).toBe("lmstudio");
});

test("recognizes a running Ollama app even when its CLI is absent from PATH", async () => {
  const env = fakeEnv({ versionOk: false });
  env.probeOllama = async () => ({ models: 1 });
  const result = await inspectLocalModel(env, "ollama");
  expect(result.status).toBe("ready");
  expect(result.prerequisites[0]?.status).toBe("satisfied");
});
