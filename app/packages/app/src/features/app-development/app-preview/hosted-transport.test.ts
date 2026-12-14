import { describe, expect, it, vi } from "vitest";
import { PREVIEW_CREDIT_WINDOW, type PreviewOffer } from "@getpaseo/protocol/client-preview";
import {
  createHostedPreviewTransport,
  type HostedPreviewAuthority,
  type HostedPreviewPorts,
} from "./hosted-transport";

const authority: HostedPreviewAuthority = {
  offer: {
    serverId: "host-a",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.example.invalid:443",
    relayUseTls: true,
  } as PreviewOffer,
  credential: "paired-developer-credential",
};
const target = { workspaceId: "workspace-a", scriptName: "preview" };

it("explicit context read opts in once while ordinary status/idle requests remain unchanged", async () => {
  const reportContext = {
    version: 1,
    previewSession: "a".repeat(32),
    observedAt: 1000,
    build: { state: "unknown" },
  };
  for (const idle of [
    { active: true },
    { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
  ]) {
    const f = fixture({
      "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
      "lyre.preview.status": { active: true, reportContext },
      "lyre.preview.idle-status": idle,
      "lyre.preview.close": { closed: true },
    });
    const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
    expect(await session.reportContext()).toEqual(reportContext);
    expect(f.requests[1]).toEqual({
      type: "lyre.preview.status",
      credential: authority.credential,
      token: "lease",
      includeReportContext: true,
    });
    expect((await session.state()).state).toBe("ready");
    expect(f.requests[2]).toEqual({
      type: "lyre.preview.status",
      credential: authority.credential,
      token: "lease",
    });
    await session.close();
  }
});

it.each([undefined, { version: 2 }, { version: 1, token: "private" }])(
  "missing or unsupported report metadata never breaks ordinary preview status: %j",
  async (reportContext) => {
    const f = fixture({
      "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
      "lyre.preview.status": { active: true, reportContext },
      "lyre.preview.idle-status": { active: true },
      "lyre.preview.close": { closed: true },
    });
    const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
    const state = await session.state();
    expect(state.state).toBe("ready");
    expect(await session.reportContext()).toBeUndefined();
    await session.close();
  },
);

it.each([
  { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
  { type: "lyre.preview.source-changed" },
  { active: false },
])("a refused/unknown context request never retries under legacy admission: %j", async (reply) => {
  const f = fixture({
    "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
    "lyre.preview.status": reply,
    "lyre.preview.close": { closed: true },
  });
  const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
  await expect(session.reportContext()).rejects.toThrow();
  expect(f.requests).toEqual([
    { type: "lyre.preview.open", credential: authority.credential },
    {
      type: "lyre.preview.status",
      credential: authority.credential,
      token: "lease",
      includeReportContext: true,
    },
  ]);
  expect(f.channels.every((channel) => channel.close.mock.calls.length === 1)).toBe(true);
  await session.close();
});

it("an old host can refuse report context without closing the ordinary viewer lease", async () => {
  const f = fixture({
    "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
    "lyre.preview.close": { closed: true },
  });
  vi.mocked(f.ports.exchange).mockImplementation(async (_channel, input) => {
    f.requests.push(input);
    const request = input as { type: string; includeReportContext?: true };
    if (request.type === "lyre.preview.open")
      return { token: "lease", expiresAt: Date.now() + 60000 };
    if (request.type === "lyre.preview.close") return { closed: true };
    if (request.includeReportContext)
      return { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
    return { active: true };
  });
  const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
  await expect(session.reportContext()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.requests).toHaveLength(2); // no automatic retry
  expect((await session.state()).state).toBe("ready"); // separate ordinary viewer operation
  await session.close();
});

it("report denial closes only its independent control socket while an in-flight frame remains usable", async () => {
  const frames: {
    receive: (data: string | ArrayBuffer) => void;
    close: ReturnType<typeof vi.fn>;
  }[] = [];
  const controls: ReturnType<typeof vi.fn>[] = [];
  const requests: unknown[] = [];
  const renderId = "a".repeat(32);
  const ports: HostedPreviewPorts = {
    openChannel: async () => {
      const close = vi.fn();
      controls.push(close);
      let receive: (data: string | ArrayBuffer) => void = () => {};
      return {
        close,
        closed: () => () => {},
        message: (listener) => {
          receive = listener;
          return () => {};
        },
        send: async () => {
          frames.push({ receive, close });
        },
      };
    },
    exchange: async (_channel, input) => {
      requests.push(input);
      const request = input as { type: string; includeReportContext?: true };
      if (request.type === "lyre.preview.open")
        return { token: "lease", expiresAt: Date.now() + 60000 };
      if (request.type === "lyre.preview.render.open")
        return { type: "lyre.preview.render.opened", renderId, width: 1280, height: 800 };
      if (request.includeReportContext)
        return { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
      if (request.type === "lyre.preview.close") return { closed: true };
      return { active: true };
    },
  };
  const session = await createHostedPreviewTransport(ports).openAppOnly(authority);
  await session.renderOpen(1280, 800);
  const pendingFrame = session.renderFrame(renderId);
  await vi.waitFor(() => expect(frames).toHaveLength(1));
  await expect(session.reportContext()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(
    requests.filter((input) => (input as { type: string }).type === "lyre.preview.status"),
  ).toEqual([
    {
      type: "lyre.preview.status",
      credential: authority.credential,
      token: "lease",
      includeReportContext: true,
    },
  ]);
  expect(controls.at(-1)).toHaveBeenCalledOnce();
  expect(frames[0]!.close).not.toHaveBeenCalled();
  frames[0]!.receive(
    JSON.stringify({
      type: "lyre.preview.render.frame",
      renderId,
      codec: "jpeg",
      byteLength: 4,
      chunkCount: 1,
    }),
  );
  frames[0]!.receive(new Uint8Array([255, 216, 255, 217]).buffer);
  expect(await pendingFrame).toEqual(new Uint8Array([255, 216, 255, 217]));
  expect((await session.state()).state).toBe("ready");
  await session.close();
});

it("authentication opts in on exact app-only render and old-host denial preserves viewing", async () => {
  const renderId = "a".repeat(32);
  const f = fixture({
    "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
    "lyre.preview.render.open": {
      type: "lyre.preview.render.opened",
      renderId,
      width: 1280,
      height: 800,
    },
    "lyre.preview.auth.status": { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
    "lyre.preview.render.close": { type: "lyre.preview.render.closed", renderId },
    "lyre.preview.close": { closed: true },
  });
  const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
  await session.renderOpen(1280, 800);
  expect(await session.authentication({ operation: "status" }, renderId)).toEqual({
    type: "lyre.preview.auth.status",
    state: "unavailable",
  });
  expect(f.requests.at(-1)).toEqual({
    type: "lyre.preview.auth.status",
    credential: authority.credential,
    token: "lease",
    renderId,
    includePreviewAuthentication: true,
  });
  await expect(session.authentication({ operation: "status" }, "b".repeat(32))).rejects.toThrow(
    "PREVIEW_AUTH_CHANGED",
  );
  await session.close();
});

function fixture(replies: Record<string, unknown>) {
  const channels: { close: ReturnType<typeof vi.fn> }[] = [];
  const requests: unknown[] = [];
  const ports: HostedPreviewPorts = {
    openChannel: vi.fn(async () => {
      const channel = {
        close: vi.fn(),
        send: vi.fn(),
        message: vi.fn(() => () => {}),
        closed: vi.fn(() => () => {}),
        selectedOffer: authority.offer,
      };
      channels.push(channel);
      return channel as never;
    }),
    exchange: vi.fn(async (_channel, request) => {
      requests.push(request);
      return replies[(request as { type: string }).type];
    }),
  };
  return { channels, requests, ports };
}

it("renews only an advertised live lease and keeps policy polling separate from inactivity", async () => {
  vi.useFakeTimers();
  try {
    const now = Date.now();
    const replies = {
      "lyre.preview.open": {
        token: "lease",
        expiresAt: now + 300_000,
        renewable: true,
        idleSettings: { localMinutes: 120, relayMinutes: 30 },
      },
      "lyre.preview.status": {
        active: true,
        expiresAt: now + 540_000,
        idleSettings: { localMinutes: 0, relayMinutes: 30 },
      },
      "lyre.preview.idle-status": { active: true, appRunning: true },
      "lyre.preview.close": { closed: true },
    };
    const f = fixture(replies);
    const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
    vi.setSystemTime(now + 240_000);
    expect(await session.state()).toMatchObject({
      idleSettings: { localMinutes: 0, relayMinutes: 30 },
    });
    expect(session.expiresAt).toBe(now + 540_000);
    expect(f.requests).toContainEqual({
      type: "lyre.preview.status",
      credential: authority.credential,
      token: "lease",
      renewLease: true,
    });
    expect(
      f.requests.some((request) => (request as { type: string }).type === "lyre.preview.activity"),
    ).toBe(false);
    vi.setSystemTime(now + 540_000);
    await expect(session.state()).rejects.toThrow("PREVIEW_SESSION_EXPIRED");
    await session.close();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps a renewable session open when this computer's clock is ahead of the host's", async () => {
  vi.useFakeTimers();
  try {
    // Six minutes ahead: every host timestamp already looks past.
    const hostNow = Date.now() - 360_000;
    const replies = {
      "lyre.preview.open": { token: "lease", expiresAt: hostNow + 300_000, renewable: true },
      "lyre.preview.status": { active: true, expiresAt: hostNow + 300_000 },
      "lyre.preview.idle-status": { active: true, appRunning: true },
      "lyre.preview.close": { closed: true },
    };
    const f = fixture(replies);
    const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
    for (let elapsed = 0; elapsed < 600_000; elapsed += 60_000) {
      vi.advanceTimersByTime(60_000);
      expect(await session.state()).toMatchObject({ state: "ready" });
    }
    // Without any answer from the host the local deadline still ends it.
    vi.advanceTimersByTime(180_000);
    await expect(session.state()).rejects.toThrow("PREVIEW_SESSION_EXPIRED");
    await session.close();
  } finally {
    vi.useRealTimers();
  }
});

it("app-only rendered opening uses exact credential lease without a remote/desktop grant", async () => {
  const renderId = "a".repeat(32);
  const f = fixture({
    "lyre.preview.open": { token: "lease", expiresAt: Date.now() + 60000 },
    "lyre.preview.render.open": {
      type: "lyre.preview.render.opened",
      renderId,
      width: 1280,
      height: 800,
    },
    "lyre.preview.close": { closed: true },
  });
  const session = await createHostedPreviewTransport(f.ports).openAppOnly(authority);
  // Open is sufficient to prove omission; engine response schemas are exercised below.
  await session.close();
  expect(f.requests).toEqual([
    { type: "lyre.preview.open", credential: authority.credential },
    { type: "lyre.preview.close", credential: authority.credential, token: "lease" },
  ]);
});

describe("hosted project preview admission", () => {
  it("reuses one authorized channel for bounded frames only when the host supports it", async () => {
    const renderId = "a".repeat(32);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    let frameChannelOpens = 0;
    let frameSends = 0;
    const frameClose = vi.fn();
    let receive: (value: string | ArrayBuffer) => void = () => {};
    function deliverFrame() {
      receive(
        JSON.stringify({
          type: "lyre.preview.render.frame",
          renderId,
          codec: "jpeg",
          byteLength: bytes.length,
          chunkCount: 1,
        }),
      );
      receive(bytes.buffer);
    }
    const ports: HostedPreviewPorts = {
      openChannel: vi.fn(async () => {
        frameChannelOpens++;
        return {
          close: frameClose,
          message: (listener: typeof receive) => {
            receive = listener;
            return () => {};
          },
          closed: () => () => {},
          send: async (raw: string) => {
            const request = JSON.parse(raw) as { type: string; persistent?: boolean };
            expect(request.persistent).toBe(true);
            frameSends++;
            queueMicrotask(deliverFrame);
          },
        } as never;
      }),
      exchange: vi.fn(async (_channel, request) => {
        if ((request as { type: string }).type === "lyre.preview.open")
          return { token: "lease-a", expiresAt: Date.now() + 60000 };
        return { type: "lyre.preview.render.opened", renderId, width: 1280, height: 720 };
      }),
    };
    const session = await createHostedPreviewTransport(ports).open(authority, target, undefined, {
      persistentFrames: true,
    });
    await session.renderOpen(1280, 720);
    expect(await session.renderFrame(renderId)).toEqual(bytes);
    expect(await session.renderFrame(renderId)).toEqual(bytes);
    expect(frameSends).toBe(2);
    expect(frameChannelOpens).toBe(3); // lease, render open, one frame channel
    await session.close();
    expect(frameClose).toHaveBeenCalled();
  });

  it("binds rendered frames and input to the exact lease and accepts only bounded JPEG chunks", async () => {
    const requests: unknown[] = [];
    const renderId = "a".repeat(32);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const ports: HostedPreviewPorts = {
      openChannel: vi.fn(async () => {
        let onMessage: (value: string | ArrayBuffer) => void = () => {};
        function deliverFrame() {
          onMessage(
            JSON.stringify({
              type: "lyre.preview.render.frame",
              renderId,
              codec: "jpeg",
              byteLength: 4,
              chunkCount: 1,
            }),
          );
          onMessage(bytes.buffer);
        }
        return {
          close: vi.fn(),
          message: (listener: typeof onMessage) => {
            onMessage = listener;
            return () => {};
          },
          closed: () => () => {},
          send: async (raw: string) => {
            const request = JSON.parse(raw) as { type: string; renderId: string };
            requests.push(request);
            if (request.type === "lyre.preview.render.frame") queueMicrotask(deliverFrame);
          },
        } as never;
      }),
      exchange: vi.fn(async (_channel, request) => {
        requests.push(request);
        switch ((request as { type: string }).type) {
          case "lyre.preview.open":
            return { token: "lease-a", expiresAt: Date.now() + 60000 };
          case "lyre.preview.render.open":
            return { type: "lyre.preview.render.opened", renderId, width: 1280, height: 720 };
          case "lyre.preview.render.input":
            return { type: "lyre.preview.render.input.ack", renderId };
          case "lyre.preview.render.close":
            return { type: "lyre.preview.render.closed", renderId };
          default:
            return { closed: true };
        }
      }),
    };
    const session = await createHostedPreviewTransport(ports).open(authority, target);
    const opened = await session.renderOpen(1280, 720);
    expect(opened.renderId).toBe(renderId);
    expect(await session.renderFrame(renderId)).toEqual(bytes);
    expect(await session.renderFrame(renderId)).toEqual(bytes);
    expect(ports.openChannel).toHaveBeenCalledTimes(4); // lease, open and two old-host frames
    await session.renderInput(renderId, { kind: "pointer", action: "down", x: 10, y: 20 });
    expect(
      requests.filter((value) =>
        (value as { type: string }).type.startsWith("lyre.preview.render."),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "lyre.preview.render.open",
          credential: authority.credential,
          token: "lease-a",
          remote: target,
        }),
        expect.objectContaining({
          type: "lyre.preview.render.frame",
          credential: authority.credential,
          token: "lease-a",
          remote: target,
          renderId,
        }),
        expect.objectContaining({
          type: "lyre.preview.render.input",
          credential: authority.credential,
          token: "lease-a",
          remote: target,
          renderId,
        }),
      ]),
    );
    await session.close();
    await expect(session.renderFrame(renderId)).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
  });

  it("binds every stream and status request to the admitted target and private credential", async () => {
    const test = fixture({
      "lyre.preview.open": { token: "lease-a", expiresAt: Date.now() + 60000 },
      "lyre.preview.connect": {
        ready: true,
        flowControl: "credit-v1",
        receiveWindow: PREVIEW_CREDIT_WINDOW,
      },
      "lyre.preview.status": { active: true },
      "lyre.preview.idle-status": { active: true, idleDeadlineAt: Date.now() + 30000 },
      "lyre.preview.keep-running": { active: true, idleDeadlineAt: Date.now() + 60000 },
      "lyre.preview.close": { closed: true },
    });
    const session = await createHostedPreviewTransport(test.ports).open(authority, target);
    await session.state();
    await session.keepRunning();
    const stream = await session.connect();
    expect(test.requests).toEqual(
      expect.arrayContaining([
        {
          type: "lyre.preview.connect",
          credential: authority.credential,
          token: "lease-a",
          remote: target,
          flowControl: "credit-v1",
          receiveWindow: PREVIEW_CREDIT_WINDOW,
        },
      ]),
    );
    expect(
      test.requests.every(
        (value) => JSON.stringify((value as { remote: unknown }).remote) === JSON.stringify(target),
      ),
    ).toBe(true);
    expect(test.channels.at(-1)?.close).not.toHaveBeenCalled();
    await session.close();
    expect(stream.close).toHaveBeenCalledOnce();
    await expect(session.connect()).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
  });

  it("refuses a denied open before any app stream exists", async () => {
    const test = fixture({
      "lyre.preview.open": { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
    });
    await expect(createHostedPreviewTransport(test.ports).open(authority, target)).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    expect(test.requests).toHaveLength(1);
    expect(test.channels[0]?.close).toHaveBeenCalledOnce();
  });

  it("closes a refused connection and never gives it to the content broker", async () => {
    const test = fixture({
      "lyre.preview.open": { token: "lease-a", expiresAt: Date.now() + 60000 },
      "lyre.preview.connect": { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
      "lyre.preview.close": { closed: true },
    });
    const session = await createHostedPreviewTransport(test.ports).open(authority, target);
    await expect(session.connect()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(test.channels.at(-1)?.close).toHaveBeenCalledOnce();
    await session.close();
  });
});
