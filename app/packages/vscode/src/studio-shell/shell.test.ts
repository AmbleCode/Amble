import { beforeEach, expect, test, vi } from "vitest";
import type * as VSCode from "vscode";
import type { StudioHostSelection } from "../studio-selection";
import type { createStudioTransportBridge } from "../studio-connection";

const f = vi.hoisted(() => ({
  sessionId: "",
  errors: [] as string[],
  transports: [] as Array<{
    options: Parameters<typeof createStudioTransportBridge>[0];
    dispose: ReturnType<typeof vi.fn>;
    received: unknown[];
  }>,
  downloads: [] as Array<{ disposed: boolean; dispose: ReturnType<typeof vi.fn> }>,
  downloadMessages: [] as unknown[],
  cleanup: undefined as Promise<void> | undefined,
  trusted: true,
}));

vi.mock("vscode", () => ({
  env: { uriScheme: "vscode" },
  workspace: {
    get isTrusted() {
      return f.trusted;
    },
  },
  ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
  ViewColumn: { Active: -1, Beside: -2 },
  window: {
    activeColorTheme: { kind: 2 },
    onDidChangeActiveColorTheme: () => ({ dispose() {} }),
    showErrorMessage: (message: string) => {
      f.errors.push(message);
    },
  },
  Uri: {
    joinPath: (base: { fsPath: string }, ...parts: string[]) => ({
      fsPath: [base.fsPath, ...parts].join("/"),
    }),
  },
}));
vi.mock("node:fs", async (load) => {
  const actual = await load<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: (path: string, ...args: unknown[]) => {
      if (path.endsWith("/studio-inventory.json"))
        return JSON.stringify({ version: 1, files: [], bundle: {} });
      if (path === "/fixture/dist/studio/index.html") return "<html></html>";
      return Reflect.apply(actual.readFileSync, actual, [path, ...args]);
    },
  };
});
vi.mock("../studio", async (load) => ({
  ...(await load<typeof import("../studio")>()),
  createStudioHtml: (input: { sessionId: string }) => {
    f.sessionId = input.sessionId;
    return "<html>Studio fixture</html>";
  },
}));
vi.mock("../runtime-client", () => ({ createRuntimeTransport: vi.fn() }));
vi.mock("../local-connection", () => ({ localCredential: vi.fn() }));
vi.mock("../studio-connection", () => ({
  createStudioTransportBridge: (options: Parameters<typeof createStudioTransportBridge>[0]) => {
    const entry = { options, dispose: vi.fn(), received: [] as unknown[] };
    f.transports.push(entry);
    return {
      receive: (raw: unknown) => {
        entry.received.push(raw);
        return false;
      },
      isConnected: () => true,
      dispose: entry.dispose,
    };
  },
}));
vi.mock("../studio-downloads", () => ({
  createVSCodeStudioSaveProducer: vi.fn(),
  createStudioDownloadBridge: () => {
    const entry = {
      disposed: false,
      dispose: vi.fn(async () => {
        entry.disposed = true;
        await f.cleanup;
      }),
    };
    f.downloads.push(entry);
    return {
      receive: (raw: unknown) => {
        f.downloadMessages.push(raw);
        return false;
      },
      dispose: entry.dispose,
    };
  },
}));
vi.mock("../studio-account", () => ({
  createStudioAccountBridge: () => ({ receive: () => false, dispose: vi.fn() }),
}));
vi.mock("../studio-capabilities", () => ({
  createStudioPreviewCapabilityBridge: () => ({ receive: () => false, dispose: vi.fn() }),
}));
vi.mock("../studio-capabilities/local-session", () => ({
  createStudioLocalOwnerSessionFactory: vi.fn(),
}));
vi.mock("../studio-capabilities/paired-session", () => ({
  createStudioPairedOwnerSessionFactory: vi.fn(),
}));
vi.mock("../../../app/src/features/app-development/app-preview/transport", () => ({
  createHostedPreviewTransport: vi.fn(),
}));
vi.mock("../../../app/src/features/app-development/vscode-studio/capabilities/services", () => ({
  createStudioHostedRenderedSessionFactory: vi.fn(),
}));

