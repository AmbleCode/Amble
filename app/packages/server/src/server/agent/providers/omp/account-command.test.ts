import pino from "pino";
import { expect, test, vi } from "vitest";
import { buildOmpLaunch } from "./runtime.js";
import { OmpCliRuntime } from "./cli-runtime.js";
import { OmpAgentClient } from "./agent.js";
import { FakeOmp } from "./test-utils/fake-omp.js";

const unsafeArgs = [
  ["--model", "anthropic/x", "--api-key", "fixture-secret"],
  ["--api-key", "fixture-secret"],
  ["--api-key=fixture-secret"],
  ["--profile", "other"],
  ["--profile=other"],
  ["--alias=other"],
  ["--session-dir", "fixture-other-home"],
  ["--session=fixture-other-session"],
  ["--resume", "other"],
  ["-r", "other"],
  ["-c"],
  ["--fork=other"],
  ["--config", "fixture-other-auth-config"],
  ["--cwd=fixture-other-project"],
  ["--provider=other"],
  ["--models=other/x"],
  ["--credentials=fixture-secret"],
  ["--agent-dir=fixture-other-home"],
  ["--", "--api-key=fixture-secret"],
  ["ANTHROPIC_API_KEY=fixture-secret"],
];

test.each(unsafeArgs)(
  "managed native spawn denies configured account overrides before process creation: %j",
  async (...args) => {
    const spawnProcess = vi.fn();
    const runtime = new OmpCliRuntime({
      logger: pino({ level: "silent" }),
      runtimeSettings: { command: { mode: "replace", argv: ["omp", ...args] } },
      spawnProcess,
    });
    const caught = await runtime
      .startSession({ cwd: process.cwd(), env: { AMBLE_NATIVE_ACCOUNT_SERVICE: "anthropic" } })
      .catch((error: unknown) => error);
    expect(String(caught)).toContain("OMP_ACCOUNT_AUTH_UNSUPPORTED");
    expect(String(caught)).not.toContain("fixture-secret");
    expect(String(caught)).not.toContain("fixture-other");
    expect(spawnProcess).not.toHaveBeenCalled();
  },
);

test("managed setup, catalog, create and continuation reject replacement/append commands even with an injected runtime", async () => {
  const fake = new FakeOmp();
  const startSession = vi.fn(fake.startSession.bind(fake));
  for (const command of [
    {
      mode: "replace" as const,
      argv: ["omp", "--api-key=fixture-secret"] as [string, ...string[]],
    },
    { mode: "append" as const, args: ["--profile=other"] },
  ]) {
    const client = new OmpAgentClient({
      logger: pino({ level: "silent" }),
      runtime: { startSession },
      runtimeSettings: { command, env: { AMBLE_NATIVE_ACCOUNT_SERVICE: "anthropic" } },
    });
    expect(() => client.createNativeAccountSetup({ service: "anthropic" })).toThrow(
      "OMP_ACCOUNT_AUTH_UNSUPPORTED",
    );
    await expect(client.fetchCatalog({ scope: "global" })).rejects.toThrow(
      "OMP_ACCOUNT_AUTH_UNSUPPORTED",
    );
    await expect(client.createSession({ provider: "omp", cwd: process.cwd() })).rejects.toThrow(
      "OMP_ACCOUNT_AUTH_UNSUPPORTED",
    );
    await expect(
      client.resumeSession({
        provider: "omp",
        sessionId: "fixture",
        nativeHandle: "fixture-original",
        metadata: { cwd: process.cwd(), ompHomeKey: "f".repeat(64) },
      }),
    ).rejects.toThrow("OMP_ACCOUNT_AUTH_UNSUPPORTED");
  }
  expect(startSession).not.toHaveBeenCalled();
});

test("unmanaged commands retain API-key/profile/session choices; managed host resume options remain permitted", () => {
  expect(() =>
    buildOmpLaunch({
      command: ["omp"],
      runtimeSettings: { command: { mode: "append" } },
      session: { cwd: process.cwd(), env: { AMBLE_NATIVE_ACCOUNT_SERVICE: "anthropic" } },
    }),
  ).not.toThrow();
  const argv: [string, ...string[]] = [
    "omp",
    "--api-key=fixture-secret",
    "--profile=other",
    "--session-dir=fixture-home",
  ];
  const normal = buildOmpLaunch({
    command: ["omp"],
    runtimeSettings: { command: { mode: "replace", argv } },
    session: { cwd: process.cwd() },
  });
  expect(normal.argv.slice(0, argv.length)).toEqual(argv);
  const managed = buildOmpLaunch({
    command: ["omp"],
    session: {
      cwd: process.cwd(),
      env: { AMBLE_NATIVE_ACCOUNT_SERVICE: "anthropic" },
      model: "anthropic/fixture",
      session: "fixture-original",
      extraArgs: ["--approval-mode", "always-ask", "--session-dir", "fixture-origin"],
    },
  });
  expect(managed.argv).toEqual(
    expect.arrayContaining([
      "--session",
      "fixture-original",
      "--session-dir",
      "fixture-origin",
      "--approval-mode",
      "always-ask",
    ]),
  );
});
