import { expect, test, vi } from "vitest";
import type { ProviderSnapshotEntry } from "../../../server/agent/agent-sdk-types.js";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import { createAmbleRoutingSession } from "./session.js";
import type { AmbleRoutingRequest, AmbleRoutingService } from "./service.js";

function service(overrides: Partial<AmbleRoutingService> = {}): AmbleRoutingService {
  return {
    handle: vi.fn(() => ({ type: "amble.routing.list.get.response", payload: {} })),
    providerEntry: vi.fn(() => ({ id: "amble-routing" }) as unknown as ProviderSnapshotEntry),
    ...overrides,
  } as unknown as AmbleRoutingService;
}

function listRequest(): AmbleRoutingRequest {
  return { type: "amble.routing.list.get.request", requestId: "r1" } as AmbleRoutingRequest;
}

function saveRequest(): AmbleRoutingRequest {
  return {
    type: "amble.routing.list.save.request",
    requestId: "r2",
    list: [],
    expectedRevision: 0,
  } as unknown as AmbleRoutingRequest;
}

function setup(options: { service?: AmbleRoutingService; authorized?: boolean } = {}) {
  const emitted: SessionOutboundMessage[] = [];
  const refreshProviderCatalog = vi.fn();
  const session = createAmbleRoutingSession({
    service: options.service,
    authorized: () => options.authorized !== false,
    canCreate: () => true,
    emit: (message) => emitted.push(message),
    refreshProviderCatalog,
  });
  return { session, emitted, refreshProviderCatalog };
}

test("a session without the routing service never allows access", () => {
  const { session } = setup();
  expect(session.allows()).toBe(false);
  expect(session.providerEntry()).toBeNull();
});

test("refuses a routing RPC when owner authority is gone", () => {
  const routing = service();
  const { session, emitted } = setup({ service: routing, authorized: false });
  session.handle(listRequest());
  expect(routing.handle).not.toHaveBeenCalled();
  expect(emitted).toEqual([
    {
      type: "rpc_error",
      payload: {
        requestId: "r1",
        requestType: "amble.routing.list.get.request",
        code: "permission_denied",
        error: "Amble Routing requires computer management access.",
      },
    },
  ]);
});

test("emits the service response and refreshes the picker only after a save", () => {
  const response = { type: "amble.routing.list.get.response", payload: { requestId: "r1" } };
  const routing = service({ handle: vi.fn(() => response) });
  const { session, emitted, refreshProviderCatalog } = setup({ service: routing });
  session.handle(listRequest());
  expect(emitted.at(-1)).toBe(response);
  expect(refreshProviderCatalog).not.toHaveBeenCalled();

  session.handle(saveRequest());
  expect(refreshProviderCatalog).toHaveBeenCalledOnce();
});

test("offers the provider entry only to sessions that may create chats", () => {
  const routing = service();
  const emitted: SessionOutboundMessage[] = [];
  const entry = { id: "amble-routing" } as unknown as ProviderSnapshotEntry;
  const session = createAmbleRoutingSession({
    service: routing,
    authorized: () => true,
    canCreate: () => false,
    emit: (message) => emitted.push(message),
    refreshProviderCatalog: () => undefined,
  });
  expect(session.providerEntry()).toBeNull();

  const allowedEntry = createAmbleRoutingSession({
    service: service({ providerEntry: vi.fn(() => entry) }),
    authorized: () => true,
    canCreate: () => true,
    emit: () => undefined,
    refreshProviderCatalog: () => undefined,
  });
  expect(allowedEntry.providerEntry()).toBe(entry);
});