import { createStudioShell } from "./index";
import { createStudioPairedOwnerSessionFactory } from "../studio-capabilities/paired-session";

function lastHostMessage(messages: Array<Record<string, unknown>>, kind = "checkpoint") {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.kind === kind) return message;
  }
  throw new Error("CHECKPOINT_MISSING");
}

function editor() {
  const listeners = new Set<(message: unknown) => void>();
  const disposeListeners = new Set<() => void>();
  const sent: Array<Record<string, unknown>> = [];
  const htmlWrites: string[] = [];
  let html = "";
  let rejectReplacement = false;
  let nativeDisposed = false;
  const panel = {
    visible: true,
    reveal: vi.fn(),
    dispose: () => {
      nativeDisposed = true;
      for (const listener of Array.from(disposeListeners)) listener();
    },
    onDidChangeViewState: () => ({ dispose() {} }),
    onDidDispose: (listener: () => void) => {
      disposeListeners.add(listener);
      return { dispose: () => disposeListeners.delete(listener) };
    },
    webview: {
      options: {},
      cspSource: "https://fixture.webview.test",
      asWebviewUri: () => ({ toString: () => "https://fixture.webview.test/resource" }),
      postMessage: async (message: Record<string, unknown>) => {
        sent.push(message);
        return true;
      },
      onDidReceiveMessage: (listener: (message: unknown) => void) => {
        listeners.add(listener);
        return { dispose: () => listeners.delete(listener) };
      },
      get html() {
        return html;
      },
      set html(value: string) {
        if (value && rejectReplacement) {
          rejectReplacement = false;
          throw new Error("fixture replacement failed");
        }
        html = value;
        htmlWrites.push(value);
      },
    },
  };
  const nativeWebview = panel.webview;
  Object.defineProperty(panel, "webview", {
    get() {
      if (nativeDisposed) throw new Error("Webview is disposed");
      return nativeWebview;
    },
  });
  const saveRoute = vi.fn(async () => {});
  const context = {
    extensionUri: { fsPath: "/fixture" },
    extension: { id: "lyrestudio.amble-studio" },
    globalState: { get: () => undefined, update: saveRoute },
    secrets: { get: async () => undefined },
  } as unknown as VSCode.ExtensionContext;
  const emit = (message: Record<string, unknown>) => {
    for (const listener of Array.from(listeners))
      listener({ version: 1, sessionId: f.sessionId, ...message });
  };
  return {
    context,
    panel: panel as unknown as VSCode.WebviewPanel,
    sent,
    htmlWrites,
    emit,
    saveRoute,
    failReplacement() {
      rejectReplacement = true;
    },
  };
}
const selection: StudioHostSelection = {
  kind: "daemon",
  recordId: "fixture-host",
  input: { url: "ws://host.test:1234/ws" },
};
beforeEach(() => {
  f.errors = [];
  f.transports = [];
  f.downloads = [];
  f.downloadMessages = [];
  f.cleanup = undefined;
  f.trusted = true;
  vi.mocked(createStudioPairedOwnerSessionFactory).mockClear();
});

test("the paired shell passes its private current relay reader into the preview owner", async () => {
  const e = editor();
  const readRelayOffer = vi.fn();
  const paired: StudioHostSelection = {
    kind: "paired",
    recordId: "paired-fixture",
    serverId: "paired-host",
    offer: {
      kind: "amble-owner-lan-v1",
      serverId: "paired-host",
      daemonPublicKeyB64: `${"A".repeat(43)}=`,
      endpoint: { address: "192.168.1.40", port: 6777 },
    },
    createTransport: () => {
      throw new Error("fixture does not open sockets");
    },
    readCredential: vi.fn(async () => "private-credential"),
    readRelayOffer,
  };
  const shell = createStudioShell(e.context, async () => paired, { subscribe: () => () => {} });
  shell.open(e.panel);
  await shell.connect();
  const inform = f.transports[0].options.onServerInfo!;
  inform({ serverId: "paired-host" } as Parameters<typeof inform>[0]);
  expect(vi.mocked(createStudioPairedOwnerSessionFactory).mock.calls[0]?.[0].readRelayOffer).toBe(
    readRelayOffer,
  );
  expect(readRelayOffer).not.toHaveBeenCalled();
  expect(paired.readCredential).not.toHaveBeenCalled();
  await shell.dispose();
});

