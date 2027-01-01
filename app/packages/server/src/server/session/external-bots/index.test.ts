// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, expect, test } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { ExternalConnectorService } from "../../../features/agent-session/bots/external-connector/service.js";
import { createExternalBotsSessionHandler } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function handler(
  options: {
    withService?: boolean;
    current?: () => boolean;
    tunnels?: boolean;
    local?: boolean;
  } = {},
) {
  let service: ExternalConnectorService | undefined;
  if (options.withService !== false) {
    const directory = await createTempDir("amble-external-session-", { cleanup: "manual" });
    cleanups.push(() => removeTempDir(directory));
    const tunnel = {
      reconcile: async () => {},
      status: () => null,
      origin: () => null,
      close: async () => {},
    };
    service = new ExternalConnectorService({ directory, autoProcessDeliveries: false, tunnel });
    await service.start();
    cleanups.push(() => service!.dispose());
  }
  const emitted: SessionOutboundMessage[] = [];
  let current = options.current ?? (() => true);
  const dispatch = createExternalBotsSessionHandler({
    canManageTunnels: () => options.tunnels ?? true,
    isLocalConnection: () => options.local ?? true,
    ...(service ? { service } : {}),
    emit: (message) => emitted.push(message),
    active: () => true,
    captureManagement: () => ({
      assertCurrent() {
        if (!current()) throw new Error("stale");
      },
    }),
  });
  return {
    service,
    emitted,
    dispatch,
    setCurrent: (value: boolean) => {
      current = () => value;
    },
  };
}

test("owner management messages configure, create, assign and answer through the handler", async () => {
  const { emitted, dispatch } = await handler();
  await dispatch({
    type: "external-bots.request",
    requestId: "r1",
    request: {
      action: "configure",
      enabled: true,
      publicBaseUrl: "https://amble.example",
    },
  });
  expect(emitted.at(-1)).toMatchObject({
    type: "external-bots.response",
    payload: { requestId: "r1", error: null, result: { enabled: true } },
  });
  await dispatch({
    type: "external-bots.request",
    requestId: "r2",
    request: { action: "create_bot", name: "Researcher", vendor: "grok-bot" },
  });
  const created = emitted.at(-1) as Extract<
    SessionOutboundMessage,
    { type: "external-bots.response" }
  >;
  expect(created.payload.error).toBeNull();
  const result = created.payload.result as { bot: { id: string }; token: string };
  expect(result.token).toMatch(/^amble_eb_/u);
  await dispatch({
    type: "external-bots.request",
    requestId: "r3",
    request: {
      action: "assign_task",
      botId: result.bot.id,
      title: "Check report",
      instructions: "Summarise the report.",
    },
  });
  expect(emitted.at(-1)).toMatchObject({
    type: "external-bots.response",
    payload: { requestId: "r3", error: null },
  });
  await dispatch({
    type: "external-bots.request",
    requestId: "r4",
    request: { action: "status" },
  });
  expect(emitted.at(-1)).toMatchObject({
    type: "external-bots.response",
    payload: {
      result: {
        enabled: true,
        publicBaseUrl: "https://amble.example",
        bots: [{ name: "Researcher", wakeMethod: "check-in" }],
      },
    },
  });
});

test("handler returns stable errors, drops stale management emits, and ignores other messages", async () => {
  const missing = await handler({ withService: false });
  const request = missing.dispatch({
    type: "external-bots.request",
    requestId: "r1",
    request: { action: "status" },
  });
  expect(request).toBeInstanceOf(Promise);
  await request;
  expect(missing.emitted.at(-1)).toMatchObject({
    type: "external-bots.response",
    payload: { requestId: "r1", result: null, error: "EXTERNAL_BOTS_UNAVAILABLE" },
  });
  expect(
    missing.dispatch({
      type: "a2a.status.request",
      requestId: "other",
    } as never),
  ).toBeUndefined();

  const { emitted, dispatch, setCurrent } = await handler();
  setCurrent(false);
  const promise = dispatch({
    type: "external-bots.request",
    requestId: "r2",
    request: { action: "status" },
  });
  expect(promise).toBeInstanceOf(Promise);
  await expect(promise).rejects.toThrow("stale");
  expect(emitted).toHaveLength(0);

  setCurrent(true);
  await dispatch({
    type: "external-bots.request",
    requestId: "r3",
    request: { action: "remove_bot", botId: "ebot_missing" },
  });
  expect(emitted.at(-1)).toMatchObject({
    type: "external-bots.response",
    payload: { requestId: "r3", result: null, error: "EXTERNAL_BOTS_NOT_FOUND" },
  });
});

test("putting the connector on the internet needs the network permission", async () => {
  const { dispatch, emitted, service } = await handler({ tunnels: false });
  await dispatch({
    type: "external-bots.request",
    requestId: "tunnel",
    request: { action: "configure", enabled: true, tunnelProviderId: "tailscale-funnel" },
  });
  expect(emitted[0]).toMatchObject({ payload: { error: "EXTERNAL_BOTS_DENIED" } });
  expect((await service!.status()).enabled).toBe(false);
});

test("a saved tunnel cannot be turned back on without the network permission", async () => {
  const { dispatch, emitted, service } = await handler({ tunnels: false });
  await service!.configure({ enabled: false, tunnelProviderId: "tailscale-funnel" });
  const configure = (request: { enabled: boolean; publicBaseUrl?: string | null }) =>
    dispatch({
      type: "external-bots.request",
      requestId: "saved-tunnel",
      request: { action: "configure", ...request },
    });

  for (const request of [{ enabled: true }, { enabled: true, publicBaseUrl: null }]) {
    await configure(request);
    expect(emitted.at(-1)).toMatchObject({ payload: { error: "EXTERNAL_BOTS_DENIED" } });
    expect((await service!.status()).enabled).toBe(false);
  }
  await configure({ enabled: false });
  expect(emitted.at(-1)).toMatchObject({ payload: { error: null } });
  // Saving an address of one's own leaves the tunnel, so no network permission is involved.
  await configure({ enabled: true, publicBaseUrl: "https://amble.example" });
  expect(emitted.at(-1)).toMatchObject({ payload: { error: null } });
  expect(await service!.status()).toMatchObject({ enabled: true, tunnelProviderId: null });
});

test("only the computer itself can turn a built-in tunnel on, and any device can turn it off", async () => {
  const { dispatch, emitted, service } = await handler({ local: false });
  const send = async (
    request: Extract<SessionInboundMessage, { type: "external-bots.request" }>["request"],
  ) => {
    await dispatch({ type: "external-bots.request", requestId: "remote", request });
    return emitted.at(-1);
  };
  expect(
    await send({ action: "configure", enabled: true, tunnelProviderId: "tailscale-funnel" }),
  ).toMatchObject({ payload: { error: "EXTERNAL_BOTS_DENIED" } });
  expect((await service!.status()).tunnelProviderId).toBeNull();

  // Turned on at the computer, then off and (not) on again from the connected device.
  await service!.configure({ enabled: true, tunnelProviderId: "tailscale-funnel" });
  expect(await send({ action: "status" })).toMatchObject({
    payload: { result: { enabled: true, tunnelLocalOnly: true } },
  });
  expect(await send({ action: "configure", enabled: false })).toMatchObject({
    payload: { error: null },
  });
  expect(await send({ action: "configure", enabled: true })).toMatchObject({
    payload: { error: "EXTERNAL_BOTS_DENIED" },
  });
  expect((await service!.status()).enabled).toBe(false);
});
