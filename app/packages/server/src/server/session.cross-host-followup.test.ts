import { expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
vi.mock("./agent/agent-prompt.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./agent/agent-prompt.js")>()),
  sendPromptToAgent: vi.fn(async () => ({ disposition: "steered" })),
}));
import { Session } from "./session.js";
import { sendPromptToAgent } from "./agent/agent-prompt.js";

type Request = Extract<SessionInboundMessage, { type: "send_agent_message_request" }>;
interface Delivery {
  request: unknown;
  send(beforeDispatch: () => Promise<void>): Promise<void>;
}
function fixture() {
  const signal = new AbortController().signal;
  const replies: SessionOutboundMessage[] = [];
  const context = {
    delivery: { requestSignal: signal },
    monthlySpendRefusal: async () => null,
    imageValidationSignal: () => signal,
    agentSenderBehavior: () => "queue" as const,
    resolveAgentIdentifier: async () => ({ ok: true, agentId: "worker" }),
    admitLockedHostPrompt: vi.fn(),
    assertRemoteMessageAllowed: async () => {},
    // The fixture sender is this computer's owner, so saved routing modes are not blocked.
    isRoutingEntryOwner: () => true,
    remoteTurnRunOptions: () => ({}),
    // No Manager host is composed here, so ordinary sends need no Manager admission.
    managerHostContext: () => ({ delivery: { requestSignal: signal } }),
    remoteProviderInitializationAdmission: () => undefined,
    prepareAgentMessage: vi.fn(async () => {}),
    allowsAppAction: () => true,
    authorization: { allowsPermission: () => true, allowsInbound: () => true },
    assertRemotePromptAllowed: async () => {},
    localOwnerRequest: () => ({}),
    resolveHarnessExperiment: async () => undefined,
    goalTurnAdmission: () => ({}),
    captureScreeningConsent: () => undefined,
    captureScreeningOrigin: () => undefined,
    agentManager: {
      getAgent: () => ({ provider: "codex", workspaceId: "approved" }),
      isRemoteModelProvider: () => false,
    },
    agentStorage: {},
    agentMessages: {
      // Under the agent limit, so a person's message starts at once.
      mustWaitForSlot: () => false,
      enqueue: vi.fn(() => ({
        status: "queued",
        messageId: "message",
        activeTurnBehavior: "queue",
        guidance: "queued",
        dispatched: Promise.resolve("turn_started"),
      })),
    },
    messageReceipts: {
      // The handler prepares the conversation inside `send`, which takes the pre-dispatch step.
      send: vi.fn(async ({ send }: Delivery) => {
        await send(async () => {});
      }),
    },
    sessionLogger: { trace: vi.fn() },
    handleAgentRunError: vi.fn(),
    noteBrowserRequester: vi.fn(),
    noteMessageSteering: vi.fn(async () => {}),
    ownerMessage: () => ({}),
    emit: (message: SessionOutboundMessage) => replies.push(message),
  };
  // Exercises the real correlated handler with injected admission/provider stubs;
  // existing session denial suites own transport/principal admission acceptance.
  const handler = Session.prototype as unknown as {
    handleSendAgentMessageRequest(message: Request): Promise<void>;
  };
  return {
    context,
    replies,
    run: (overrides: Partial<Request> = {}) =>
      handler.handleSendAgentMessageRequest.call(context, {
        type: "send_agent_message_request",
        requestId: "request",
        agentId: "worker",
        text: "Continue this assignment",
        messageId: "message",
        ...overrides,
      }),
  };
}

test.each([
  "Continue this assignment",
  "/goal Ship the app",
  "/goal pause",
  "/goal resume",
  "/goal clear",
])(
  "safe remote follow-up of %s retains raw input, pending permission and native steering",
  async (text) => {
    vi.mocked(sendPromptToAgent).mockClear();
    const { run, context, replies } = fixture();
    await run({ text, safeFollowup: true, activeTurnBehavior: "steer" });
    expect(sendPromptToAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: text,
        activeTurnBehavior: "steer",
        taskMode: "multitask",
        clearPendingPermissions: false,
        runOptions: expect.objectContaining({ multitaskWorkerFollowup: true }),
      }),
    );
    expect(context.messageReceipts.send).toHaveBeenCalledWith(
      expect.objectContaining({ request: expect.objectContaining({ safeFollowup: true }) }),
    );
    expect(replies.at(-1)).toMatchObject({
      type: "send_agent_message_response",
      payload: { accepted: true },
    });
  },
);

