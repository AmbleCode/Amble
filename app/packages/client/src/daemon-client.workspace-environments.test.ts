import { afterEach, expect, test, vi } from "vitest";
import {
  WorkspaceEnvironmentsRequestSchema,
  type EnvironmentSnapshot,
} from "@getpaseo/protocol/workspace-environments";
import { validateWSOutboundMessage } from "@getpaseo/protocol/validation/ws-outbound";
import { DaemonClient, type DaemonTransport } from "./daemon-client.js";

// Load the real validator with fixture modules, before the per-case runtime clock.
// The client still performs its real connect, transport, validation and correlation.
void validateWSOutboundMessage;

const clients: DaemonClient[] = [];
const scope = { projectId: "approved-project", workspaceId: "approved-workspace" };
const snapshot: EnvironmentSnapshot = {
  kind: "snapshot",
  catalog: { version: 1, recipes: [] },
  contents: '{"version":1,"recipes":[]}',
  catalogHash: "a".repeat(64),
  runtime: null,
  diagnostic: null,
};

// Substitute only the transport. The real client owns handshake, JSON decoding,
// canonical/AOT validation, request adaptation, correlation and public results.
function peer() {
  const opens = new Set<() => void>();
  let resolveOpenRegistration!: () => void;
  const openRegistered = new Promise<void>((resolve) => {
    resolveOpenRegistration = resolve;
  });
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const sent: string[] = [];
  const transport: DaemonTransport = {
    send(data) {
      if (typeof data === "string") sent.push(data);
    },
    close: vi.fn(),
    onOpen(handler) {
      opens.add(handler);
      resolveOpenRegistration();
      return () => {
        opens.delete(handler);
      };
    },
    onMessage(handler) {
      messages.add(handler);
      return () => {
        messages.delete(handler);
      };
    },
    onClose: () => () => undefined,
    onError: () => () => undefined,
  };
  const receive = (frame: unknown) => {
    for (const handler of messages) handler(JSON.stringify(frame), false);
  };
  return {
    transport,
    opens,
    openRegistered,
    open() {
      for (const handler of opens) handler();
    },
    receive,
    respond(payload: unknown) {
      receive({ type: "session", message: { type: "workspace.environments.response", payload } });
    },
    requests() {
      return sent.flatMap((raw) => {
        const frame: unknown = JSON.parse(raw);
        if (!frame || typeof frame !== "object" || !("message" in frame)) return [];
        const parsed = WorkspaceEnvironmentsRequestSchema.safeParse(frame.message);
        return parsed.success ? [parsed.data] : [];
      });
    },
  };
}

async function connectedClient(ownedSubscriptions = true) {
  const remote = peer();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "environment-transport-fixture",
    transportFactory: () => remote.transport,
    reconnect: { enabled: false },
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  });
  clients.push(client);
  // Cold validator loading belongs to the client's existing connect deadline.
  // Observe the actual transport registration, and handle connect rejection even
  // if setup exits early and afterEach closes the still-connecting client.
  const connecting = outcome(client.connect());
  const readiness = await Promise.race([
    remote.openRegistered.then(() => ({ kind: "registered" as const })),
    connecting.then((result) => ({ kind: "connection" as const, result })),
  ]);
  if (readiness.kind === "connection") {
    if (!readiness.result.ok)
      throw new Error("Client connection failed before transport registration", {
        cause: readiness.result.error,
      });
    throw new Error("Client connected before transport registration");
  }
  expect(remote.opens.size).toBe(1);
  remote.open();
  remote.receive({
    type: "session",
    message: {
      type: "status",
      payload: {
        status: "server_info",
        serverId: "environment-fixture",
        hostname: null,
        version: null,
        features: { workspaceEnvironments: true, ownedSubscriptions },
      },
    },
  });
  const connected = await connecting;
  if (!connected.ok)
    throw new Error("Client connection failed during handshake", { cause: connected.error });
  expect(client.getConnectionState().status).toBe("connected");
  expect(client.getLastServerInfoMessage()?.features?.workspaceEnvironments).toBe(true);
  return { client, remote };
}

