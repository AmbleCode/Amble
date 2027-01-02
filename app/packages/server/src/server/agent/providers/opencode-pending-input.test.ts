import { tmpdir } from "node:os";
import { describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../agent-manager.js";
import type { AgentPermissionResponse, AgentStreamEvent } from "../agent-sdk-types.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import {
  TestOpenCodeClient,
  TestOpenCodeHarness,
} from "./opencode/test-utils/test-opencode-harness.js";

async function setup() {
  const runtime = new TestOpenCodeHarness();
  const sdk = new TestOpenCodeClient();
  sdk.sessionCreateResponse = { data: { id: "session-pending-input" } };
  sdk.sessionPromptAsyncEvents = [];
  runtime.enqueueClient(sdk);
  const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
    serverManager: runtime,
    createClient: runtime.createClient,
  });
  const session = await client.createSession({ provider: "opencode", cwd: tmpdir() });
  const events: AgentStreamEvent[] = [];
  session.subscribe((event) => events.push(event));
  const ask = async (kind: "question" | "tool") => {
    sdk.emitEvent(
      kind === "question"
        ? {
            type: "question.asked",
            properties: {
              id: "request-pending-input",
              sessionID: session.id,
              questions: [{ header: "Repair", question: "Where should Repair go?", options: [] }],
            },
          }
        : {
            type: "permission.asked",
            properties: {
              id: "request-pending-input",
              sessionID: session.id,
              permission: "bash",
              patterns: ["echo blocked"],
              metadata: {},
            },
          },
    );
    await vi.waitFor(() => expect(session.getPendingPermissions()).toHaveLength(1));
  };
  return { session, sdk, events, ask };
}

describe("OpenCode pending input resolution", () => {
  test.each(["question", "tool"] as const)(
    "a follow-up message removes the blocking %s from the manager and its clients",
    async (kind) => {
      const { session, sdk, ask } = await setup();
      const manager = new AgentManager({
        clients: {
          opencode: {
            provider: "opencode",
            capabilities: session.capabilities,
            createSession: async () => session,
            resumeSession: async () => session,
            isAvailable: async () => true,
            fetchCatalog: async () => ({ models: [], modes: [] }),
          },
        },
        logger: createTestLogger(),
      });
      const agent = await manager.createAgent({ provider: "opencode", cwd: tmpdir() }, undefined, {
        workspaceId: undefined,
      });
      const resolutions: AgentStreamEvent[] = [];
      const pendingAtResolution: number[][] = [];
      manager.subscribe(
        (event) => {
          if (event.type !== "agent_stream" || event.event.type !== "permission_resolved") return;
          resolutions.push(event.event);
          pendingAtResolution.push([
            session.getPendingPermissions().length,
            manager.getPendingPermissions(agent.id).length,
          ]);
        },
        { agentId: agent.id, replayState: false },
      );
      try {
        const iterator = manager.streamAgent(agent.id, "Add a Repair");
        const draining = (async () => {
          for await (const _event of iterator) {
          }
        })();
        await vi.waitFor(() => expect(sdk.calls.sessionPromptAsync).toHaveLength(1));
        await ask(kind);
        await vi.waitFor(() => expect(manager.getPendingPermissions(agent.id)).toHaveLength(1));

        const steered = await manager.steerAgentRun(agent.id, "Repair startup files", {
          clearPendingPermissions: true,
        });
        // An open question cannot be steered over: the message replaces the turn instead.
        expect(steered).toEqual({ status: kind === "question" ? "unavailable" : "accepted" });
        let replaced: Promise<void> | undefined;
        if (kind === "question") {
          const next = await manager.replaceAgentRun(agent.id, "Repair startup files");
          replaced = (async () => {
            for await (const _event of next) {
            }
          })();
          await vi.waitFor(() => expect(sdk.calls.sessionPromptAsync).toHaveLength(2));
        }
        await vi.waitFor(() => expect(manager.getPendingPermissions(agent.id)).toEqual([]));
        // Replacing a turn can announce the same denial twice; tool steering announces it once.
        expect(resolutions.length).toBeLessThanOrEqual(kind === "question" ? 2 : 1);
        expect(resolutions.length).toBeGreaterThan(0);
        for (const resolved of resolutions) {
          expect(resolved).toMatchObject({
            requestId: "request-pending-input",
            resolution: { behavior: "deny" },
          });
        }
        // Clients read the manager, which holds nothing pending at each announcement.
        for (const [, shownToClients] of pendingAtResolution) expect(shownToClients).toBe(0);
        expect(session.getPendingPermissions()).toEqual([]);
        sdk.emitEvent({ type: "session.idle", properties: { sessionID: session.id } });
        await draining;
        await replaced;
      } finally {
        await manager.closeAgent(agent.id);
      }
    },
  );

  test.each([
    { kind: "question", response: { behavior: "deny" }, method: "questionRejectResponse" },
    {
      kind: "question",
      response: { behavior: "allow", updatedInput: { answers: { Repair: "Startup" } } },
      method: "questionReplyResponse",
    },
    { kind: "tool", response: { behavior: "deny" }, method: "permissionReplyResponse" },
    { kind: "tool", response: { behavior: "allow" }, method: "permissionReplyResponse" },
  ] as const)(
    "failed $method preserves pending input until a successful retry",
    async ({ kind, response, method }) => {
      const { session, sdk, events, ask } = await setup();
      try {
        await session.startTurn("Add a Repair");
        await ask(kind);
        sdk[method] = { error: { message: "Unavailable" } };
        await expect(
          session.respondToPermission("request-pending-input", response as AgentPermissionResponse),
        ).rejects.toThrow("LYRE_PENDING_INPUT_RESPONSE_FAILED");
        expect(session.getPendingPermissions()).toHaveLength(1);
        expect(events.filter((event) => event.type === "permission_resolved")).toEqual([]);

        sdk[method] = {};
        await session.respondToPermission(
          "request-pending-input",
          response as AgentPermissionResponse,
        );
        expect(session.getPendingPermissions()).toEqual([]);
        expect(events.filter((event) => event.type === "permission_resolved")).toEqual([
          expect.objectContaining({ requestId: "request-pending-input", resolution: response }),
        ]);
      } finally {
        await session.close();
      }
    },
  );

  test.each(["preserve", "reject"] as const)(
    "%s steer leaves the question pending without a resolution event",
    async (mode) => {
      const { session, sdk, events, ask } = await setup();
      try {
        const { turnId } = await session.startTurn("Add a Repair");
        // An open question refuses a clearing steer before sending, so rejection uses a tool.
        await ask(mode === "reject" ? "tool" : "question");
        if (mode === "reject")
          sdk.sessionPromptAsyncResponse = { error: { message: "Unavailable" } };
        const steer = session.steerActiveTurn!("Repair startup files", {
          expectedTurnId: turnId,
          clearPendingPermissions: mode === "reject",
        });
        if (mode === "reject") await expect(steer).rejects.toThrow();
        else expect(await steer).toEqual({ status: "accepted" });
        expect(session.getPendingPermissions()).toHaveLength(1);
        expect(sdk.calls.questionReject).toEqual([]);
        expect(events.filter((event) => event.type === "permission_resolved")).toEqual([]);
      } finally {
        await session.close();
      }
    },
  );
});