test("Connect preserves a bounded diagnostic code without displaying arbitrary failure content", async () => {
  const e = editor();
  const shell = createStudioShell(
    e.context,
    async () => {
      throw Object.assign(new Error("private invitation and source content"), {
        code: "AMBLE_STUDIO_CONNECTION_INVALID_INPUT",
      });
    },
    { subscribe: () => () => {} },
  );
  shell.open(e.panel);
  await shell.connect();
  expect(f.errors).toHaveLength(1);
  expect(f.errors[0]).toContain("AMBLE_STUDIO_CONNECTION_INVALID_INPUT");
  expect(f.errors[0]).not.toContain("private invitation");
  await shell.dispose();
});

test("Connect discards an unbounded diagnostic rather than reflecting it into editor feedback", async () => {
  const e = editor();
  const shell = createStudioShell(
    e.context,
    async () => {
      throw Object.assign(new Error("private failure"), { code: "secret code with spaces" });
    },
    { subscribe: () => () => {} },
  );
  shell.open(e.panel);
  await shell.connect();
  expect(f.errors[0]).toContain("AMBLE_STUDIO_CONNECT_FAILED");
  expect(f.errors[0]).not.toContain("secret code");
  await shell.dispose();
});

test("Disconnect cancels a pending native Connect and a late selection cannot reconnect", async () => {
  const e = editor();
  let resolveChoice!: (value: StudioHostSelection) => void;
  let signal: AbortSignal | undefined;
  const shell = createStudioShell(
    e.context,
    (abort) => {
      signal = abort;
      return new Promise((resolve) => {
        resolveChoice = resolve;
      });
    },
    { subscribe: () => () => {} },
  );
  shell.open(e.panel);
  const connecting = shell.connect();
  shell.disconnect();
  expect(signal?.aborted).toBe(true);
  resolveChoice(selection);
  await connecting;
  expect(f.transports).toHaveLength(0);
  expect(f.errors).toEqual([]);
  await shell.dispose();
});

test("cancelled Connect releases its slot immediately without letting its late completion unlock a new chooser", async () => {
  const e = editor();
  const choices: Array<(value: StudioHostSelection | undefined) => void> = [];
  const choose = vi.fn(
    () => new Promise<StudioHostSelection | undefined>((resolve) => choices.push(resolve)),
  );
  const shell = createStudioShell(e.context, choose, { subscribe: () => () => {} });
  shell.open(e.panel);
  const oldConnect = shell.connect();
  shell.disconnect();
  const newConnect = shell.connect();
  expect(choose).toHaveBeenCalledTimes(2);
  choices[0](selection);
  await oldConnect;
  await shell.connect();
  expect(choose).toHaveBeenCalledTimes(2);
  expect(f.transports).toHaveLength(0);
  choices[1](selection);
  await newConnect;
  expect(f.transports).toHaveLength(1);
  await shell.dispose();
});

test("closing a tab during its checkpoint lets a new tab reload and suppresses the retired tab's error", async () => {
  const e = editor();
  const next = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  const oldReload = shell.reload();
  e.panel.dispose();
  shell.open(next.panel);
  const newReload = shell.reload();
  expect(next.sent.some((message) => message.kind === "checkpoint")).toBe(true);
  next.emit({ ...lastHostMessage(next.sent), kind: "saved" });
  await Promise.all([oldReload, newReload]);
  expect(f.errors).toEqual([]);
  expect(next.htmlWrites).toHaveLength(3);
  await shell.dispose();
});