function outcome<T>(promise: Promise<T>) {
  return promise.then(
    (data) => ({ ok: true as const, data }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

test.each([true, false])(
  "a real boolean-ok snapshot reaches the public client with ownedSubscriptions=%s",
  async (ownedSubscriptions) => {
    const { client, remote } = await connectedClient(ownedSubscriptions);
    const result = outcome(client.workspaceEnvironments(scope, { kind: "list" }));
    await vi.waitFor(() => expect(remote.requests()).toHaveLength(1));
    const [request] = remote.requests();
    if (!request) throw new Error("Environment request was not sent");
    expect(request).toMatchObject({
      type: "workspace.environments.request",
      scope,
      command: { kind: "list" },
    });

    remote.respond({ requestId: request.requestId, ok: true, data: snapshot });
    expect(await result).toEqual({ ok: true, data: snapshot });
    expect(remote.requests()).toHaveLength(1);
  },
);

test("a real boolean-false denial retains the feature error instead of becoming invalid_response", async () => {
  const { client, remote } = await connectedClient();
  const result = outcome(client.workspaceEnvironments(scope, { kind: "list" }));
  await vi.waitFor(() => expect(remote.requests()).toHaveLength(1));
  const [request] = remote.requests();
  if (!request) throw new Error("Environment request was not sent");

  remote.respond({
    requestId: request.requestId,
    ok: false,
    error: { code: "ENVIRONMENT_DENIED", message: "Access to this environment was denied." },
  });
  const settled = await result;
  expect(settled.ok).toBe(false);
  if (settled.ok) throw new Error("Denied environment request unexpectedly succeeded");
  expect(settled.error).toMatchObject({
    code: "ENVIRONMENT_DENIED",
    message: "Access to this environment was denied.",
  });
  expect(remote.requests()).toHaveLength(1);
});

const malformed = [
  {
    name: "string true discriminator",
    payload: (requestId: string) => ({ requestId, ok: "true", data: snapshot }),
  },
  {
    name: "string false discriminator",
    payload: (requestId: string) => ({
      requestId,
      ok: "false",
      error: { code: "ENVIRONMENT_DENIED", message: "Fixture denial" },
    }),
  },
  {
    name: "malformed snapshot hash",
    payload: (requestId: string) => ({
      requestId,
      ok: true,
      data: { ...snapshot, catalogHash: "invalid" },
    }),
  },
  {
    name: "unknown response payload key",
    payload: (requestId: string) => ({ requestId, ok: true, data: snapshot, unexpected: true }),
  },
  {
    name: "unknown snapshot key",
    payload: (requestId: string) => ({
      requestId,
      ok: true,
      data: { ...snapshot, unexpected: true },
    }),
  },
];

test.each(malformed)("the real receive path denies $name", async ({ payload }) => {
  const { client, remote } = await connectedClient();
  const result = outcome(client.workspaceEnvironments(scope, { kind: "list" }));
  await vi.waitFor(() => expect(remote.requests()).toHaveLength(1));
  const [request] = remote.requests();
  if (!request) throw new Error("Environment request was not sent");

  remote.respond(payload(request.requestId));
  const settled = await result;
  expect(settled.ok).toBe(false);
  if (settled.ok) throw new Error("Malformed environment response unexpectedly succeeded");
  expect(settled.error).toMatchObject({
    code: "invalid_response",
    requestId: request.requestId,
    responseType: "workspace.environments.response",
  });
  expect(remote.requests()).toHaveLength(1);
});

test("unknown and other live request IDs cannot satisfy a list before its correct reply", async () => {
  const { client, remote } = await connectedClient();
  let firstSettled = false;
  const first = outcome(client.workspaceEnvironments(scope, { kind: "list" })).then((result) => {
    firstSettled = true;
    return result;
  });
  const otherScope = { ...scope, workspaceId: "other-approved-workspace" };
  const second = outcome(client.workspaceEnvironments(otherScope, { kind: "list" }));
  await vi.waitFor(() => expect(remote.requests()).toHaveLength(2));
  const [firstRequest, secondRequest] = remote.requests();
  if (!firstRequest || !secondRequest) throw new Error("Both scoped requests must be sent");
  expect(firstRequest.requestId).not.toBe(secondRequest.requestId);
  const otherSnapshot: EnvironmentSnapshot = {
    ...snapshot,
    catalogHash: "b".repeat(64),
    contents: '{ "version": 1, "recipes": [] }',
  };
  remote.respond({ requestId: "unknown-fixture-request", ok: true, data: otherSnapshot });
  remote.respond({ requestId: secondRequest.requestId, ok: true, data: otherSnapshot });
  // A second genuine completion is a receive-path barrier, without sleeping or
  // advancing the first request's timeout to infer that it stayed pending.
  expect(await second).toEqual({ ok: true, data: otherSnapshot });
  expect(firstSettled).toBe(false);

  remote.respond({ requestId: firstRequest.requestId, ok: true, data: snapshot });
  expect(await first).toEqual({ ok: true, data: snapshot });
  expect(remote.requests()).toHaveLength(2);
});
