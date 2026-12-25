import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import type { AgentClient, AgentSession } from "../../../../server/agent/agent-sdk-types.js";
import {
  HarnessAgentSession,
  type HarnessAgentSessionOptions,
} from "../../../../server/agent/providers/remote/harness/agent-session.js";
import { Session } from "../../../../server/session.js";
import { OWNER_PERMISSIONS, SessionAuthorization } from "../../../../server/authorization/index.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { createHarnessExperimentService } from "./store.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

test.each(["adaptive", "harness2"] as const)(
  "%s human host admission reaches the real managed loop and persists only its bounded report; off stays baseline",
  async (harness) => {
    const home = await createTempDir("amble-harness-integration-", { cleanup: "manual" });
    const cwd = join(home, "project");
    await mkdir(cwd);
    const source = "PRIVATE_FIXTURE_OWNER_SOURCE\n".repeat(240);
    for (let index = 0; index < 4; index++) await writeFile(join(cwd, `${index}.ts`), source);
    let solverCalls = 0;
    const complete = vi.fn<NonNullable<HarnessAgentSessionOptions["complete"]>>(async (request) => {
      if (request.tools.length === 0)
        return {
          text: '{"version":1,"bytesPerSource":1024,"excerpt":"head"}',
          usage: { inputTokens: 4, outputTokens: 3 },
          costUsd: 0.01,
        };
      solverCalls++;
      if (solverCalls % 2 === 1)
        return {
          text: "",
          toolCalls: Array.from({ length: 4 }, (_, index) => ({
            id: `fixture-${index}`,
            name: "read_file",
            arguments: JSON.stringify({ path: `${index}.ts` }),
          })),
        };
      return {
        text: "The owner is documented in the project.",
        usage: { inputTokens: 5, outputTokens: 2 },
        costUsd: 0.01,
      };
    });
    let managed: AgentSession | undefined;
    const capabilities = {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    };
    const client: AgentClient = {
      provider: "remote-managed",
      capabilities,
      isAvailable: async () => true,
      createSession: async () => {
        managed = new HarnessAgentSession({
          cwd,
          model: "fixture-model",
          modeId: "plan",
          thinkingOptionId: undefined,
          complete,
        });
        return managed;
      },
      resumeSession: async () => {
        throw new Error("fixture never resumes a provider");
      },
      fetchCatalog: async () => ({ models: [], modes: [{ id: "plan", label: "Plan" }] }),
    };
    // Harness experiments run only on a managed remote model runtime; hosted Amble AI was removed.
    const manager = new AgentManager({
      clients: { "remote-managed": client },
      providerDefinitions: {
        "remote-managed": { enabled: true, isRemoteModel: true, supportsHarnessExperiments: true },
      },
      logger: createTestLogger(),
      agentStreamCoalesceWindowMs: 0,
    });
    const service = createHarnessExperimentService(home, async (id) => (id === "p" ? {} : null));
    let reportCompleted!: () => void;
    const reported = new Promise<void>((resolve) => {
      reportCompleted = resolve;
    });
    const admit = service.bind.bind(service);
    vi.spyOn(service, "bind").mockImplementation(async (...args) => {
      const binding = await admit(...args);
      if (binding) {
        const report = binding.report.bind(binding);
        binding.report = async (receipt) => {
          try {
            await report(receipt);
          } finally {
            reportCompleted();
          }
        };
      }
      return binding;
    });
    let agentId: string | undefined;
    try {
      const agent = await manager.createAgent(
        { provider: "remote-managed", cwd, model: "fixture-model", modeId: "plan" },
        undefined,
        { workspaceId: "w" },
      );
      agentId = agent.id;
      const session = Object.assign(Object.create(Session.prototype) as Session, {
        isRemote: false,
        isCleanedUp: false,
        viewerDesktop: false,
        harnessLifetime: new AbortController(),
        authorization: new SessionAuthorization(OWNER_PERMISSIONS),
        harnessExperiments: service,
        agentManager: manager,
        workspaceRegistry: { get: async () => ({ projectId: "p", cwd }) },
      });
      Object.assign(session, {
        assertHarnessExperimentOwner: () => {
          if (!session["harnessExperimentOwnerAllowed"]())
            throw new Error("HARNESS_EXPERIMENT_DENIED");
        },
      });
      const resolve = vi.fn(() => session["resolveHarnessExperiment"](agent.id));
      const run = () =>
        manager.runAgent(agent.id, "locate the owner", {
          goalUserRequest: true,
          resolveHarnessExperiment: resolve,
          assertCanRun: () => session["assertAgentTurnSessionAuthority"](agent.id),
        });
      await run();
      expect(complete.mock.calls.filter(([request]) => request.tools.length === 0)).toHaveLength(0);
      await service.setSelection("owner", "p", true, harness, () => {});
      await run();
      // Final response delivery precedes optional report persistence. Observe its
      // actual completion without polling or changing the production timing.
      await reported;
      const snapshot = await service.getSelection("owner", "p", () => {});
      expect(resolve).toHaveBeenCalledTimes(2);
      expect(snapshot.lastReport).toMatchObject({ outcome: "candidate", evidenceItems: 4 });
      expect(snapshot.lastReport!.proposals).toBeGreaterThan(0);
      expect(snapshot.harness).toBe(harness);
      if (harness === "harness2") {
        const proposals = complete.mock.calls.filter(([request]) => request.tools.length === 0);
        expect(proposals).toHaveLength(2);
        expect(JSON.stringify(proposals[0])).toContain("INV lens");
        expect(JSON.stringify(proposals[1])).toContain("DOM lens");
      }
      expect(complete.mock.calls.some(([request]) => request.tools.length === 0)).toBe(true);
      const saved = await readFile(join(home, "harness-experiments.json"), "utf8");
      expect(saved).not.toContain("PRIVATE_FIXTURE");
      expect(saved).not.toContain(cwd.replaceAll("\\", "\\\\"));
      expect(JSON.parse(saved).entries[0].active).toBe(0);
      const extraCalls = complete.mock.calls.filter(
        ([request]) => request.tools.length === 0,
      ).length;
      await service.setSelection("owner", "p", false, harness, () => {});
      await run();
      expect(complete.mock.calls.filter(([request]) => request.tools.length === 0)).toHaveLength(
        extraCalls,
      );
    } finally {
      manager.prepareForShutdown();
      if (agentId) await manager.closeAgent(agentId);
      await manager.flushForShutdown();
      await managed?.close();
      await service.dispose();
      await removeTempDir(home);
    }
  },
);
