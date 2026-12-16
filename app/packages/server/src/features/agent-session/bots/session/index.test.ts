import { expect, test, vi } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import {
  createBotsSessionHandler,
  botsSessionFeatureFlags,
  type BotsSessionServices,
} from "./index.js";

function fixture() {
  let allowed = true;
  const abort = new AbortController();
  const execute = vi.fn(async (_access: unknown, _request: unknown, _signal?: AbortSignal) => ({
    type: "snapshot",
    snapshot: {
      generation: 0,
      binding: null,
      latestCapture: null,
      archive: [],
      memories: [],
      proposals: [],
    },
  }));
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { knowledge: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => abort.signal,
    emit,
  });
  return {
    handler,
    execute,
    emit,
    abort,
    deny: () => {
      allowed = false;
    },
  };
}
const request = {
  type: "bot.knowledge.request",
  requestId: "request",
  request: { action: "snapshot", agentId: "agent" },
} as const;

test("account sharing excludes non-Owners and suppresses results after account authority retires", async () => {
  let allowed = false;
  let finish!: (value: unknown) => void;
  const execute = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      accountSpecialists: { available: () => true, execute },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "account-owner",
    authorizeAgent: async () => false,
    signal: () => new AbortController().signal,
    emit,
  });
  const input = {
    type: "bot.account-specialists.request",
    requestId: "same-account",
    userId: "11111111-1111-4111-8111-111111111111",
    request: { action: "list" },
  } as const;
  expect(handler.allows("accountSpecialists")).toBe(false);
  await expect(handler.dispatch(input)).rejects.toThrow("BOT_SPECIALISTS_DENIED");
  expect(execute).not.toHaveBeenCalled();
  allowed = true;
  const pending = handler.dispatch(input);
  allowed = false;
  finish({ userId: input.userId, records: [], canManage: true });
  await pending;
  expect(emit).not.toHaveBeenCalled();
});

