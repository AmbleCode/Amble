/** @vitest-environment jsdom */
import { expect, test, vi } from "vitest";
import {
  createAppStreamClient,
  BROWSER_STREAM_STORAGE_KEY,
  type AppStreamPorts,
  type StreamChannel,
} from "./browser-channel";

const OFFER = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "host-key",
  direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.9", port: 6791 },
};
const SENDER = { serverId: OFFER.serverId, daemonPublicKeyB64: OFFER.daemonPublicKeyB64 };

test("report context uses the same authorized lease and concurrent viewer/capture share only an in-flight frame", async () => {
  const storage = memoryStorage();
  storage.setItem(
    BROWSER_STREAM_STORAGE_KEY,
    JSON.stringify([
      {
        connectionId: "d",
        label: "App",
        credential: "private-credential",
        offer: OFFER,
        renderedPreview: true,
      },
    ]),
  );
  const reportContext = {
    version: 1,
    previewSession: "b".repeat(32),
    observedAt: 1000,
    build: { state: "unknown" },
  };
  let receive: (data: string | ArrayBuffer) => void = () => {};
  const requests: {
    type: string;
    credential?: string;
    token?: string;
    includeReportContext?: true;
  }[] = [];
  const send = vi.fn(async (raw: string | ArrayBuffer) => {
    const request = JSON.parse(raw as string);
    requests.push(request);
  });
  const close = vi.fn();
  const renderedPorts = {
    openChannel: async () => ({
      send,
      close,
      message: (listener: typeof receive) => {
        receive = listener;
        return () => {};
      },
      closed: () => () => {},
    }),
    exchange: async (_channel: unknown, input: unknown) => {
      const request = input as { type: string; credential?: string; token?: string };
      requests.push(request);
      if (request.type === "amble.preview.open")
        return { token: "lease", expiresAt: Date.now() + 60000 };
      if (request.type === "amble.preview.render.open")
        return {
          type: "amble.preview.render.opened",
          renderId: "a".repeat(32),
          width: 1280,
          height: 800,
        };
      if (request.type === "amble.preview.status") return { active: true, reportContext };
      if (request.type === "amble.preview.idle-status") return { active: true };
      return { closed: true };
    },
  };
  const client = createAppStreamClient(storage, { ...ports(() => ({})), renderedPorts });
  const opened = await client.openRendered("d");
  try {
    expect(await opened.reportContext!()).toEqual(reportContext);
    const first = opened.frame();
    const second = opened.frame();
    expect(second).toBe(first);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    receive(
      JSON.stringify({
        type: "amble.preview.render.frame",
        renderId: "a".repeat(32),
        codec: "jpeg",
        byteLength: 4,
        chunkCount: 1,
      }),
    );
    receive(new Uint8Array([255, 216, 255, 217]).buffer);
    expect(await first).toEqual(await second);
    expect(requests.filter((entry) => entry.type === "amble.preview.status")).toEqual([
      {
        type: "amble.preview.status",
        credential: "private-credential",
        token: "lease",
        includeReportContext: true,
      },
    ]);
  } finally {
    await opened.close();
  }
  await expect(opened.reportContext!()).rejects.toThrow();
});

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

function channel(): StreamChannel & { sent: unknown[] } {
  const sent: unknown[] = [];
  return {
    sent,
    async send(input) {
      sent.push(input);
    },
    message: () => () => undefined,
    closed: () => () => undefined,
    close: vi.fn(),
  };
}

function ports(reply: (input: unknown) => unknown): AppStreamPorts & { opened: { count: number } } {
  const opened = { count: 0 };
  return {
    opened,
    async openChannel() {
      opened.count++;
      return channel();
    },
    async exchange(_channel, input) {
      return reply(input);
    },
    async enrollRequest(_offer, code) {
      return reply({ type: "amble.preview.enroll", code });
    },
    async linkRequest() {
      return {};
    },
    async enrollTeamRequest() {
      return {};
    },
  };
}

const session = {
  sessionId: "engine-1",
  sourceId: "unity-my-game",
  encoder: "h264",
  softwareFallback: false,
  pointerSpace: "normalized" as const,
  iceServers: [{ urls: "stun:stun.example:3478" }],
};

