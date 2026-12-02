import { expect, test, vi } from "vitest";
import {
  createStudioSelectionHub,
  createStudioAgentSelectionBridge,
  studioAgentConnection,
} from "./shared";
import type { StudioHostSelection } from "./index";

const local: StudioHostSelection = {
  kind: "daemon",
  recordId: "local",
  input: {
    url: "ws://localhost/ws",
    local: { home: "home", listen: "pipe://fixture", socketPath: "fixture" },
  },
};

test("an Agents session opened after Studio selection attaches to the same host without another chooser", async () => {
  const choose = vi.fn(async () => local);
  const hub = createStudioSelectionHub(choose, () => true);
  hub.select(local);
  const connectInput = vi.fn(async () => undefined);
  const disconnect = vi.fn(async () => undefined);
  const dispose = createStudioAgentSelectionBridge(hub, {
    disconnect,
    connectInput,
    connectionFailed: vi.fn(),
  });
  expect(disconnect).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(connectInput).toHaveBeenCalledWith(local.input));
  expect(choose).not.toHaveBeenCalled();
  dispose();
  hub.select(undefined);
  expect(disconnect).toHaveBeenCalledOnce();
});

test("agent authority retires before a password read and a late credential cannot reconnect", async () => {
  const order: string[] = [];
  let release!: (value: string) => void;
  const password: StudioHostSelection = {
    kind: "daemon",
    input: { url: "wss://host.test/ws" },
    readPassword: () => {
      order.push("read");
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  };
  const hub = createStudioSelectionHub(
    async () => password,
    () => true,
  );
  const connectInput = vi.fn(async () => {});
  const dispose = createStudioAgentSelectionBridge(hub, {
    disconnect: async () => {
      order.push("retire");
    },
    connectInput,
    connectionFailed: vi.fn(),
  });
  hub.select(password);
  expect(order).toEqual(["retire"]);
  await vi.waitFor(() => expect(order).toEqual(["retire", "read"]));
  hub.select(local);
  release("stale-secret");
  await vi.waitFor(() => expect(connectInput).toHaveBeenCalledOnce());
  expect(connectInput).toHaveBeenCalledWith(local.input);
  dispose();
});

test("bridge disposal during a credential read prevents late client creation", async () => {
  let release!: (value: string) => void;
  const readPassword = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
  );
  const password: StudioHostSelection = {
    kind: "daemon",
    input: { url: "wss://host.test/ws" },
    readPassword,
  };
  const hub = createStudioSelectionHub(
    async () => password,
    () => true,
  );
  const connectInput = vi.fn(async () => {});
  const disconnect = vi.fn(async () => {});
  const dispose = createStudioAgentSelectionBridge(hub, {
    disconnect,
    connectInput,
    connectionFailed: vi.fn(),
  });
  hub.select(password);
  await vi.waitFor(() => expect(readPassword).toHaveBeenCalledOnce());
  dispose();
  release("private");
  await Promise.resolve();
  await Promise.resolve();
  hub.select(local);
  expect(connectInput).not.toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalledOnce();
});

test("missing replacement credentials leave old agents retired with safe recovery", async () => {
  const password: StudioHostSelection = {
    kind: "daemon",
    input: { url: "wss://host.test/ws" },
    readPassword: async () => undefined,
  };
  const hub = createStudioSelectionHub(
    async () => password,
    () => true,
  );
  const connectionFailed = vi.fn();
  const connectInput = vi.fn(async () => {});
  const disconnect = vi.fn(async () => {});
  const dispose = createStudioAgentSelectionBridge(hub, {
    disconnect,
    connectInput,
    connectionFailed,
  });
  hub.select(password);
  await vi.waitFor(() => expect(connectionFailed).toHaveBeenCalledOnce());
  expect(disconnect).toHaveBeenCalledOnce();
  expect(connectInput).not.toHaveBeenCalled();
  dispose();
});

