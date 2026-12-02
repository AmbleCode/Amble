import { expect, test, vi } from "vitest";
import type { PreviewRtcEngineDaemonMessage } from "@getpaseo/protocol/preview-rtc";
import { PreviewRtcSessions } from "./rtc-sessions.js";

const target = { workspaceId: "workspace-one", scriptName: "web" };
const hostIdentity = { serverId: "host-one", daemonPublicKeyB64: "key" };

function fixture() {
  const sessions = new PreviewRtcSessions(hostIdentity);
  const ownerSource = {};
  const commands: PreviewRtcEngineDaemonMessage[] = [];
  sessions.registerEngine({ send: (message) => commands.push(message) });
  let authorized = true;
  const received = vi.fn();
  const open = sessions.open({
    principalId: "owner-one",
    ownerSource,
    target,
    authorized: async () => authorized,
    deliver: received,
    ended: vi.fn(),
  });
  return {
    sessions,
    ownerSource,
    commands,
    open,
    received,
    deny: () => {
      authorized = false;
    },
  };
}

test("exact principal and engine-only binding secret gate LAN preview channels", async () => {
  const f = fixture();
  await vi.waitFor(() => expect(f.commands).toHaveLength(1));
  const command = f.commands[0];
  if (command?.type !== "preview.rtc.engine.open.request") throw new Error("missing open");
  f.sessions.engineOpened(command.sessionId, true);
  expect(await f.open).toEqual({ status: "opened", sessionId: command.sessionId });
  const close = vi.fn();
  expect(
    await f.sessions.bindChannel({ sessionId: command.sessionId, secret: "wrong", close }),
  ).toBeNull();
  const binding = await f.sessions.bindChannel({
    sessionId: command.sessionId,
    secret: command.bindingSecret,
    close,
  });
  expect(binding).toMatchObject({ principalId: "owner-one", target });
  expect(
    await f.sessions.viewerSignal("other", f.ownerSource, command.sessionId, {
      kind: "answer",
      sdp: "v=0\r\n",
    }),
  ).toBe(false);
  expect(f.sessions.closeForViewer("other", f.ownerSource, command.sessionId)).toBe(false);
  expect(
    await f.sessions.viewerSignal("owner-one", {}, command.sessionId, {
      kind: "answer",
      sdp: "v=0\r\n",
    }),
  ).toBe(false);
  expect(f.sessions.closeForViewer("owner-one", {}, command.sessionId)).toBe(false);
  f.sessions.closeForPrincipal("owner-one");
  expect(close).toHaveBeenCalledTimes(1);
  expect(
    await f.sessions.bindChannel({
      sessionId: command.sessionId,
      secret: command.bindingSecret,
      close,
    }),
  ).toBeNull();
});

test("video attachment requires the same live principal and exact target", async () => {
  const f = fixture();
  await vi.waitFor(() => expect(f.commands).toHaveLength(1));
  const command = f.commands[0];
  if (command?.type !== "preview.rtc.engine.open.request") throw new Error("missing open");
  f.sessions.engineOpened(command.sessionId, true);
  await f.open;
  const request = { sessionId: command.sessionId, principalId: "owner-one", target };
  expect(await f.sessions.mayBindVideo(request)).toBe(true);
  expect(await f.sessions.mayBindVideo({ ...request, principalId: "other" })).toBe(false);
  expect(
    await f.sessions.mayBindVideo({
      ...request,
      target: { ...target, scriptName: "other" },
    }),
  ).toBe(false);
  f.deny();
  expect(await f.sessions.mayBindVideo(request)).toBe(false);
  f.sessions.close(command.sessionId);
  expect(await f.sessions.mayBindVideo(request)).toBe(false);
});

test("permission removal and non-host ICE close active RTC signaling", async () => {
  const f = fixture();
  await vi.waitFor(() => expect(f.commands).toHaveLength(1));
  const command = f.commands[0];
  if (command?.type !== "preview.rtc.engine.open.request") throw new Error("missing open");
  f.sessions.engineOpened(command.sessionId, true);
  await f.open;
  f.deny();
  expect(
    await f.sessions.viewerSignal("owner-one", f.ownerSource, command.sessionId, {
      kind: "answer",
      sdp: "v=0\r\n",
    }),
  ).toBe(false);
  expect(
    await f.sessions.bindChannel({
      sessionId: command.sessionId,
      secret: command.bindingSecret,
      close: vi.fn(),
    }),
  ).toBeNull();

  const next = fixture();
  await vi.waitFor(() => expect(next.commands).toHaveLength(1));
  const nextCommand = next.commands[0];
  if (nextCommand?.type !== "preview.rtc.engine.open.request") throw new Error("missing open");
  next.sessions.engineOpened(nextCommand.sessionId, true);
  await next.open;
  expect(
    await next.sessions.viewerSignal("owner-one", next.ownerSource, nextCommand.sessionId, {
      kind: "candidate",
      candidate: "candidate:1 1 udp 1 198.51.100.2 5000 typ relay",
    }),
  ).toBe(false);
  next.sessions.engineSignal(nextCommand.sessionId, {
    kind: "candidate",
    candidate: "candidate:1 1 udp 1 198.51.100.2 5000 typ srflx",
  });
  expect(
    await next.sessions.bindChannel({
      sessionId: nextCommand.sessionId,
      secret: nextCommand.bindingSecret,
      close: vi.fn(),
    }),
  ).toBeNull();
});

