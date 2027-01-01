import { afterEach, expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "./messages.js";
import { RequestTimings } from "./request-timings/index.js";

vi.mock("./agent/agent-prompt.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./agent/agent-prompt.js")>()),
  sendPromptToAgent: vi.fn(),
}));
import { sendPromptToAgent } from "./agent/agent-prompt.js";
import { Session } from "./session.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(sendPromptToAgent).mockReset();
});

const observerKinds = ["none", "healthy", "throwing_clock", "throwing_mark"] as const;
function timingFor(kind: (typeof observerKinds)[number]): RequestTimings | undefined {
  if (kind === "none") return undefined;
  let clock = 0;
  const timing = new RequestTimings(() => {
    if (kind === "throwing_clock") throw new Error("diagnostic clock failed");
    return clock++;
  });
  if (kind === "throwing_mark")
    vi.spyOn(timing, "mark").mockImplementation(() => {
      throw new Error("diagnostic sink failed");
    });
  return timing;
}

const handlers = Session.prototype as unknown as {
  handleListCommandsRequest(message: SessionInboundMessage): Promise<void>;
  handleSendAgentMessageRequest(message: SessionInboundMessage): Promise<void>;
};

test.each(["existing", "draft", "missing", "failure"])(
  "list commands preserves exact response bytes with phase timings (%s)",
  async (mode) => {
    const responses: string[] = [];
    const originalError = new Error("fixture provider unavailable");
    for (const observerKind of observerKinds) {
      const emitted: SessionOutboundMessage[] = [];
      const errors: unknown[] = [];
      const query = vi.fn(async () => {
        if (mode === "failure") throw originalError;
        return [{ name: "help", description: "fixture" }];
      });
      const agent = mode === "existing" || mode === "failure" ? { session: {} } : null;
      const context = {
        delivery: { requestTimings: timingFor(observerKind) },
        agentManager: { getAgent: () => agent, listAgentCommands: query, listDraftCommands: query },
        agentStorage: { get: async () => null },
        sessionLogger: {
          debug: vi.fn(),
          error: (fields: { err: unknown }) => errors.push(fields.err),
        },
        emit: (message: SessionOutboundMessage) => emitted.push(message),
      };
      await handlers.handleListCommandsRequest.call(context, {
        type: "list_commands_request",
        requestId: "fixed",
        agentId: "fixture",
        ...(mode === "draft" ? { draftConfig: { provider: "codex", cwd: "." } } : {}),
      });
      expect(emitted).toHaveLength(1);
      expect(query).toHaveBeenCalledTimes(mode === "missing" ? 0 : 1);
      expect(errors).toHaveLength(mode === "failure" ? 1 : 0);
      if (mode === "failure") expect(errors[0]).toBe(originalError);
      responses.push(JSON.stringify(emitted));
    }
    for (const response of responses) expect(response).toBe(responses[0]);
  },
);

test.each([
  ["turn_started", "none"],
  ["steered", "none"],
  ["turn_started", "provider"],
  ["turn_started", "run_start"],
] as const)(
  "send message preserves response and provider inputs (%s, failure=%s)",
  async (disposition, failure) => {
    const responses: string[] = [];
    const providerInputs: string[] = [];
    const originalError = new Error(`fixture ${failure} unavailable`);
    for (const observerKind of observerKinds) {
      const emitted: SessionOutboundMessage[] = [];
      const signal = new AbortController().signal;
      const timings = timingFor(observerKind);
      vi.mocked(sendPromptToAgent).mockImplementation(async (input) => {
        providerInputs.push(
          JSON.stringify({
            prompt: input.prompt,
            agentId: input.agentId,
            messageId: input.messageId,
            activeTurnBehavior: input.activeTurnBehavior,
            clearPendingPermissions: input.clearPendingPermissions,
          }),
        );
        if (failure === "provider") throw originalError;
        // The handler awaits the provider-supplied `started` promise (upstream shape).
        return {
          disposition,
          ...(disposition === "turn_started" ? { started: waitForRun() } : {}),
        };
      });
      const waitForRun = vi.fn(async () => {
        if (failure === "run_start") throw originalError;
      });
      const context = {
        delivery: { requestSignal: signal, requestTimings: timings },
        monthlySpendRefusal: async () => null,
        imageValidationSignal: () => signal,
        resolveAgentIdentifier: async () => ({ ok: true, agentId: "fixture" }),
        // Structural base: the send handler reads these Session members. Developer
        // resource checks (assertAgentMessageResources, assertDeveloperActive) are not carried.
        noteBrowserRequester: vi.fn(),
        noteMessageSteering: vi.fn(async () => {}),
        // Nothing here is learned from, so no message is marked as the owner's.
        ownerMessage: () => ({}),
        admitLockedHostPrompt: vi.fn(),
        assertRemoteMessageAllowed: async () => {},
        remoteTurnRunOptions: () => ({}),
        // The fixture sender is this computer's owner, so saved routing modes are not blocked.
        isRoutingEntryOwner: () => true,
        // No Manager host is composed here, so ordinary sends need no Manager admission.
        managerHostContext: () => ({ delivery: { requestSignal: new AbortController().signal } }),
        remoteProviderInitializationAdmission: () => undefined,
        // The handler loads and titles the target conversation before it sends.
        prepareAgentMessage: vi.fn(async () => {}),
        resolveHarnessExperiment: async () => undefined,
        goalTurnAdmission: () => ({}),
        captureScreeningConsent: () => undefined,
        captureScreeningOrigin: () => undefined,
        allowsAppAction: () => true,
        authorization: { allowsPermission: () => false, allowsInbound: () => false },
        assertRemotePromptAllowed: async () => {},
        localOwnerRequest: () => ({}),
        agentManager: {
          getAgent: () => ({ provider: "codex" }),
          isRemoteModelProvider: () => false,
          waitForAgentRunStart: waitForRun,
          auditPrompt: vi.fn(async () => {}),
        },
        agentStorage: {},
        // Under the agent limit, so a person's message starts at once.
        agentMessages: { mustWaitForSlot: () => false },
        sessionLogger: { trace: vi.fn() },
        handleAgentRunError: vi.fn(),
        emit: (message: SessionOutboundMessage) => emitted.push(message),
      };
      await handlers.handleSendAgentMessageRequest.call(context, {
        type: "send_agent_message_request",
        requestId: "fixed",
        agentId: "fixture",
        text: "private fixture",
      });
      expect(waitForRun).toHaveBeenCalledTimes(
        failure !== "provider" && disposition === "turn_started" ? 1 : 0,
      );
      expect(emitted).toHaveLength(1);
      expect(context.handleAgentRunError).toHaveBeenCalledTimes(failure === "none" ? 0 : 1);
      if (failure !== "none")
        expect(context.handleAgentRunError.mock.calls[0]?.[1]).toBe(originalError);
      expect(emitted[0]).toMatchObject({
        type: "send_agent_message_response",
        payload: { accepted: failure === "none" },
      });
      responses.push(JSON.stringify(emitted));
      if (timings && observerKind === "healthy") {
        const phases = timings.finish();
        expect(phases).toHaveProperty("provider");
        expect("run_start" in phases).toBe(
          failure !== "provider" && disposition === "turn_started",
        );
      }
    }
    for (const response of responses) expect(response).toBe(responses[0]);
    for (const input of providerInputs) expect(input).toBe(providerInputs[0]);
  },
);