test("ordinary sends keep their existing interruption and permission behavior", async () => {
  vi.mocked(sendPromptToAgent).mockClear();
  const { run } = fixture();
  await run();
  const input = vi.mocked(sendPromptToAgent).mock.calls[0]![0];
  expect(input.activeTurnBehavior).toBe("interrupt");
  expect(input.clearPendingPermissions).toBe(true);
  expect(input.runOptions?.multitaskWorkerFollowup).toBeUndefined();
});

test("a remote agent's mode change is refused explicitly instead of being dropped", async () => {
  vi.mocked(sendPromptToAgent).mockClear();
  const { run, context, replies } = fixture();
  await run({
    sourceAgentId: "caller",
    sourceAgentServerId: "other-computer",
    sessionMode: "plan",
    activeTurnBehavior: "queue",
  });
  // The refusal is atomic: the message is not enqueued or dispatched without its mode.
  expect(context.agentMessages.enqueue).not.toHaveBeenCalled();
  expect(sendPromptToAgent).not.toHaveBeenCalled();
  expect(replies.at(-1)).toMatchObject({
    type: "send_agent_message_response",
    payload: { accepted: false },
  });
  const response = replies.at(-1) as Extract<
    SessionOutboundMessage,
    { type: "send_agent_message_response" }
  >;
  expect(response.payload.error).toContain("AGENT_MODE_ESCALATION_DENIED");
  expect(response.payload.error).toContain("'plan'");
  expect(response.payload.error).toContain("runs on another computer");
});

// Not carried: the "target access is revoked" cases (Developer resource policy) and the Owner
// connection actor cases (assertAgentMessageResources / ownerConnectionActor are Developer-era
// hooks; Amble has no Developer access level, and cross-host sends are audited by the
// bridge feature itself).

test("a queued message from another agent is admitted under the Owner connection first", async () => {
  const { run, context, replies } = fixture();
  const authorizeAgentMessage = vi.fn(async () => {});
  Object.assign(context, {
    agentStorage: { get: async () => null },
    agentManager: {
      getAgent: () => ({ provider: "codex", workspaceId: "approved", config: { title: "Lead" } }),
      authorizeAgentMessage,
    },
    isRemote: true,
    principalId: "owner-device",
    isCleanedUp: false,
    revalidatePrincipal: () => ({ permissions: ["daemon.manage", "workspace.write"] }),
    authorizeQueuedAgentMessage: Reflect.get(Session.prototype, "authorizeQueuedAgentMessage"),
    queuedAttachments: async () => [],
    agentQueue: { flush: async () => {} },
    messageReceipts: { accept: async ({ admit }: { admit(): Promise<void> }) => admit() },
  });
  await run({ sourceAgentId: "caller" });
  expect(authorizeAgentMessage).toHaveBeenCalledWith(
    "caller",
    "worker",
    expect.objectContaining({ principalId: "owner-device" }),
  );
  expect(context.agentMessages.enqueue).toHaveBeenCalledTimes(1);

  authorizeAgentMessage.mockRejectedValueOnce(new Error("OWNER_CREDENTIAL_DENIED"));
  await run({ sourceAgentId: "caller", messageId: "message-2" });
  expect(context.agentMessages.enqueue).toHaveBeenCalledTimes(1);
  expect(replies.at(-1)).toMatchObject({ payload: { accepted: false } });
});

test.each([
  { name: "a paired device", isRemote: true, principalId: "phone", stamped: true },
  { name: "this computer", isRemote: false, principalId: "owner", stamped: false },
  {
    name: "the local owner over the network",
    isRemote: true,
    principalId: "owner",
    stamped: false,
  },
  { name: "a principal without a pairing", isRemote: true, principalId: "hub:1", stamped: false },
])("a chat created by $name records its owner: $stamped", ({ isRemote, principalId, stamped }) => {
  const stamp = Reflect.get(Session.prototype, "pairedDeviceStamp").call({
    isRemote,
    principalId,
    revalidatePrincipal: (id: string) => {
      if (id.startsWith("hub:")) throw new Error("OWNER_CREDENTIAL_DENIED");
      return { permissions: [] };
    },
  });
  expect(stamp).toEqual(stamped ? { kind: "device", principalId } : undefined);
});
