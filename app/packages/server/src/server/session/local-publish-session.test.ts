import { expect, it, vi } from "vitest";
import { LocalPublishSession } from "./local-publish-session.js";
import {
  LOCAL_PUBLISH_CODES,
  localPublishMessage,
  type LocalPublishOperation,
} from "@getpaseo/protocol/local-publish";
const request = {
  type: "publish.local.request",
  operation: "inspect",
  requestId: "r",
  workspaceId: "w",
} as const;
const result = { snapshot: { workspaceId: "w", revision: 0, apps: [], suggestions: [] } };

it("does not invoke an owner operation without current authority", async () => {
  const manage = vi.fn();
  const emit = vi.fn();
  await new LocalPublishSession({ service: { manage }, canManage: () => false, emit }).handle(
    request,
  );
  expect(manage).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: LOCAL_PUBLISH_CODES.SCOPE_DENIED }),
    }),
  );
});
it("returns correlated status through the one injected owner", async () => {
  const manage = vi.fn(async () => result);
  const emit = vi.fn();
  await new LocalPublishSession({ service: { manage }, canManage: () => true, emit }).handle(
    request,
  );
  expect(manage).toHaveBeenCalledWith(
    { operation: "inspect", workspaceId: "w" },
    { assertAuthorized: expect.any(Function) },
  );
  expect(emit).toHaveBeenCalledWith({
    type: "publish.local.response",
    payload: { ...result, workspaceId: "w", operation: "inspect", requestId: "r" },
  });
});
it("rechecks delayed mutations and suppresses success after authority withdrawal", async () => {
  let allowed = true;
  let mutated = false;
  const emit = vi.fn();
  const service = {
    manage: vi.fn(
      async (_input: LocalPublishOperation, authority?: { assertAuthorized?: () => void }) => {
        await Promise.resolve();
        allowed = false;
        authority?.assertAuthorized?.();
        mutated = true;
        return result;
      },
    ),
  };
  await new LocalPublishSession({ service, canManage: () => allowed, emit }).handle(request);
  expect(mutated).toBe(false);
  expect(emit.mock.calls.every(([message]) => message.type === "rpc_error")).toBe(true);
});
it.each([
  undefined,
  {
    manage: async () => {
      throw new Error("secret /private/path stderr");
    },
  },
])("reports unavailable without leaking arbitrary failures", async (service) => {
  const emit = vi.fn();
  await new LocalPublishSession({ service, canManage: () => true, emit }).handle(request);
  expect(emit.mock.calls[0]?.[0].payload.error).toBe(
    localPublishMessage(LOCAL_PUBLISH_CODES.UNAVAILABLE),
  );
});