test("a retired reload waiting for download cleanup cannot release a newer tab's checkpoint guard", async () => {
  const e = editor();
  const next = editor();
  const choose = vi.fn(async () => selection);
  const shell = createStudioShell(e.context, choose, { subscribe: () => () => {} });
  shell.open(e.panel);
  await shell.connect();
  let release!: () => void;
  f.cleanup = new Promise<void>((resolve) => {
    release = resolve;
  });
  const oldReload = shell.reload();
  e.emit({ ...lastHostMessage(e.sent), kind: "saved" });
  await vi.waitFor(() => expect(f.downloads[0].disposed).toBe(true));
  e.panel.dispose();
  shell.open(next.panel);
  const newReload = shell.reload();
  expect(next.sent.some((message) => message.kind === "checkpoint")).toBe(true);
  release();
  await oldReload;
  await shell.connect();
  expect(choose).toHaveBeenCalledTimes(1);
  next.emit({ ...lastHostMessage(next.sent), kind: "saved" });
  await newReload;
  await shell.connect();
  expect(choose).toHaveBeenCalledTimes(2);
  await shell.dispose();
});

test("successful checkpoint retires old save authority before HTML replacement and reattaches a fresh epoch", async () => {
  const e = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  e.emit({ channel: "lyre.studio", kind: "ready" });
  e.emit({ channel: "lyre.studio", kind: "route", route: "/h/host-a/workspace/workspace-a" });
  await shell.connect();
  let release!: () => void;
  f.cleanup = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reload = shell.reload();
  const checkpoint = lastHostMessage(e.sent);
  e.emit({ ...checkpoint, kind: "saved" });
  await vi.waitFor(() => expect(f.downloads[0].disposed).toBe(true));
  expect(e.htmlWrites).toHaveLength(1);
  expect(f.transports[0].dispose).toHaveBeenCalled();
  e.emit({ channel: "lyre.studio", kind: "route", route: "/open-project" });
  expect(e.saveRoute).toHaveBeenCalledTimes(1);
  release();
  await reload;
  expect(e.htmlWrites).toHaveLength(3);
  e.emit({ channel: "lyre.studio", kind: "ready" });
  expect(lastHostMessage(e.sent, "initialize").route).toBe("/h/host-a/workspace/workspace-a");
  expect(f.transports).toHaveLength(2);
  expect(f.transports[1].options.identity.generation).toBeGreaterThan(
    f.transports[0].options.identity.generation,
  );
  expect(shell.selectedRecordId()).toBe("fixture-host");
  await shell.dispose();
});

test("a failed HTML replacement restores the owning panel and reports window-reload recovery", async () => {
  const e = editor();
  const choose = vi.fn(async () => selection);
  const shell = createStudioShell(e.context, choose, { subscribe: () => () => {} });
  shell.open(e.panel);
  e.emit({ channel: "lyre.studio", kind: "ready" });
  await shell.connect();
  const html = e.panel.webview.html;
  e.failReplacement();
  const reload = shell.reload();
  e.emit({ ...lastHostMessage(e.sent), kind: "saved" });
  await reload;
  expect(e.panel.webview.html).toBe(html);
  expect(f.errors.at(-1)).toContain("AMBLE_STUDIO_RELOAD_FAILED");
  e.emit({ channel: "lyre.studio", kind: "connect" });
  await vi.waitFor(() => expect(choose).toHaveBeenCalledTimes(2));
  await shell.dispose();
});

