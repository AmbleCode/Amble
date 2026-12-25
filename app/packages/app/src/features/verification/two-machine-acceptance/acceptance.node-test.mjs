import assert from "node:assert/strict";
import test from "node:test";
import { cancelAndVerifyAgent, runAgentCase, runDuplicateCase } from "./runner.ts";
import { buildHostFixture } from "./fixture.ts";
import { MARKER_FILE_NAME, prepareFileChallenge } from "./file-challenge.ts";
import {
  buildTwoMachinePreflight,
  recordTwoMachineCheck,
  exportRedactedTwoMachineReport,
} from "./model.ts";

const selection = {
  id: "dispatch-A-to-B",
  executionServerId: "host-b",
  workspaceId: "approved",
  cwd: "/approved",
  provider: "codex",
  model: "available-model",
};
const snapshot = {
  id: "agent-b",
  status: "idle",
  provider: selection.provider,
  model: selection.model,
  cwd: selection.cwd,
  workspaceId: selection.workspaceId,
};
const control = () => ({
  signal: new AbortController().signal,
  isCurrent: () => true,
  onAgentCreated() {},
  runId: "fixture",
});
const client = (overrides = {}) => {
  const calls = { create: 0, message: 0, cancel: [] };
  return {
    calls,
    createAgent: async () => {
      calls.create++;
      return { id: "agent-b" };
    },
    sendAgentMessage: async () => {
      calls.message++;
    },
    waitForFinish: async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: "AMBLE_ACCEPTANCE_DONE",
    }),
    fetchAgent: async () => ({ agent: snapshot }),
    cancelAgent: async (id) => {
      calls.cancel.push(id);
    },
    ...overrides,
  };
};

test("live case waits for the execution host's completed result", async () => {
  const target = client();
  assert.equal((await runAgentCase(selection, target, control())).status, "pass");
  assert.equal(target.calls.create, 1);
  const missing = client({
    waitForFinish: async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: null,
    }),
  });
  assert.equal((await runAgentCase(selection, missing, control())).code, "RESULT_NOT_CONFIRMED");
});

test("a finished marker from the wrong execution workspace does not pass", async () => {
  const target = client({
    fetchAgent: async () => ({ agent: { ...snapshot, workspaceId: "other-workspace" } }),
  });
  assert.equal((await runAgentCase(selection, target, control())).code, "AGENT_SCOPE_UNVERIFIED");
});

test("a cancellation probe that finishes before an operator stop remains blocked", async () => {
  assert.equal(
    (await runAgentCase({ ...selection, cancelProbe: true }, client(), control())).code,
    "CANCEL_NOT_EXERCISED",
  );
});

test("timeout cancels and a changed host cancels late creation", async () => {
  const timed = client({
    waitForFinish: async () => ({ status: "timeout", final: null, error: null, lastMessage: null }),
  });
  assert.equal((await runAgentCase(selection, timed, control())).code, "AGENT_TIMEOUT");
  assert.deepEqual(timed.calls.cancel, ["agent-b"]);
  let current = true;
  const changed = client({
    createAgent: async () => {
      current = false;
      return { id: "agent-b" };
    },
  });
  const result = await runAgentCase(selection, changed, { ...control(), isCurrent: () => current });
  assert.equal(result.status, "blocked");
  assert.deepEqual(changed.calls.cancel, ["agent-b"]);
});

test("duplicate creation reuses agent identity and sends one prompt", async () => {
  const target = client();
  assert.equal(
    (await runDuplicateCase({ ...selection, id: "duplicate-A-to-B" }, target, control())).status,
    "pass",
  );
  assert.equal(target.calls.create, 2);
  assert.equal(target.calls.message, 1);
  let count = 0;
  const broken = client({
    createAgent: async () => ({ id: ++count === 1 ? "agent-b" : "extra-agent" }),
  });
  assert.equal(
    (await runDuplicateCase({ ...selection, id: "duplicate-A-to-B" }, broken, control())).code,
    "DUPLICATE_AGENT_CREATED",
  );
  assert.deepEqual(broken.calls.cancel, ["agent-b", "extra-agent"]);
});

