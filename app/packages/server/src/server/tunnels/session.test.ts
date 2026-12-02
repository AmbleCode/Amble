import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { SessionDelivery } from "../session/owned-subscriptions/index.js";
import { TunnelSession } from "./session.js";

const open = {
  type: "tunnel.exposure.open.request",
  requestId: "request-1",
  id: "exposure-1",
  providerId: "cloudflared",
  host: "127.0.0.1",
  port: 3000,
} as const;

function harness(mayOpen: boolean) {
  const expose = vi.fn(async () => ({ id: "exposure-1" }) as never);
  const close = vi.fn(async () => true);
  const emitted: SessionOutboundMessage[] = [];
  const session = new TunnelSession(
    { expose, close, listProviders: vi.fn(), listExposures: vi.fn(), subscribe: vi.fn() },
    { requestSignal: new AbortController().signal } as unknown as SessionDelivery,
    (message) => emitted.push(message),
    () => mayOpen,
  );
  return { session, expose, close, emitted };
}

test("a connected device cannot publish a port of this computer", async () => {
  const { session, expose, emitted } = harness(false);

  await session.dispatch(open);

  expect(expose).not.toHaveBeenCalled();
  expect(emitted).toMatchObject([
    { type: "rpc_error", payload: { requestId: "request-1", code: "local_owner_required" } },
  ]);
});

test("a connected device can still close an exposure", async () => {
  const { session, close } = harness(false);

  await session.dispatch({
    type: "tunnel.exposure.close.request",
    requestId: "request-2",
    exposureId: "exposure-1",
  });

  expect(close).toHaveBeenCalledWith("exposure-1");
});

test("this computer's own owner can open an exposure", async () => {
  const { session, expose } = harness(true);

  await session.dispatch(open);

  expect(expose).toHaveBeenCalledOnce();
});