test("failed draft checkpoint keeps the current renderer and connection available for recovery", async () => {
  const e = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  e.emit({ channel: "lyre.studio", kind: "ready" });
  await shell.connect();
  const reload = shell.reload();
  const checkpoint = lastHostMessage(e.sent);
  e.emit({ channel: "lyre.studio.transport", kind: "send", sequence: 1 });
  e.emit({ channel: "lyre.studio.transport", kind: "ack", sequence: 2 });
  e.emit({ channel: "lyre.studio.download", kind: "abort", requestId: "request_1" });
  expect(
    f.transports[0].received.filter(
      (m) => (m as { channel: string }).channel === "lyre.studio.transport",
    ),
  ).toHaveLength(2);
  expect(f.downloadMessages.some((m) => (m as { kind: string }).kind === "abort")).toBe(true);
  e.emit({ ...checkpoint, kind: "failed" });
  await reload;
  expect(e.htmlWrites).toHaveLength(1);
  expect(f.downloads[0].disposed).toBe(false);
  expect(f.transports[0].dispose).not.toHaveBeenCalled();
  expect(f.errors[0]).toContain("AMBLE_STUDIO_PERSISTENCE_FAILED");
  e.emit({ channel: "lyre.studio", kind: "route", route: "/settings" });
  expect(e.saveRoute).toHaveBeenCalledWith("lyre.studio.navigation", {
    version: 1,
    route: "/settings",
  });
  await shell.dispose();
});

test("host identity change retires downloads and selection as well as its raw transport", async () => {
  const e = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  await shell.connect();
  const inform = f.transports[0].options.onServerInfo!;
  type Info = Parameters<typeof inform>[0];
  inform({ serverId: "first-host" } as Info);
  inform({ serverId: "different-host" } as Info);
  expect(f.downloads[0].disposed).toBe(true);
  expect(f.transports[0].dispose).toHaveBeenCalled();
  expect(shell.selectedRecordId()).toBeUndefined();
  expect(e.sent.some((m) => m.channel === "lyre.studio.host" && m.kind === "disconnect")).toBe(
    true,
  );
  await shell.dispose();
});

test("closing the panel immediately retires save authority and disposal awaits owned cleanup", async () => {
  const e = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  await shell.connect();
  let release!: () => void;
  f.cleanup = new Promise<void>((resolve) => {
    release = resolve;
  });
  let disposed = false;
  const operation = shell.dispose().then(() => {
    disposed = true;
    return undefined;
  });
  expect(f.downloads[0].disposed).toBe(true);
  await Promise.resolve();
  expect(disposed).toBe(false);
  release();
  await operation;
  expect(disposed).toBe(true);
});

test("editor and dock share an explicit host while navigation and closing stay independent", async () => {
  const a = editor();
  const b = editor();
  const choose = vi.fn(async () => selection);
  const studio = createStudioShell(
    a.context,
    choose,
    { subscribe: () => () => {} },
    { getSelection: () => selection },
  );
  const dock = createStudioShell(
    b.context,
    choose,
    { subscribe: () => () => {} },
    { navigationKey: "lyre.studio.docked.navigation", getSelection: () => selection },
  );
  studio.open(a.panel);
  dock.open(b.panel);
  expect(choose).not.toHaveBeenCalled();
  expect(f.transports).toHaveLength(2);
  b.emit({ channel: "lyre.studio", kind: "ready" });
  b.emit({ channel: "lyre.studio", kind: "route", route: "/activity" });
  expect(b.saveRoute).toHaveBeenCalledWith("lyre.studio.docked.navigation", {
    version: 1,
    route: "/activity",
  });
  await dock.dispose();
  expect(f.transports[0].dispose).not.toHaveBeenCalled();
  expect(studio.selectedRecordId()).toBe("fixture-host");
  await studio.dispose();
});

test("Remote Desktop waits for authenticated host identity and never starts capture itself", async () => {
  const e = editor();
  const shell = createStudioShell(e.context, async () => selection, { subscribe: () => () => {} });
  shell.open(e.panel);
  e.emit({ channel: "lyre.studio", kind: "ready" });
  await shell.connect();
  shell.openRemoteDesktop();
  expect(e.sent.some((m) => m.kind === "navigate")).toBe(false);
  const inform = f.transports[0].options.onServerInfo!;
  inform({ serverId: "srv_selected-host" } as Parameters<typeof inform>[0]);
  expect(e.sent.find((m) => m.kind === "navigate")?.route).toBe(
    "/remote-desktop?serverId=srv_selected-host",
  );
  expect(e.sent.some((m) => m.kind === "start")).toBe(false);
  shell.setSelection(undefined);
  expect(shell.selectedRecordId()).toBeUndefined();
  await shell.dispose();
});