test("specialist sharing admits only current host access and drops revoked output", async () => {
  let allowed = false;
  let finish!: (value: { records: []; canManage: boolean }) => void;
  const execute = vi.fn(
    () =>
      new Promise<{ records: []; canManage: boolean }>((resolve) => {
        finish = resolve;
      }),
  );
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { specialists: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => false,
    specialistAccess: () =>
      allowed
        ? { role: "developer", current: () => allowed, allowsProject: async () => true }
        : null,
    callerId: () => "developer",
    authorizeAgent: async () => false,
    signal: () => new AbortController().signal,
    emit,
  });
  const read = {
    type: "bot.specialists.request",
    requestId: "list",
    request: { action: "list" },
  } as const;
  expect(handler.allows("specialists")).toBe(false);
  await expect(handler.dispatch(read)).rejects.toThrow("BOT_SPECIALISTS_DENIED");
  expect(execute).not.toHaveBeenCalled();
  allowed = true;
  expect(handler.allows("specialists")).toBe(true);
  const pending = handler.dispatch(read);
  allowed = false;
  finish({ records: [], canManage: false });
  await pending;
  expect(emit).not.toHaveBeenCalled();
});
test.each(["runtime", "learning", "computer", "research", "slackTools"] as const)(
  "%s dispatch rejects before service access and suppresses late output",
  async (feature) => {
    let allowed = false;
    let finish!: (value: unknown) => void;
    const operation = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: {
        [feature]: { execute: operation, request: operation },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => allowed,
      callerId: () => "authenticated-owner",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    const message = {
      type: `bot.${feature === "slackTools" ? "slack-tools" : feature}.request`,
      requestId: "exact",
      request: null,
    } as unknown as SessionInboundMessage;
    await expect(handler.dispatch(message)).rejects.toThrow(
      `BOT_${feature === "slackTools" ? "SLACK_TOOLS" : feature.toUpperCase()}_DENIED`,
    );
    expect(operation).not.toHaveBeenCalled();
    allowed = true;
    const pending = handler.dispatch(message);
    expect(operation).toHaveBeenCalledOnce();
    allowed = false;
    finish({ type: "retained" });
    await pending;
    expect(emit).not.toHaveBeenCalled();
  },
);
test("denies non-owner callers before touching the service or untrusted payload", async () => {
  const f = fixture();
  f.deny();
  await expect(
    f.handler.dispatch({ ...request, request: null } as unknown as SessionInboundMessage),
  ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  expect(f.execute).not.toHaveBeenCalled();
  expect(f.emit).not.toHaveBeenCalled();
});
test("service receives host-derived owner and caller authority, never a request owner key", async () => {
  const f = fixture();
  await f.handler.dispatch(request);
  const access = f.execute.mock.calls[0]![0] as unknown as {
    ownerId: string;
    callerId: string;
    authorize(): Promise<boolean>;
  };
  expect(access).toMatchObject({ ownerId: "owner", callerId: "owner-device" });
  expect(await access.authorize()).toBe(true);
  f.deny();
  expect(await access.authorize()).toBe(false);
  expect(f.emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "bot.knowledge.response",
      payload: expect.objectContaining({ requestId: "request", error: null }),
    }),
  );
});
test.each(["revoke", "abort"])(
  "drops outgoing Bot data after %s during service work",
  async (ending) => {
    const f = fixture();
    let finish!: (value: Awaited<ReturnType<typeof f.execute>>) => void;
    f.execute.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.handler.dispatch(request);
    if (ending === "revoke") f.deny();
    else f.abort.abort();
    finish({
      type: "snapshot",
      snapshot: {
        generation: 0,
        binding: null,
        latestCapture: null,
        archive: [],
        memories: [],
        proposals: [],
      },
    });
    await pending;
    expect(f.emit).not.toHaveBeenCalled();
  },
);
test("returns a fixed diagnostic instead of arbitrary storage or source details", async () => {
  const f = fixture();
  f.execute.mockRejectedValue(new Error("private file contents or credentials"));
  await f.handler.dispatch(request);
  expect(f.emit).toHaveBeenCalledWith({
    type: "bot.knowledge.response",
    payload: { requestId: "request", result: null, error: "BOT_KNOWLEDGE_UNAVAILABLE" },
  });
});

test.each(["revoke", "changed"])(
  "connection RPC repeats final service delivery admission before emit: %s",
  async (ending) => {
    let allowed = true;
    let finish!: () => void;
    const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
    const result = { type: "binding-recovery", target, cleanup: null };
    const execute = vi.fn(async () => result);
    const assertDelivery = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      if (ending === "changed") throw new Error("BOT_CONNECTIONS_CHANGED");
    });
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: { connections: { execute, assertDelivery } } as unknown as BotsSessionServices,
      ownerAllowed: () => allowed,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    const pending = handler.dispatch({
      type: "bot.connections.request",
      requestId: "request",
      request: { action: "recover_binding", target },
    });
    await vi.waitFor(() => expect(assertDelivery).toHaveBeenCalledOnce());
    expect(emit).not.toHaveBeenCalled();
    if (ending === "revoke") allowed = false;
    finish();
    await pending;
    if (ending === "revoke") expect(emit).not.toHaveBeenCalled();
    else
      expect(emit).toHaveBeenCalledWith({
        type: "bot.connections.response",
        payload: { requestId: "request", result: null, error: "BOT_CONNECTIONS_CHANGED" },
      });
  },
);