test.each(["PREVIEW_SOURCE_CHANGED", "PREVIEW_ACCESS_DENIED"])(
  "a dropped rendered frame probes its lease once: %s",
  async (statusCode) => {
    const storage = memoryStorage();
    storage.setItem(
      BROWSER_STREAM_STORAGE_KEY,
      JSON.stringify([
        { connectionId: "d", label: "App", credential: "c", offer: OFFER, renderedPreview: true },
      ]),
    );
    const requests: string[] = [];
    const renderedPorts = {
      openChannel: async () => {
        let onClose: (code: number) => void = () => {};
        return {
          close: vi.fn(),
          message: () => () => {},
          closed: (listener: typeof onClose) => {
            onClose = listener;
            return () => {};
          },
          send: async () => {
            onClose(4001);
          },
        };
      },
      exchange: async (_channel: unknown, input: unknown) => {
        const type = (input as { type: string }).type;
        requests.push(type);
        if (type === "amble.preview.open")
          return { token: "old-lease", expiresAt: Date.now() + 60000 };
        if (type === "amble.preview.render.open")
          return {
            type: "amble.preview.render.opened",
            renderId: "a".repeat(32),
            width: 1280,
            height: 800,
          };
        if (type === "amble.preview.status")
          return statusCode === "PREVIEW_SOURCE_CHANGED"
            ? { type: "amble.preview.source-changed" }
            : { type: "amble.preview.denied", code: statusCode };
        return { closed: true };
      },
    };
    const client = createAppStreamClient(storage, { ...ports(() => ({})), renderedPorts });
    const opened = await client.openRendered("d");
    try {
      await expect(opened.frame()).rejects.toThrow(
        statusCode === "PREVIEW_SOURCE_CHANGED" ? statusCode : "PREVIEW_DISCONNECTED",
      );
      expect(requests.filter((type) => type === "amble.preview.status")).toHaveLength(1);
    } finally {
      await opened.close();
    }
  },
);

