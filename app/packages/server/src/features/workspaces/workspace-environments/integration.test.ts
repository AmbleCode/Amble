import { expect, test, vi } from "vitest";
import type { SessionInboundMessage } from "../../../server/messages.js";
import {
  createWorkspaceEnvironmentsSessionHandler,
  type WorkspaceEnvironmentsSessionHandlerPorts,
} from "./integration.js";

function request(): SessionInboundMessage {
  return {
    type: "workspace.environments.request",
    requestId: "r1",
    scope: { projectId: "p", workspaceId: "w" },
    command: { kind: "list" },
  } as unknown as SessionInboundMessage;
}

function host() {
  const handle = vi.fn(async () => undefined);
  const dispose = vi.fn(async () => undefined);
  const createSession = vi.fn(() => ({ handle, dispose }));
  return { createSession, handle, dispose };
}

function setup(options: { withHost?: boolean; authorized?: boolean } = {}) {
  const fake = host();
  const emitted: unknown[] = [];
  const ports: WorkspaceEnvironmentsSessionHandlerPorts = {
    host: options.withHost === false ? undefined : fake,
    sessionId: "session-1",
    authorized: () => options.authorized !== false,
    authorizeScope: async () => true,
    emit: (response) => emitted.push(response),
  };
  return { handler: createWorkspaceEnvironmentsSessionHandler(ports), fake, emitted };
}

test("a computer without the environments host ignores the request", () => {
  const { handler, fake } = setup({ withHost: false });
  expect(handler.available()).toBe(false);
  expect(handler.handles({ type: "workspace.environments.request" })).toBe(false);
  expect(handler.dispatch(request())).toBeUndefined();
  expect(fake.createSession).not.toHaveBeenCalled();
});

test("creates one handler lazily and reuses it", async () => {
  const { handler, fake } = setup();
  expect(handler.available()).toBe(true);
  expect(handler.handles({ type: "workspace.environments.request" })).toBe(true);
  await handler.dispatch(request());
  await handler.dispatch(request());
  expect(fake.createSession).toHaveBeenCalledOnce();
  expect(fake.handle).toHaveBeenCalledTimes(2);
  expect(fake.createSession).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId: "session-1", authorized: expect.any(Function) }),
  );
});

test("dispose is idempotent and needs no live grant", async () => {
  const { handler, fake } = setup();
  await handler.dispatch(request());
  await handler.dispose();
  expect(fake.dispose).toHaveBeenCalledOnce();
  await handler.dispose();
  expect(fake.dispose).toHaveBeenCalledOnce();
});