test.each([
  ["owner", 1],
  ["viewer", 0],
  ["revoked", 0],
] as const)("computer-wide Bot settings answer only the Owner: %s", async (who, answers) => {
  let allowed = who !== "viewer";
  const result = {
    type: "bot-access",
    access: { revision: "a".repeat(64), host: { mode: "off" }, connections: [], bots: [] },
  };
  const botAccess = vi.fn(async () => {
    if (who === "revoked") allowed = false;
    return result;
  });
  const execute = vi.fn();
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { connections: { botAccess, execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await handler
    .dispatch({
      type: "bot.connections.request",
      requestId: "request",
      request: { action: "access_read" },
    })
    ?.catch(() => undefined);
  expect(botAccess).toHaveBeenCalledTimes(who === "viewer" ? 0 : 1);
  expect(execute).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledTimes(answers);
  if (answers)
    expect(emit).toHaveBeenCalledWith({
      type: "bot.connections.response",
      payload: { requestId: "request", result, error: null },
    });
});

test("bot sync projects a host-browser source away for clients that do not declare support", async () => {
  const document = {
    version: 1,
    bots: [
      {
        id: "a",
        name: "A",
        instructions: "",
        spaceId: null,
        computerBinding: { serverId: "h", workspaceId: "w", source: { kind: "host-browser" } },
      },
    ],
    spaces: [],
    projects: [],
    chats: [],
  };
  const run = async (supported: boolean) => {
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: {
        bots: { execute: async () => ({ type: "document", generation: 1, document }) },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      supports: (feature) => feature === "botHostBrowser" && supported,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    await handler.dispatch({
      type: "bot.bots.request",
      requestId: "r",
      request: { action: "get" },
    } as SessionInboundMessage);
    return emit.mock.calls[0]![0].payload.result.document.bots[0].computerBinding.source;
  };
  expect(await run(false)).toBeNull();
  expect(await run(true)).toEqual({ kind: "host-browser" });
});

// COMPAT(botChordsMemory): owner review of Chords bot Memory proposals.
const memoryRequest = {
  type: "bot.chords-memory.request",
  requestId: "memory-request",
  request: { action: "list", botId: "bot-a" },
} as SessionInboundMessage;
const memoryResult = { proposals: [], outcome: null, rereadRequired: false };

function memoryFixture(services: BotsSessionServices | undefined, ownerAllowed = () => true) {
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services,
    ownerAllowed,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  return { handler, emit };
}

test("Chords Memory review is delivered only to the current Owner of a host that mounted it", async () => {
  const execute = vi.fn(async () => memoryResult);
  const { handler, emit } = memoryFixture({
    chordsMemory: { kind: "bot-memory", execute },
  } as unknown as BotsSessionServices);
  await handler.dispatch(memoryRequest);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenCalledWith({
    type: "bot.chords-memory.response",
    payload: { requestId: "memory-request", result: memoryResult, error: null },
  });
});

test("an older host without the Memory mount never answers and advertises nothing", async () => {
  const { handler, emit } = memoryFixture({} as BotsSessionServices);
  await expect(handler.dispatch(memoryRequest)).rejects.toThrow("BOT_CHORDS_MEMORY_DENIED");
  expect(handler.allows("chordsMemory")).toBe(false);
  expect(emit).not.toHaveBeenCalled();
});

test("a non-Owner session is denied and the review service is never called", async () => {
  const execute = vi.fn(async () => memoryResult);
  const { handler, emit } = memoryFixture(
    { chordsMemory: { kind: "bot-memory", execute } } as unknown as BotsSessionServices,
    () => false,
  );
  await expect(handler.dispatch(memoryRequest)).rejects.toThrow("BOT_CHORDS_MEMORY_DENIED");
  expect(handler.allows("chordsMemory")).toBe(false);
  expect(execute).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
});

test("Owner authority lost while the review runs suppresses the reply", async () => {
  let allowed = true;
  const execute = vi.fn(async () => {
    allowed = false;
    return memoryResult;
  });
  const { handler, emit } = memoryFixture(
    { chordsMemory: { kind: "bot-memory", execute } } as unknown as BotsSessionServices,
    () => allowed,
  );
  await handler.dispatch(memoryRequest);
  expect(emit).not.toHaveBeenCalled();
});

test("review failures are reported as BOT_CHORDS_MEMORY codes and unknown errors are masked", async () => {
  const execute = vi
    .fn()
    .mockRejectedValueOnce(new Error("BOT_CHORDS_MEMORY_CONFLICT"))
    .mockRejectedValueOnce(new Error("ENOENT: secret path"));
  const { handler, emit } = memoryFixture({
    chordsMemory: { kind: "bot-memory", execute },
  } as unknown as BotsSessionServices);
  await handler.dispatch(memoryRequest);
  await handler.dispatch(memoryRequest);
  expect(emit.mock.calls.map(([message]) => message.payload.error)).toEqual([
    "BOT_CHORDS_MEMORY_CONFLICT",
    "BOT_CHORDS_MEMORY_UNAVAILABLE",
  ]);
});

// COMPAT(botRunReflection): the owner setting RPC and its capability flag.
test("run reflection setting is owner-only and the flag is true only while it is mounted", async () => {
  const execute = vi.fn(async () => ({
    enabled: false,
    thresholds: {},
    defaults: {},
  }));
  const emit = vi.fn();
  let allowed = true;
  const make = (services: BotsSessionServices) =>
    createBotsSessionHandler({
      services,
      ownerAllowed: () => allowed,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
  const mounted = make({ runReflection: { execute } } as unknown as BotsSessionServices);
  const unmounted = make({} as unknown as BotsSessionServices);
  const flag = (handler: ReturnType<typeof make>) =>
    botsSessionFeatureFlags({
      allowsBotPages: () => false,
      allowsBotCapability: handler.allows,
    }).botRunReflection;
  expect(flag(mounted)).toBe(true);
  expect(flag(unmounted)).toBe(false);

  const message = {
    type: "bot.run-reflection.request",
    requestId: "r1",
    request: { action: "get" },
  } as SessionInboundMessage;
  await mounted.dispatch(message);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(emit).toHaveBeenCalledWith({
    type: "bot.run-reflection.response",
    payload: { requestId: "r1", result: expect.any(Object), error: null },
  });

  // An unmounted host rejects the frame before any service exists.
  await expect(unmounted.dispatch(message)).rejects.toThrow("BOT_RUN_REFLECTION_DENIED");
  // A non-owner session never sees the capability and never reaches the service.
  allowed = false;
  expect(flag(mounted)).toBe(false);
  await expect(mounted.dispatch(message)).rejects.toThrow("BOT_RUN_REFLECTION_DENIED");
  expect(execute).toHaveBeenCalledTimes(1);
});

// COMPAT(botLook): the global look is a computer preference on the existing Bots pair.
test("the computer look reaches only the Owner and rides the Bots request", async () => {
  const execute = vi.fn(async () => ({ type: "look", look: "orb" }));
  const run = async (
    ownerAllowed: boolean,
    services: BotsSessionServices,
    lookRequest: { action: "set_look"; look: string } | { action: "get" },
  ) => {
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services,
      ownerAllowed: () => ownerAllowed,
      callerId: () => (ownerAllowed ? "owner-device" : "viewer"),
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    await handler.dispatch({
      type: "bot.bots.request",
      requestId: "r",
      request: lookRequest,
    } as SessionInboundMessage);
    return emit;
  };
  const emit = await run(true, { bots: {}, botLook: { execute } } as BotsSessionServices, {
    action: "set_look",
    look: "orb",
  });
  expect(execute).toHaveBeenCalledOnce();
  expect(emit).toHaveBeenCalledWith({
    type: "bot.bots.response",
    payload: { requestId: "r", result: { type: "look", look: "orb" }, error: null },
  });
  await expect(
    run(false, { bots: {}, botLook: { execute } } as BotsSessionServices, {
      action: "set_look",
      look: "orb",
    }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(execute).toHaveBeenCalledOnce();
  // A session without the store never mistakes an older Bots host for a look host.
  await expect(
    run(true, { bots: {} } as BotsSessionServices, { action: "set_look", look: "orb" }),
  ).rejects.toThrow("BOTS_UNAVAILABLE");
  // The document actions are unchanged: they still go to the Bots service.
  const document = { version: 1 as const, bots: [], spaces: [], projects: [], chats: [] };
  const get = vi.fn(async () => ({ type: "document", generation: 1, document }));
  const documentEmit = await run(
    true,
    { bots: { execute: get }, botLook: { execute } } as unknown as BotsSessionServices,
    { action: "get" },
  );
  expect(get).toHaveBeenCalledOnce();
  expect(documentEmit.mock.calls[0]?.[0].payload.result.type).toBe("document");
});

// COMPAT(botPetLibrary): a bot's pet choice is projected away for clients that predate it.
test("projects the bot mascot away for clients without the pet library", async () => {
  const document = {
    version: 1,
    bots: [{ id: "b", name: "B", instructions: "", spaceId: null, mascot: "mypet:abc" }],
    spaces: [],
    projects: [],
    chats: [],
  };
  const run = async (supported: boolean) => {
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: {
        bots: { execute: async () => ({ type: "document", generation: 1, document }) },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      supports: (feature) => feature === "botPetLibrary" && supported,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    await handler.dispatch({
      type: "bot.bots.request",
      requestId: "r",
      request: { action: "get" },
    } as SessionInboundMessage);
    return emit.mock.calls[0]![0].payload.result.document.bots[0];
  };
  expect(await run(false)).not.toHaveProperty("mascot");
  expect((await run(true)).mascot).toBe("mypet:abc");
});

// COMPAT(botHandoffNote): a bot's hand-off note is projected away for clients that predate it.
test("projects the bot hand-off note away for clients without it", async () => {
  const document = {
    version: 1,
    bots: [
      {
        id: "b",
        name: "B",
        instructions: "",
        spaceId: null,
        handoffNote: "Draft launches",
      },
    ],
    spaces: [],
    projects: [],
    chats: [],
  };
  const run = async (supported: boolean) => {
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: {
        bots: { execute: async () => ({ type: "document", generation: 1, document }) },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      supports: (feature) => feature === "botHandoffNote" && supported,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    await handler.dispatch({
      type: "bot.bots.request",
      requestId: "r",
      request: { action: "get" },
    } as SessionInboundMessage);
    return emit.mock.calls[0]![0].payload.result.document.bots[0];
  };
  expect(await run(false)).not.toHaveProperty("handoffNote");
  expect((await run(true)).handoffNote).toBe("Draft launches");
});

test("the pet library is owner only and answers with a typed error", async () => {
  const emit = vi.fn();
  const execute = vi.fn(async () => ({ type: "list", pets: [] }));
  const handler = createBotsSessionHandler({
    services: { pets: { execute, onChange: () => () => {} } } as unknown as BotsSessionServices,
    ownerAllowed: () => false,
    callerId: () => "viewer",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await expect(
    handler.dispatch({
      type: "bot.pets.request",
      requestId: "r",
      request: { action: "list" },
    } as SessionInboundMessage),
  ).rejects.toThrow("BOT_PETS_DENIED");
  expect(execute).not.toHaveBeenCalled();
});

test("a pet library change reaches only an Owner session that understands the event", () => {
  const listeners = new Set<() => void>();
  const pets = {
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const make = (options: { owner: boolean; supported: boolean }) => {
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: { pets } as unknown as BotsSessionServices,
      ownerAllowed: () => options.owner,
      supports: (feature) => feature === "botPetsChanged" && options.supported,
      callerId: () => "device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    return { emit, handler };
  };
  const capable = make({ owner: true, supported: true });
  const older = make({ owner: true, supported: false });
  const viewer = make({ owner: false, supported: true });
  for (const listener of listeners) listener();
  expect(capable.emit).toHaveBeenCalledWith({ type: "bot.pets.changed", payload: {} });
  expect(older.emit).not.toHaveBeenCalled();
  expect(viewer.emit).not.toHaveBeenCalled();
  capable.handler.dispose();
  expect(listeners.size).toBe(2);
});

test("person-level facts: a non-Owner session is denied before the service, an Owner session is served and revoked output is dropped", async () => {
  let allowed = false;
  let finish!: (value: unknown) => void;
  const execute = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const knowledge = vi.fn();
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      personMemory: { execute },
      knowledge: { execute: knowledge },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  const list = {
    type: "bot.knowledge.request",
    requestId: "facts",
    request: { action: "person_list" },
  } as const;
  expect(handler.allows("personMemory")).toBe(false);
  await expect(handler.dispatch(list)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  expect(execute).not.toHaveBeenCalled();
  expect(knowledge).not.toHaveBeenCalled();
  allowed = true;
  const pending = handler.dispatch(list);
  allowed = false;
  finish({ type: "person-facts", facts: [], limit: 40 });
  await pending;
  expect(emit).not.toHaveBeenCalled();
  allowed = true;
  const served = handler.dispatch(list);
  finish({ type: "person-facts", facts: [], limit: 40 });
  await served;
  expect(emit).toHaveBeenCalledWith({
    type: "bot.knowledge.response",
    payload: {
      requestId: "facts",
      result: { type: "person-facts", facts: [], limit: 40 },
      error: null,
    },
  });
  // Bot-scoped knowledge requests still go to the knowledge service, never to person facts.
  expect(knowledge).not.toHaveBeenCalled();
});

test("person-level facts: a service failure is reported with its diagnostic code", async () => {
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      personMemory: {
        execute: async () => {
          throw new Error("BOT_KNOWLEDGE_CONFLICT");
        },
      },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => true,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await handler.dispatch({
    type: "bot.knowledge.request",
    requestId: "x",
    request: { action: "person_delete", factId: "f", expectedRevision: "r" },
  });
  expect(emit).toHaveBeenCalledWith({
    type: "bot.knowledge.response",
    payload: { requestId: "x", result: null, error: "BOT_KNOWLEDGE_CONFLICT" },
  });
});

test("standing intents: a non-Owner session is denied before the service, an Owner is served, a failure carries its code", async () => {
  let allowed = false;
  const execute = vi.fn(async (_access: unknown, intentRequest: { action: string }) => {
    if (intentRequest.action === "intent_cancel") throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    return { type: "standing-intents", intents: [] };
  });
  const knowledge = vi.fn();
  const personMemory = vi.fn();
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      standingIntents: { execute },
      personMemory: { execute: personMemory },
      knowledge: { execute: knowledge },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  const list = {
    type: "bot.knowledge.request",
    requestId: "intents",
    request: { action: "intent_list" },
  } as const;
  expect(handler.allows("standingIntents")).toBe(false);
  await expect(handler.dispatch(list)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  expect(execute).not.toHaveBeenCalled();
  allowed = true;
  await handler.dispatch(list);
  expect(emit).toHaveBeenCalledWith({
    type: "bot.knowledge.response",
    payload: {
      requestId: "intents",
      result: { type: "standing-intents", intents: [] },
      error: null,
    },
  });
  await handler.dispatch({
    type: "bot.knowledge.request",
    requestId: "cancel",
    request: { action: "intent_cancel", intentId: "i1" },
  });
  expect(emit).toHaveBeenLastCalledWith({
    type: "bot.knowledge.response",
    payload: { requestId: "cancel", result: null, error: "BOT_KNOWLEDGE_UNAVAILABLE" },
  });
  // Neither person facts nor Bot-scoped knowledge ever sees an intent request.
  expect(personMemory).not.toHaveBeenCalled();
  expect(knowledge).not.toHaveBeenCalled();
});

// COMPAT(botTracking, ADR-0179): Trackings are Owner only; a Viewer session never reaches the service.
test("Tracking is owner only: a Viewer is denied before the service, an Owner is served, a revoked reply is dropped", async () => {
  let allowed = false;
  let finish!: (value: unknown) => void;
  const execute = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { tracking: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  const list = {
    type: "bot.tracking.request",
    requestId: "r",
    request: { action: "list" },
  } as SessionInboundMessage;
  await expect(handler.dispatch(list)).rejects.toThrow("BOT_TRACKING_DENIED");
  expect(execute).not.toHaveBeenCalled();
  allowed = true;
  const pending = handler.dispatch(list);
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ actor: "owner" }), {
    action: "list",
  });
  allowed = false;
  finish({ type: "list", trackings: [] });
  await pending;
  expect(emit).not.toHaveBeenCalled();
});

test("Tracking: the service refuses an agent access and a typed error reaches the Owner", async () => {
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      tracking: {
        execute: async () => {
          throw new Error("BOT_TRACKING_LIMIT");
        },
      },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => true,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await handler.dispatch({
    type: "bot.tracking.request",
    requestId: "r",
    request: { action: "list" },
  } as SessionInboundMessage);
  expect(emit).toHaveBeenCalledWith({
    type: "bot.tracking.response",
    payload: { requestId: "r", result: null, error: "BOT_TRACKING_LIMIT" },
  });
});

test("the botTracking flag is on only for an Owner session that has the service", () => {
  const flags = (owner: boolean, mounted: boolean) =>
    botsSessionFeatureFlags({
      allowsBotPages: () => owner,
      allowsBotCapability: (feature) => owner && (feature !== "tracking" || mounted),
    }).botTracking;
  expect(flags(true, true)).toBe(true);
  expect(flags(true, false)).toBe(false);
  expect(flags(false, true)).toBe(false);
});

test("Teach a Bot: a non-Owner session is denied the decision and the taught record before the service", async () => {
  const f = fixture();
  f.deny();
  const taught = {
    type: "bot.knowledge.request",
    requestId: "teach",
    request: {
      action: "record_research",
      agentId: "agent",
      requestId: "teach-1",
      draft: {
        title: "Taught",
        query: "Owner teaching: Taught",
        brief: "Greet customers by first name.",
        sources: [],
        status: "partial",
        limitations: ["Taught by the Owner; not independently verified."],
        errorCode: null,
      },
    },
  } as const;
  const decide = {
    type: "bot.knowledge.request",
    requestId: "decide",
    request: {
      action: "decide_proposal",
      agentId: "agent",
      proposalId: "proposal",
      expectedDigest: "a".repeat(64),
      decision: "approve",
    },
  } as const;
  await expect(f.handler.dispatch(taught)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  await expect(f.handler.dispatch(decide)).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
  expect(f.execute).not.toHaveBeenCalled();
  expect(f.emit).not.toHaveBeenCalled();
});

// COMPAT(agUiProviders, ADR-0183): AG-UI endpoints are Owner only; a Viewer or agent never reaches the service.
test("AG-UI endpoints are owner only: a non-Owner is denied before the service, the Owner is served as the owner actor", async () => {
  let allowed = false;
  const execute = vi.fn(async () => ({ type: "providers", providers: [] }));
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { agUi: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  const list = {
    type: "agui.providers.manage.request",
    requestId: "r",
    request: { action: "list" },
  } as SessionInboundMessage;
  await expect(handler.dispatch(list)).rejects.toThrow("AGUI_DENIED");
  expect(execute).not.toHaveBeenCalled();
  allowed = true;
  await handler.dispatch(list);
  expect(execute).toHaveBeenCalledWith("owner", { action: "list" });
  expect(emit).toHaveBeenCalledWith({
    type: "agui.providers.manage.response",
    payload: { requestId: "r", result: { type: "providers", providers: [] }, error: null },
  });
});

test("AG-UI endpoints: a host error reaches the Owner as its code only, and anything else is unavailable", async () => {
  const emit = vi.fn();
  const failing = (message: string) =>
    createBotsSessionHandler({
      services: {
        agUi: {
          execute: async () => {
            throw new Error(message);
          },
        },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      callerId: () => "device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
  const message = {
    type: "agui.providers.manage.request",
    requestId: "r",
    request: { action: "set_key", id: "ag-ui-a", key: "sk-secret-value" },
  } as SessionInboundMessage;
  await failing("AGUI_CONFIG_INVALID").dispatch(message);
  await failing("could not write /home/me/sk-secret-value").dispatch(message);
  expect(emit.mock.calls.map(([sent]) => sent.payload.error)).toEqual([
    "AGUI_CONFIG_INVALID",
    "AGUI_UNAVAILABLE",
  ]);
  expect(JSON.stringify(emit.mock.calls)).not.toContain("sk-secret-value");
});

test("the agUiProviders flag is on only for an Owner session that has the service", () => {
  const flags = (owner: boolean, mounted: boolean) =>
    botsSessionFeatureFlags({
      allowsBotPages: () => owner,
      allowsBotCapability: (feature) => owner && (feature !== "agUi" || mounted),
    }).agUiProviders;
  expect(flags(true, true)).toBe(true);
  expect(flags(true, false)).toBe(false);
  expect(flags(false, true)).toBe(false);
});

// COMPAT(eventTriggers, ADR-0184): event triggers are Owner only; a Viewer or agent never reaches the service.
test("event triggers are owner only: a non-Owner is denied before the service, the Owner is served as the owner actor", async () => {
  let allowed = false;
  const execute = vi.fn(async () => ({ type: "triggers", triggers: [] }));
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: { eventTriggers: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => allowed,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  const list = {
    type: "event.triggers.manage.request",
    requestId: "r",
    request: { action: "list" },
  } as SessionInboundMessage;
  await expect(handler.dispatch(list)).rejects.toThrow("EVENT_TRIGGER_DENIED");
  expect(execute).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
  allowed = true;
  await handler.dispatch(list);
  expect(execute).toHaveBeenCalledWith("owner", { action: "list" });
  expect(emit).toHaveBeenCalledWith({
    type: "event.triggers.manage.response",
    payload: { requestId: "r", result: { type: "triggers", triggers: [] }, error: null },
  });
});

test("event triggers: a host error reaches the Owner as its code only, and a secret never does", async () => {
  const emit = vi.fn();
  const failing = (message: string) =>
    createBotsSessionHandler({
      services: {
        eventTriggers: {
          execute: async () => {
            throw new Error(message);
          },
        },
      } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      callerId: () => "device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
  const message = {
    type: "event.triggers.manage.request",
    requestId: "r",
    request: { action: "set_secret", id: "task", secret: "vendor-secret-0123" },
  } as SessionInboundMessage;
  await failing("EVENT_TRIGGER_NOT_FOUND").dispatch(message);
  await failing("could not write vendor-secret-0123").dispatch(message);
  expect(emit.mock.calls.map(([sent]) => sent.payload.error)).toEqual([
    "EVENT_TRIGGER_NOT_FOUND",
    "EVENT_TRIGGER_UNAVAILABLE",
  ]);
  expect(JSON.stringify(emit.mock.calls)).not.toContain("vendor-secret-0123");
});

test("the eventTriggers flag is on only for an Owner session that has the service", () => {
  const flags = (owner: boolean, mounted: boolean) =>
    botsSessionFeatureFlags({
      allowsBotPages: () => owner,
      allowsBotCapability: (feature) => owner && (feature !== "eventTriggers" || mounted),
    }).eventTriggers;
  expect(flags(true, true)).toBe(true);
  expect(flags(true, false)).toBe(false);
  expect(flags(false, true)).toBe(false);
});

test("bot run target is advertised only when a Cloud placement can actually run", () => {
  const flags = (services: Record<string, unknown>) =>
    botsSessionFeatureFlags({
      allowsBotPages: () => false,
      allowsBotCapability: (feature) => feature in services,
      supports: () => true,
    });
  expect(flags({ runtime: {}, botCloudRun: { available: true } }).botRunTarget).toBe(true);
  expect(flags({ runtime: {} }).botRunTarget).toBe(false);
});