test("host-reported rendered/download hints are scoped, and plain refresh removes hints", async () => {
  const storage = memoryStorage();
  let reply: unknown = { linked: true, renderedPreview: true, buildDownloads: true };
  const client = createAppStreamClient(storage, {
    ...ports(() => ({
      credential: "c",
      id: "d",
      label: "Built app",
      renderedPreview: true,
      buildDownloads: true,
    })),
    linkRequest: async () => reply,
  });
  await client.enroll({ code: "code", offer: OFFER });
  expect(client.connections()[0]).toMatchObject({ renderedPreview: true, buildDownloads: true });
  await expect(client.open("d")).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
  await expect(client.openRendered("d")).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
  reply = { linked: true };
  await client.refreshLinks();
  expect(client.connections()[0]).toEqual({ connectionId: "d", label: "Built app", ...SENDER });
  await expect(client.openBuildDownloads("d")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("late authenticated refresh never resurrects a removed saved credential", async () => {
  const storage = memoryStorage();
  let finish!: (value: unknown) => void;
  const client = createAppStreamClient(storage, {
    ...ports(() => ({ credential: "c", id: "d", label: "App" })),
    linkRequest: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await client.enroll({ code: "code", offer: OFFER });
  const refreshing = client.refreshLinks();
  storage.setItem(BROWSER_STREAM_STORAGE_KEY, "[]");
  finish({ linked: true, renderedPreview: true });
  await refreshing;
  expect(client.connections()).toEqual([]);
});

test("viewing and team membership without explicit download hint cannot fetch bytes", async () => {
  const underTest = ports(() => ({
    credential: "c",
    id: "d",
    label: "App",
    renderedPreview: true,
  }));
  const client = createAppStreamClient(memoryStorage(), underTest);
  await client.enroll({ code: "code", offer: OFFER });
  await expect(client.openBuildDownloads("d")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(underTest.opened.count).toBe(0);
});

const nativePreview = {
  target: { workspaceId: "workspace", scriptName: "native" },
  scope: { projectId: "project", targetId: "target", grant: "view" as const },
};

test("native enrollment retains only the host's exact native scope and exposes no credential", async () => {
  const storage = memoryStorage();
  const connectNative = vi.fn(async () => ({ close: vi.fn() }) as never);
  const linkRequest = vi.fn(async () => ({ linked: true }));
  const client = createAppStreamClient(storage, {
    ...ports(() => ({
      credential: "private-native",
      id: "device-native",
      label: "Native",
      nativePreview,
    })),
    connectNative,
    linkRequest,
  });
  await client.enroll({ code: "single-use", offer: OFFER });
  expect(client.connections()).toEqual([
    { connectionId: "device-native", label: "Native", nativePreview, ...SENDER },
  ]);
  expect(JSON.stringify(client.connections())).not.toContain("private-native");
  const signal = new AbortController().signal;
  await client.openNative("device-native", signal);
  expect(connectNative).toHaveBeenCalledWith(
    expect.objectContaining({
      connectionId: "device-native",
      credential: "private-native",
      nativePreview,
    }),
    signal,
  );
  expect(await client.refreshLinks()).toEqual({ refreshed: 1, failed: 0 });
  expect(client.connections()[0]?.nativePreview).toEqual(nativePreview);
  expect(linkRequest).toHaveBeenCalledWith(
    OFFER,
    "private-native",
    expect.objectContaining({ nativePreview, connectionId: "device-native" }),
  );
  await expect(client.openNative("sibling", signal)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(connectNative).toHaveBeenCalledTimes(1);
});

test("malformed host native scope cannot consume storage or invoke a viewer", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(
    storage,
    ports(() => ({
      credential: "c",
      id: "d",
      label: "Native",
      nativePreview: { ...nativePreview, scope: { ...nativePreview.scope, grant: "owner" } },
    })),
  );
  await expect(client.enroll({ code: "c", offer: OFFER })).rejects.toThrow();
  expect(client.connections()).toEqual([]);
});

test("native team members keep separate scopes and a cancelled late open closes its channel", async () => {
  const storage = memoryStorage();
  const abort = new AbortController();
  const close = vi.fn();
  const client = createAppStreamClient(storage, {
    ...ports(() => ({})),
    enrollTeamRequest: async () => ({
      teamId: "team",
      devices: [
        { credential: "a", id: "one", label: "One", nativePreview },
        {
          credential: "b",
          id: "two",
          label: "Two",
          nativePreview: {
            ...nativePreview,
            scope: { ...nativePreview.scope, targetId: "second" },
          },
        },
      ],
    }),
    connectNative: async () => {
      abort.abort();
      return { close } as never;
    },
  });
  await client.enrollTeam({ code: "team", offer: OFFER });
  expect(client.connections().map((entry) => entry.nativePreview?.scope.targetId)).toEqual([
    "target",
    "second",
  ]);
  await expect(client.openNative("one", abort.signal)).rejects.toThrow("PREVIEW_DISCONNECTED");
  expect(close).toHaveBeenCalledTimes(1);
});

test("mixed team refresh preserves exact native scope without inheriting a sibling stream", async () => {
  const storage = memoryStorage();
  const underTest = {
    ...ports(() => ({})),
    enrollTeamRequest: async () => ({
      teamId: "mixed-team",
      devices: [
        {
          credential: "stream-secret",
          id: "stream",
          label: "Stream",
          streamSourceId: "legacy-source",
        },
        {
          credential: "native-secret",
          id: "native",
          label: "Native",
          nativePreview,
          buildDownloads: true,
        },
        { credential: "rendered-secret", id: "rendered", label: "Rendered", renderedPreview: true },
      ],
    }),
    linkRequest: vi.fn(async () => ({ linked: true })),
    connectNative: vi.fn(async () => ({ close: vi.fn() }) as never),
  };
  const client = createAppStreamClient(storage, underTest);
  await client.enrollTeam({ code: "team", offer: OFFER });
  expect(client.connections()).toEqual([
    { connectionId: "stream", label: "Stream", streamSourceId: "legacy-source", ...SENDER },
    { connectionId: "native", label: "Native", nativePreview, buildDownloads: true, ...SENDER },
    { connectionId: "rendered", label: "Rendered", renderedPreview: true, ...SENDER },
  ]);
  expect(await client.refreshLinks()).toEqual({ refreshed: 3, failed: 0 });
  expect(client.connections()).toEqual([
    { connectionId: "stream", label: "Stream", streamSourceId: "legacy-source", ...SENDER },
    { connectionId: "native", label: "Native", nativePreview, ...SENDER },
    { connectionId: "rendered", label: "Rendered", ...SENDER },
  ]);
  const signal = new AbortController().signal;
  await client.openNative("native", signal);
  expect(underTest.connectNative).toHaveBeenCalledWith(
    expect.objectContaining({ connectionId: "native", credential: "native-secret", nativePreview }),
    signal,
  );
  await expect(client.openNative("stream", signal)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(client.openBuildDownloads("native")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(underTest.connectNative).toHaveBeenCalledOnce();
  expect(JSON.stringify(client.connections())).not.toContain("secret");
});

test("enrollment stores the source the host reported, not one the link claimed", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(storage, (() => undefined) as never);
  const portsUnderTest = ports((input) => {
    const frame = input as { type: string; code: string };
    expect(frame.type).toBe("amble.preview.enroll");
    expect(frame.code).toBe("one-use-code");
    return {
      credential: "secret-credential",
      id: "device-1",
      label: "Alex's phone",
      streamSourceId: "unity-my-game",
    };
  });
  const real = createAppStreamClient(storage, portsUnderTest);
  const saved = await real.enroll({ code: "one-use-code", offer: OFFER });
  expect(saved).toEqual({ connectionId: "device-1", label: "Alex's phone" });
  expect(real.connections()).toEqual([
    { connectionId: "device-1", label: "Alex's phone", streamSourceId: "unity-my-game", ...SENDER },
  ]);
  expect(storage.map.get(BROWSER_STREAM_STORAGE_KEY)).toContain("unity-my-game");
  expect(client).toBeDefined();
});

test("a web-service-only share cannot be opened away from the host", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(
    storage,
    ports(() => ({ credential: "c", id: "device-1", label: "Viewer" })),
  );
  await client.enroll({ code: "code", offer: OFFER });
  expect(client.connections()[0]?.streamSourceId).toBeUndefined();
  // Not a timeout and not a denial: this viewer has nowhere to connect from here.
  await expect(client.open("device-1")).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
});

test("an unknown connection is denied before any channel is opened", async () => {
  const storage = memoryStorage();
  const underTest = ports(() => session);
  const client = createAppStreamClient(storage, underTest);
  await expect(client.open("nope")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(underTest.opened.count).toBe(0);
});

test("opening requests view only, then connects the leased source", async () => {
  const storage = memoryStorage();
  const seen: { type: string; grant?: string; sourceId?: string; token?: string }[] = [];
  const client = createAppStreamClient(
    storage,
    ports((input) => {
      const frame = input as { type: string; grant?: string; sourceId?: string; token?: string };
      seen.push(frame);
      if (frame.type === "amble.preview.enroll")
        return {
          credential: "c",
          id: "device-1",
          label: "Viewer",
          streamSourceId: "unity-my-game",
        };
      if (frame.type === "amble.stream.open")
        return { token: "lease-1", grant: "control", expiresAt: Date.now() + 300000 };
      if (frame.type === "amble.stream.connect") return { ready: true, session };
      return undefined;
    }),
  );
  await client.enroll({ code: "code", offer: OFFER });
  const connectionId = client.connections()[0]!.connectionId;
  const opened = await client.open(connectionId);
  // The host granted control; the client still opens at view and lets the host
  // refuse or upgrade, rather than asking for authority it was not given.
  expect(seen[1]).toMatchObject({ type: "amble.stream.open", sourceId: "unity-my-game" });
  expect(seen[1]?.grant).toBe("view");
  expect(seen[2]).toMatchObject({ type: "amble.stream.connect", token: "lease-1" });
  expect(opened).toMatchObject({
    sourceId: "unity-my-game",
    sessionId: "engine-1",
    encoder: "h264",
    pointerSpace: "normalized",
  });
  expect(opened.softwareFallback).toBe(false);
});

test("a host answering with a different source is refused rather than shown", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(
    storage,
    ports((input) => {
      const frame = input as { type: string };
      if (frame.type === "amble.preview.enroll")
        return {
          credential: "c",
          id: "device-1",
          label: "Viewer",
          streamSourceId: "unity-my-game",
        };
      if (frame.type === "amble.stream.open") return { token: "lease-1", expiresAt: 1 };
      return { ready: true, session: { ...session, sourceId: "file-notes-doc" } };
    }),
  );
  await client.enroll({ code: "code", offer: OFFER });
  const connectionId = client.connections()[0]!.connectionId;
  await expect(client.open(connectionId)).rejects.toThrow("STREAM_SIBLING_DENIED");
});

test("an unparseable host reply is a response failure, never a half-open viewer", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(
    storage,
    ports((input) => {
      const frame = input as { type: string };
      if (frame.type === "amble.preview.enroll")
        return {
          credential: "c",
          id: "device-1",
          label: "Viewer",
          streamSourceId: "unity-my-game",
        };
      if (frame.type === "amble.stream.open") return { token: "lease-1", expiresAt: 1 };
      return { ready: true, session: { ...session, iceServers: "not-an-array" } };
    }),
  );
  await client.enroll({ code: "code", offer: OFFER });
  const connectionId = client.connections()[0]!.connectionId;
  await expect(client.open(connectionId)).rejects.toThrow();
});

test("saved credentials are re-proved on arrival, and one failure does not stop the rest", async () => {
  const storage = memoryStorage();
  const linked: string[] = [];
  const client = createAppStreamClient(storage, {
    ...ports((input) => {
      const frame = input as { type: string; code: string };
      if (frame.type === "amble.preview.enroll")
        return { credential: `c-${frame.code}`, id: frame.code, label: frame.code };
      return {};
    }),
    async linkRequest(_offer, credential) {
      if (credential === "c-revoked") throw new Error("PREVIEW_ACCESS_DENIED");
      linked.push(credential);
      return { linked: true };
    },
  });
  await client.enroll({ code: "first", offer: OFFER });
  await client.enroll({ code: "revoked", offer: OFFER });
  await client.enroll({ code: "second", offer: OFFER });

  // The saved cards survive a refresh even when one credential is dead.
  const result = await client.refreshLinks();
  expect(result).toEqual({ refreshed: 2, failed: 1 });
  expect(linked.sort()).toEqual(["c-first", "c-second"]);
  expect(
    client
      .connections()
      .map((entry) => entry.label)
      .sort(),
  ).toEqual(["first", "revoked", "second"]);
});

test("a team code saves every member at once, each with the team's one source", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(storage, {
    ...ports(() => ({})),
    async enrollTeamRequest() {
      return {
        teamId: "team-1",
        devices: [
          { credential: "c-1", id: "d-1", label: "Team member", streamSourceId: "unity-my-game" },
          { credential: "c-2", id: "d-2", label: "Team member" },
        ],
      };
    },
  });
  const joined = await client.enrollTeam({ code: "team-code", offer: OFFER });
  expect(joined.map((entry) => entry.connectionId)).toEqual(["d-1", "d-2"]);
  // The team's single chosen source covers every member, so a second device
  // without the field does not end up view-only.
  expect(client.connections().map((entry) => entry.streamSourceId)).toEqual([
    "unity-my-game",
    "unity-my-game",
  ]);
});

test("a malformed team reply stores nothing rather than half the team", async () => {
  const storage = memoryStorage();
  const client = createAppStreamClient(storage, {
    ...ports(() => ({})),
    async enrollTeamRequest() {
      return { teamId: "team-1", devices: [] };
    },
  });
  await expect(client.enrollTeam({ code: "team-code", offer: OFFER })).rejects.toThrow();
  expect(client.connections()).toEqual([]);
});

test("storage is proven before a one-use code is consumed", async () => {
  const storage = memoryStorage();
  storage.setItem = () => {
    throw new Error("blocked");
  };
  const client = createAppStreamClient(
    storage,
    ports(() => ({})),
  );
  await expect(client.enroll({ code: "code", offer: OFFER })).rejects.toThrow(
    "PREVIEW_SECURE_STORAGE_UNAVAILABLE",
  );
});