test("disconnect cancels a chooser and cannot resurrect a late host", async () => {
  let finish!: (value: StudioHostSelection) => void;
  let signal!: AbortSignal;
  const hub = createStudioSelectionHub(
    (next) => {
      signal = next;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    () => true,
  );
  const observe = vi.fn();
  hub.subscribe(observe);
  const choice = hub.choose();
  hub.select(undefined);
  finish(local);
  expect(signal.aborted).toBe(true);
  expect(await choice).toBeUndefined();
  expect(hub.current()).toBeUndefined();
  expect(observe).toHaveBeenCalledTimes(1);
});

test("a newer chooser fences the older reply, and withdrawn trust denies selection", async () => {
  let trusted = true;
  const replies: Array<(value: StudioHostSelection) => void> = [];
  const hub = createStudioSelectionHub(
    () =>
      new Promise((resolve) => {
        replies.push(resolve);
      }),
    () => trusted,
  );
  const first = hub.choose();
  const second = hub.choose();
  replies[0](local);
  expect(await first).toBeUndefined();
  trusted = false;
  replies[1](local);
  await expect(second).rejects.toThrow("UNTRUSTED");
  expect(() => hub.select(local)).toThrow("UNTRUSTED");
});

test("shared selection retains native secrets and fences delayed password reads", async () => {
  let finish!: (value: string) => void;
  const password: StudioHostSelection = {
    kind: "daemon",
    recordId: "password",
    input: { url: "wss://host.test/ws" },
    readPassword: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  };
  const hub = createStudioSelectionHub(
    async () => password,
    () => true,
  );
  hub.select(password);
  const input = studioAgentConnection(password);
  hub.select(local);
  finish("private-password");
  expect((await input).password).toBe("private-password");
  expect(hub.isCurrent(password)).toBe(false);
  expect(hub.isCurrent(local)).toBe(true);
});

test("paired agent input keeps the pinned transport and never invents a TCP password", async () => {
  const createTransport = vi.fn();
  const paired: Extract<StudioHostSelection, { kind: "paired" }> = {
    kind: "paired",
    recordId: "paired",
    serverId: "host",
    createTransport,
    readCredential: vi.fn(),
    offer: {} as Extract<StudioHostSelection, { kind: "paired" }>["offer"],
  };
  const input = await studioAgentConnection(paired);
  expect(input.admitted?.createTransport).toBe(createTransport);
  expect(input.password).toBeUndefined();
  expect(input.local).toBeUndefined();
  expect(paired.readCredential).not.toHaveBeenCalled();
});

test("opaque host scope survives reselection but isolates hosts and window lifetimes", () => {
  const hub = createStudioSelectionHub(
    async () => undefined,
    () => true,
  );
  hub.select(local);
  const first = hub.scopeKey();
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  hub.select(undefined);
  expect(hub.scopeKey()).toBeUndefined();
  hub.select({ ...local });
  expect(hub.scopeKey()).toBe(first);
  hub.select({ kind: "daemon", input: { url: "wss://other.test/ws", password: "secret" } });
  expect(hub.scopeKey()).not.toBe(first);
  expect(hub.scopeKey()).not.toContain("other");
  const second = createStudioSelectionHub(
    async () => undefined,
    () => true,
  );
  second.select(local);
  expect(second.scopeKey()).not.toBe(first);
});

test("malformed explicit local or admitted presence cannot fall through to password reads", async () => {
  for (const field of ["local", "admitted"]) {
    const readPassword = vi.fn(async () => "secret");
    const input = { url: "ws://localhost/ws", [field]: null };
    expect(await studioAgentConnection({ kind: "daemon", input, readPassword })).toBe(input);
    expect(readPassword).not.toHaveBeenCalled();
  }
});

test("a failed listener does not prevent other surfaces retiring authority", () => {
  const hub = createStudioSelectionHub(
    async () => undefined,
    () => true,
  );
  hub.subscribe(() => {
    throw new Error("failed surface");
  });
  const peer = vi.fn();
  hub.subscribe(peer);
  hub.select(local);
  expect(peer).toHaveBeenCalledWith(local, undefined);
});