test("cancel only passes after the host reports a stopped turn", async () => {
  let reads = 0;
  const target = client({
    fetchAgent: async () => ({
      agent: { ...snapshot, status: ++reads === 1 ? "running" : "idle" },
    }),
    waitForFinish: async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: null,
    }),
  });
  assert.equal((await cancelAndVerifyAgent(target, "agent-b", selection)).code, "CANCEL_CONFIRMED");
  assert.deepEqual(target.calls.cancel, ["agent-b"]);
  const alreadyDone = client();
  assert.equal((await cancelAndVerifyAgent(alreadyDone, "agent-b", selection)).status, "blocked");
});

test("export retains outcome and strips arbitrary host and evidence data", () => {
  const machine = {
    alias: "A",
    online: true,
    version: "0.1.3.5",
    platform: "macos",
    route: "directTcp",
    workspaceCount: 1,
    availableProviderCount: 1,
    desktopAdvertised: true,
    remoteModelsAdvertised: true,
  };
  const report = recordTwoMachineCheck(
    buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows", token: "secret" }],
    }),
    {
      id: "dispatch-A-to-B",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      recordedAt: "2026-09-22T00:01:00Z",
      evidence: ["AGENT_COMPLETED", "private path"],
      executionMachine: "B",
      provider: "codex",
      model: "gpt-5",
    },
  );
  const exported = exportRedactedTwoMachineReport(report);
  assert.match(exported, /AGENT_RESULT_VERIFIED/);
  assert.match(exported, /"executionMachine": "B"/);
  assert.doesNotMatch(exported, /secret|private path/);
});

test("fixture lists only host workspaces and ready models with verified remote source", () => {
  const selected = buildHostFixture({
    client: {},
    generation: 9,
    workspaces: {
      entries: [
        {
          id: "approved",
          projectDisplayName: "Disposable",
          name: "work",
          projectRootPath: "/approved",
        },
      ],
    },
    providers: {
      entries: [
        {
          provider: "codex",
          enabled: true,
          status: "ready",
          models: [
            { id: "local", isSelectable: true },
            { id: "hidden", isSelectable: false },
          ],
        },
        { provider: "remote-a", enabled: true, status: "ready", models: [{ id: "source-model" }] },
        { provider: "offline", enabled: true, status: "unavailable", models: [{ id: "bad" }] },
      ],
    },
    config: {
      config: {
        providers: {
          "remote-a": {
            extends: "remote",
            remoteModels: [{ sourceServerId: "host-a", model: "source-model", provider: "codex" }],
          },
        },
      },
    },
  });
  assert.deepEqual(
    selected.workspaces.map((entry) => entry.id),
    ["approved"],
  );
  assert.deepEqual(
    selected.models.map((entry) => [entry.provider, entry.model, entry.sourceServerId ?? null]),
    [
      ["codex", "local", null],
      ["remote-a", "source-model", "host-a"],
    ],
  );
  assert.equal(selected.generation, 9);
  const withoutBinding = buildHostFixture({
    client: {},
    generation: 9,
    workspaces: { entries: [] },
    providers: {
      entries: [
        {
          provider: "remote-unmapped",
          enabled: true,
          status: "ready",
          models: [{ id: "source-model" }],
        },
      ],
    },
    config: null,
  });
  assert.deepEqual(withoutBinding.models, []);
});

test("remote project challenge reads only the disposable marker and verifies result", async () => {
  const marker = "abcDEF0123456789_123456789";
  const challenge = await prepareFileChallenge(
    {
      readFile: async (_cwd, path) => {
        assert.equal(path, MARKER_FILE_NAME);
        return { bytes: new TextEncoder().encode(marker + "\n") };
      },
    },
    "/approved",
    MARKER_FILE_NAME,
  );
  const target = client({
    waitForFinish: async () => ({
      status: "idle",
      final: snapshot,
      error: null,
      lastMessage: marker,
    }),
  });
  const result = await runAgentCase(
    { ...selection, modelSourceServerId: "host-a", fileChallenge: challenge },
    target,
    control(),
  );
  assert.equal(result.status, "pass");
  assert.ok(result.evidence.includes("PROJECT_FILE_READ_VERIFIED"));
});