test("17 concurrent authorized opens reserve no more than 16 engine sessions", async () => {
  const sessions = new PreviewRtcSessions(hostIdentity);
  const commands: PreviewRtcEngineDaemonMessage[] = [];
  sessions.registerEngine({
    send: (message) => {
      commands.push(message);
      if (message.type === "preview.rtc.engine.open.request")
        sessions.engineOpened(message.sessionId, true);
    },
  });
  let permit!: () => void;
  const gate = new Promise<void>((resolve) => {
    permit = resolve;
  });
  const ended = vi.fn();
  const attempts = Array.from({ length: 17 }, (_, index) =>
    sessions.open({
      principalId: `owner-${index}`,
      ownerSource: {},
      target,
      authorized: async () => {
        await gate;
        return true;
      },
      deliver: vi.fn(),
      ended,
    }),
  );
  expect(commands).toHaveLength(0);
  permit();
  const results = await Promise.all(attempts);
  expect(results.filter((result) => result.status === "opened")).toHaveLength(16);
  expect(results.filter((result) => result.status === "denied")).toEqual([
    { status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" },
  ]);
  expect(
    commands.filter((message) => message.type === "preview.rtc.engine.open.request"),
  ).toHaveLength(16);
  const oneOpened = results.find((result) => result.status === "opened");
  if (!oneOpened || oneOpened.status !== "opened") throw new Error("missing admitted session");
  sessions.close(oneOpened.sessionId);
  const replacement = await sessions.open({
    principalId: "replacement",
    ownerSource: {},
    target,
    authorized: async () => true,
    deliver: vi.fn(),
    ended,
  });
  expect(replacement.status).toBe("opened");
  sessions.closeAll();
  expect(ended).toHaveBeenCalledTimes(17);
});

test("permission denial and failed engine open leave no reserved RTC session", async () => {
  const sessions = new PreviewRtcSessions(hostIdentity);
  let failNext = true;
  const commands: PreviewRtcEngineDaemonMessage[] = [];
  sessions.registerEngine({
    send: (message) => {
      commands.push(message);
      if (message.type !== "preview.rtc.engine.open.request") return;
      if (failNext) {
        failNext = false;
        throw new Error("engine unavailable");
      }
      sessions.engineOpened(message.sessionId, true);
    },
  });
  const ended = vi.fn();
  const open = (authorized: () => Promise<boolean>) =>
    sessions.open({
      principalId: "owner",
      ownerSource: {},
      target,
      authorized,
      deliver: vi.fn(),
      ended,
    });
  expect(await open(async () => false)).toEqual({
    status: "denied",
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(commands).toHaveLength(0);
  expect(await open(async () => true)).toEqual({
    status: "denied",
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  expect(ended).toHaveBeenCalledOnce();
  const admitted = await Promise.all(Array.from({ length: 16 }, () => open(async () => true)));
  expect(admitted.every((result) => result.status === "opened")).toBe(true);
  sessions.closeAll();
});

test("a slow Electron peer can open after five seconds, while the bounded deadline retires a stalled peer", async () => {
  vi.useFakeTimers();
  try {
    const sessions = new PreviewRtcSessions(hostIdentity);
    const commands: PreviewRtcEngineDaemonMessage[] = [];
    sessions.registerEngine({ send: (message) => commands.push(message) });
    const ended = vi.fn();
    const authorized = vi.fn(async () => true);
    const open = () =>
      sessions.open({
        principalId: "owner",
        ownerSource: {},
        target,
        authorized,
        deliver: vi.fn(),
        ended,
      });

    const slow = open();
    await vi.advanceTimersByTimeAsync(0);
    const first = commands.find((message) => message.type === "preview.rtc.engine.open.request");
    if (!first || first.type !== "preview.rtc.engine.open.request")
      throw new Error("missing first open");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(ended).not.toHaveBeenCalled();
    sessions.engineOpened(first.sessionId, true);
    expect(await slow).toEqual({ status: "opened", sessionId: first.sessionId });
    sessions.close(first.sessionId);

    const stalled = open();
    await vi.advanceTimersByTimeAsync(0);
    const second = commands.filter(
      (message) => message.type === "preview.rtc.engine.open.request",
    )[1];
    if (!second || second.type !== "preview.rtc.engine.open.request")
      throw new Error("missing second open");
    await vi.advanceTimersByTimeAsync(11_999);
    expect(ended).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await stalled).toEqual({ status: "denied", code: "PREVIEW_ACCESS_UNAVAILABLE" });
    expect(ended).toHaveBeenCalledTimes(2);
    expect(commands).toContainEqual({
      type: "preview.rtc.engine.stop",
      payload: { sessionId: second.sessionId },
    });
    sessions.engineOpened(second.sessionId, true);
    expect(
      await sessions.bindChannel({
        sessionId: second.sessionId,
        secret: second.bindingSecret,
        close: vi.fn(),
      }),
    ).toBeNull();
    expect(authorized.mock.calls.length).toBeGreaterThan(2);
    sessions.closeAll();
  } finally {
    vi.useRealTimers();
  }
});

test("65 concurrent authorized IPC binds reserve at most 64 channels", async () => {
  const sessions = new PreviewRtcSessions(hostIdentity);
  let openCommand:
    | Extract<PreviewRtcEngineDaemonMessage, { type: "preview.rtc.engine.open.request" }>
    | undefined;
  sessions.registerEngine({
    send: (message) => {
      if (message.type === "preview.rtc.engine.open.request") {
        openCommand = message;
        sessions.engineOpened(message.sessionId, true);
      }
    },
  });
  let gate: Promise<void> | null = null;
  const result = await sessions.open({
    principalId: "owner",
    ownerSource: {},
    target,
    authorized: async () => {
      await gate;
      return true;
    },
    deliver: vi.fn(),
    ended: vi.fn(),
  });
  if (result.status !== "opened" || !openCommand) throw new Error("fixture did not open");
  let permit!: () => void;
  gate = new Promise<void>((resolve) => {
    permit = resolve;
  });
  const closes = Array.from({ length: 65 }, () => vi.fn());
  const attempts = closes.map((close) =>
    sessions.bindChannel({ sessionId: result.sessionId, secret: openCommand.bindingSecret, close }),
  );
  permit();
  const bindings = await Promise.all(attempts);
  expect(bindings.filter(Boolean)).toHaveLength(64);
  expect(bindings.filter((binding) => binding === null)).toHaveLength(1);
  expect(closes.every((close) => close.mock.calls.length === 0)).toBe(true);
  const accepted = bindings.find((binding) => binding !== null);
  accepted?.release();
  const replacementClose = vi.fn();
  expect(
    await sessions.bindChannel({
      sessionId: result.sessionId,
      secret: openCommand.bindingSecret,
      close: replacementClose,
    }),
  ).not.toBeNull();
  sessions.closeAll();
  expect(closes.reduce((count, close) => count + close.mock.calls.length, 0)).toBe(63);
  expect(replacementClose).toHaveBeenCalledOnce();
});

test("paid RTC binds relay transport and retires on entitlement loss", async () => {
  const sessions = new PreviewRtcSessions(hostIdentity);
  const commands: PreviewRtcEngineDaemonMessage[] = [];
  sessions.registerEngine({ send: (command) => commands.push(command) });
  let paid = true;
  const source = {};
  const turn = { urls: "turns:relay.example", username: "u", credential: "c" };
  const opening = sessions.open({
    principalId: "owner-one",
    ownerSource: source,
    target,
    transport: "relay",
    relayAllowed: () => paid,
    getTurnServers: async () => [turn],
    authorized: async () => true,
    deliver: vi.fn(),
    ended: vi.fn(),
  });
  await vi.waitFor(() => expect(commands).toHaveLength(1));
  const command = commands[0]!;
  if (command.type !== "preview.rtc.engine.open.request") throw new Error("missing open");
  expect(command).toMatchObject({
    transport: "relay",
    iceServers: [{ ...turn, urls: [turn.urls] }],
  });
  sessions.engineOpened(command.sessionId, true);
  expect(await opening).toMatchObject({ status: "opened", transport: "relay" });
  const close = vi.fn();
  expect(
    await sessions.bindChannel({
      sessionId: command.sessionId,
      secret: command.bindingSecret,
      close,
    }),
  ).toMatchObject({ transport: "relay", target });
  expect(
    await sessions.viewerSignal("owner-one", source, command.sessionId, {
      kind: "candidate",
      candidate: "candidate:1 1 UDP 1 1.2.3.4 123 typ relay",
    }),
  ).toBe(true);
  paid = false;
  expect(
    await sessions.viewerSignal("owner-one", source, command.sessionId, {
      kind: "answer",
      sdp: "v=0\r\n",
    }),
  ).toBe(false);
  expect(close).toHaveBeenCalledTimes(1);
  sessions.closeAll();
});

test("relay session cannot open with free billing or absent server credentials", async () => {
  const sessions = new PreviewRtcSessions(hostIdentity);
  const send = vi.fn();
  sessions.registerEngine({ send });
  for (const paid of [false, true]) {
    expect(
      await sessions.open({
        principalId: "owner",
        ownerSource: {},
        target,
        transport: "relay",
        relayAllowed: () => paid,
        getTurnServers: async () => [],
        authorized: async () => true,
        deliver: vi.fn(),
        ended: vi.fn(),
      }),
    ).toMatchObject({ status: "denied" });
  }
  expect(send).not.toHaveBeenCalled();
  sessions.closeAll();
});
