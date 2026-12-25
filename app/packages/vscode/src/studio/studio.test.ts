import { describe, expect, it, vi } from "vitest";
import {
  createStudioController,
  createStudioHtml,
  parseStudioBundleManifest,
  isStudioAssetPath,
  parseStudioHostMessage,
  rewriteStudioCssAssetRoots,
  rewriteStudioJavaScriptAssetRoots,
  isStudioNativeMessageSource,
} from "./index";
import {
  createStudioRuntime,
  isStudioRoute,
  createStudioStorage,
  installStudioBrowserBoot,
  takeStudioBoot,
  createStudioAppAdapter,
  type StudioBoot,
  type StudioBootWindow,
} from "../../../app/src/features/app-development/vscode-studio";

const sessionId = "studio_session_123456789";
const base = { channel: "amble.studio", version: 1, sessionId } as const;
const initialize = {
  ...base,
  kind: "initialize",
  route: "/open-project",
  theme: "dark",
  visible: true,
} as const;
const identity = { sessionId, channelId: "private_channel", generation: 1 };
function events() {
  const listeners = new Set<(value: unknown) => void>();
  return {
    subscribe: (listener: (value: unknown) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: (value: unknown) => {
      for (const listener of listeners) listener(value);
    },
    count: () => listeners.size,
  };
}
describe("Studio presentation and boot denial", () => {
  it("admits only the bounded remote desktop host selector and no capture or credential query", () => {
    expect(isStudioRoute("/remote-desktop?serverId=srv_selected-host")).toBe(true);
    for (const route of [
      "/remote-desktop?serverId=",
      "/remote-desktop?serverId=" + "x".repeat(257),
      "/remote-desktop?serverId=srv_host&open=desktop",
      "/remote-desktop?serverId=srv_host#token",
      "/remote-desktop?serverId=https://host.test",
      "/remote-desktop?serverId=%73rv_host",
      "/settings?password=private",
    ])
      expect(isStudioRoute(route)).toBe(false);
  });
  it("admits the exact native parent relay while rejecting child and unrelated frames", () => {
    const parent = {};
    const target = { parent };
    expect(isStudioNativeMessageSource(parent, target)).toBe(true);
    expect(isStudioNativeMessageSource(target, target)).toBe(true);
    expect(isStudioNativeMessageSource(null, target)).toBe(true);
    expect(isStudioNativeMessageSource({ parent }, target)).toBe(false);
    expect(isStudioNativeMessageSource({}, target)).toBe(false);
    expect(isStudioNativeMessageSource(undefined, target)).toBe(false);
  });
  it("admits the native owning document when VS Code masks parent and top", () => {
    const target = { parent: null as unknown, origin: "vscode-webview://studio" };
    target.parent = target;
    const owner = {};
    const ownsFrame = (source: unknown, child: unknown) => source === owner && child === target;
    expect(isStudioNativeMessageSource(owner, target, target.origin, ownsFrame)).toBe(true);
    expect(isStudioNativeMessageSource(owner, target, "https://project.test", ownsFrame)).toBe(
      false,
    );
    expect(isStudioNativeMessageSource(owner, target, undefined, ownsFrame)).toBe(false);
    expect(isStudioNativeMessageSource(owner, target, target.origin)).toBe(false);
    expect(isStudioNativeMessageSource({}, target, target.origin, ownsFrame)).toBe(false);
    expect(
      isStudioNativeMessageSource(owner, target, target.origin, () => {
        throw new Error("SecurityError");
      }),
    ).toBe(false);
  });
  it("strips extra properties and rejects routes containing credentials or traversal", () => {
    expect(parseStudioHostMessage({ ...initialize, password: "private" }, sessionId)).toEqual(
      initialize,
    );
    for (const route of [
      "https://example.test",
      "//evil",
      "/a/../b",
      "/join#offer=private",
      "/account?token=private",
      "/%2e%2e/",
      "/a\\b",
    ])
      expect(parseStudioHostMessage({ ...initialize, route }, sessionId)).toBeNull();
  });
  it("rejects stale sessions, versions and invalid transport identity", () => {
    expect(parseStudioHostMessage({ ...initialize, sessionId: "old" }, sessionId)).toBeNull();
    expect(parseStudioHostMessage({ ...initialize, version: 2 }, sessionId)).toBeNull();
    expect(
      parseStudioHostMessage(
        { ...initialize, transport: { ...identity, sessionId: "old" } },
        sessionId,
      ),
    ).toBeNull();
    expect(
      parseStudioHostMessage(
        { ...initialize, transport: { ...identity, generation: -1 } },
        sessionId,
      ),
    ).toBeNull();
    expect(
      parseStudioHostMessage({ ...base, kind: "connection", transport: null }, sessionId)?.kind,
    ).toBe("connection");
  });
  it("does not announce another bootstrap after the app receives replayed initialization", () => {
    const postMessage = vi.fn();
    const runtime = createStudioRuntime({
      sessionId,
      postMessage,
      subscribeMessage: (listener) => {
        listener(initialize);
        return () => {};
      },
      navigate: vi.fn(),
      setVisible: vi.fn(),
      setTheme: vi.fn(),
      disposeResources: vi.fn(),
    });
    expect(runtime.getSnapshot()).toMatchObject({ initialized: true, route: initialize.route });
    expect(postMessage).not.toHaveBeenCalled();
    runtime.dispose();
  });
  it("initializes once, preserves routes while hidden and disposes only tab resources", () => {
    const bus = events();
    const ports = {
      sessionId,
      postMessage: vi.fn(),
      subscribeMessage: bus.subscribe,
      navigate: vi.fn(),
      setVisible: vi.fn(),
      setTheme: vi.fn(),
      disposeResources: vi.fn(),
    };
    const runtime = createStudioRuntime(ports);
    bus.emit({ ...base, kind: "navigate", route: "/settings" });
    expect(ports.navigate).not.toHaveBeenCalled();
    bus.emit(initialize);
    bus.emit(initialize);
    expect(ports.navigate).toHaveBeenCalledTimes(1);
    runtime.recordRoute("/h/host/workspace/work");
    bus.emit({ ...base, kind: "visibility", visible: false });
    expect(runtime.getSnapshot()).toMatchObject({
      visible: false,
      route: "/h/host/workspace/work",
    });
    runtime.dispose();
    runtime.dispose();
    bus.emit(initialize);
    expect(ports.disposeResources).toHaveBeenCalledTimes(1);
    expect(bus.count()).toBe(0);
  });
  it("waits for parent initialization before importing Expo and hands boot over once", async () => {
    const bus = events();
    const target: StudioBootWindow = {};
    const loadApp = vi.fn();
    const api = { postMessage: vi.fn(), getState: () => undefined, setState: vi.fn() };
    const boot = installStudioBrowserBoot({
      target,
      sessionId,
      api,
      subscribeMessage: bus.subscribe,
      loadApp,
      createTransport: vi.fn(),
      onFailure: vi.fn(),
    });
    bus.emit({ ...initialize, sessionId: "wrong" });
    expect(loadApp).not.toHaveBeenCalled();
    bus.emit(initialize);
    bus.emit(initialize);
    expect(loadApp).toHaveBeenCalledTimes(1);
    const taken = takeStudioBoot(target);
    expect(taken?.initial).toEqual(initialize);
    expect(takeStudioBoot(target)).toBeNull();
    boot.dispose();
    expect(bus.count()).toBe(0);
  });
  it("reports sanitized load errors and releases listeners", async () => {
    const bus = events();
    const failed = vi.fn();
    installStudioBrowserBoot({
      target: {},
      sessionId,
      api: { postMessage: vi.fn(), getState: () => null, setState: vi.fn() },
      subscribeMessage: bus.subscribe,
      createTransport: vi.fn(),
      loadApp: () => Promise.reject(new Error("secret provider details")),
      onFailure: failed,
    });
    bus.emit(initialize);
    await Promise.resolve();
    await Promise.resolve();
    expect(failed).toHaveBeenCalledWith("AMBLE_STUDIO_BOOT_FAILED");
    expect(bus.count()).toBe(0);
  });
  it("retains presentation and connection changes during asset loading", () => {
    const bus = events();
    const target: StudioBootWindow = {};
    installStudioBrowserBoot({
      target,
      sessionId,
      api: { postMessage: vi.fn(), getState: () => null, setState: vi.fn() },
      subscribeMessage: bus.subscribe,
      createTransport: vi.fn(),
      loadApp: () => new Promise(() => {}),
      onFailure: vi.fn(),
    });
    bus.emit(initialize);
    bus.emit({ ...base, kind: "connection", transport: identity });
    bus.emit({ ...base, kind: "visibility", visible: false });
    bus.emit({ ...base, kind: "navigate", route: "/settings" });
    const boot = takeStudioBoot(target)!;
    const received = vi.fn();
    boot.subscribe(received);
    expect(received).toHaveBeenCalledWith({
      ...initialize,
      visible: false,
      route: "/settings",
      transport: identity,
    });
    bus.emit({ ...base, kind: "connection", transport: null });
    expect(boot.initial.transport).toBeUndefined();
    boot.dispose();
  });
  it("retires runtime state even when an external disposal owner fails", () => {
    const bus = events();
    const disposeResources = vi.fn(() => {
      throw new Error("failure");
    });
    const runtime = createStudioRuntime({
      sessionId,
      postMessage: vi.fn(),
      subscribeMessage: bus.subscribe,
      navigate: vi.fn(),
      setVisible: vi.fn(),
      setTheme: vi.fn(),
      disposeResources,
    });
    expect(() => runtime.dispose()).toThrow();
    expect(runtime.getSnapshot().disposed).toBe(true);
    expect(bus.count()).toBe(0);
    runtime.dispose();
    expect(disposeResources).toHaveBeenCalledTimes(1);
  });
});
describe("Studio editor controller", () => {
  it("rejects retiring renderer routes and initializes the replacement with retained work", () => {
    const ports = {
      sessionId,
      postMessage: vi.fn(),
      saveRoute: vi.fn(),
      disposeResources: vi.fn(),
      requestConnection: vi.fn(),
    };
    const route = "/h/host-a/workspace/workspace-a";
    const controller = createStudioController(ports, {
      route,
      visible: true,
      theme: "dark",
      transport: identity,
    });
    controller.receive({ ...base, kind: "ready" });
    controller.beginReload();
    controller.receive({ ...base, kind: "route", route: "/open-project" });
    controller.setConnection(null);
    const fresh = { ...identity, generation: 2 };
    controller.setConnection(fresh);
    expect(ports.saveRoute).not.toHaveBeenCalled();
    controller.receive({ ...base, kind: "ready" });
    expect(ports.postMessage).toHaveBeenLastCalledWith({
      ...base,
      kind: "initialize",
      route,
      visible: true,
      theme: "dark",
      transport: fresh,
    });
  });
  it("resumes surviving renderer actions after reload fails", () => {
    const ports = {
      sessionId,
      postMessage: vi.fn(),
      saveRoute: vi.fn(),
      disposeResources: vi.fn(),
      requestConnection: vi.fn(),
    };
    const controller = createStudioController(ports, { visible: true, theme: "dark" });
    controller.receive({ ...base, kind: "ready" });
    controller.beginReload();
    controller.cancelReload();
    controller.receive({ ...base, kind: "connect" });
    expect(ports.requestConnection).toHaveBeenCalledOnce();
  });
  it("sends identity only and routes native connect only for current ready tab", () => {
    const ports = {
      sessionId,
      postMessage: vi.fn(),
      saveRoute: vi.fn(),
      disposeResources: vi.fn(),
      requestConnection: vi.fn(),
    };
    const controller = createStudioController(ports, { visible: true, theme: "dark" });
    controller.receive({ ...base, kind: "connect" });
    expect(ports.requestConnection).not.toHaveBeenCalled();
    controller.receive({ ...base, kind: "ready" });
    controller.setConnection(identity);
    expect(ports.postMessage).toHaveBeenLastCalledWith({
      ...base,
      kind: "connection",
      transport: identity,
    });
    controller.receive({ ...base, kind: "connect", url: "private", password: "private" });
    expect(ports.requestConnection).toHaveBeenCalledTimes(1);
    controller.receive({ ...base, kind: "route", route: "/settings" });
    expect(ports.saveRoute).toHaveBeenCalledWith("/settings");
    controller.dispose();
    controller.receive({ ...base, kind: "connect" });
    expect(ports.requestConnection).toHaveBeenCalledTimes(1);
    expect(ports.disposeResources).toHaveBeenCalledTimes(1);
  });
});
describe("Studio UI persistence", () => {
  it("retains admitted UI values across reload, excludes credentials and wrong versions", async () => {
    let state: unknown = { version: 1, entries: { drafts: "saved", password: "secret" } };
    const api = {
      getState: () => state,
      setState: (value: unknown) => {
        state = value;
      },
    };
    const storage = createStudioStorage(api, ["drafts"]);
    expect(await storage.getItem("drafts")).toBe("saved");
    await storage.setItem("drafts", "changed");
    expect(state).toEqual({ version: 1, entries: { drafts: "changed" } });
    expect(await createStudioStorage(api, ["drafts"]).getItem("drafts")).toBe("changed");
    await expect(storage.getItem("password")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_STORAGE_SCOPE",
    });
    expect(() => createStudioStorage(api, ["@amble:daemon-registry"])).toThrow();
    state = { version: 2, entries: { drafts: "wrong" } };
    expect(await createStudioStorage(api, ["drafts"]).getItem("drafts")).toBeNull();
  });
  it("keeps edits when persistence fails and rejects oversized snapshots atomically", async () => {
    const api = {
      getState: () => ({ version: 1, entries: { drafts: "saved" } }),
      setState: vi.fn(() => {
        throw new Error("unavailable");
      }),
    };
    const storage = createStudioStorage(api, ["drafts"]);
    await expect(storage.setItem("drafts", "new")).rejects.toThrow();
    expect(await storage.getItem("drafts")).toBe("saved");
    await expect(storage.setItem("drafts", "a".repeat(9 * 1024 * 1024))).rejects.toMatchObject({
      code: "AMBLE_STUDIO_STORAGE_LIMIT",
    });
  });
});
describe("Studio assets and CSP", () => {
  it("retains exported font filenames and rejects unsafe asset segments", () => {
    expect(isStudioAssetPath("fonts/Amble Sans (regular).woff2")).toBe(true);
    expect(isStudioAssetPath("fonts/../outside.woff2")).toBe(false);
    const hash = "a".repeat(32);
    for (const name of [
      `_expo/static/js/web/[agentId]-${hash}.js`,
      `_expo/static/js/web/[...rest]-${hash}.js`,
      `_expo/static/js/web/+not-found-${hash}.js`,
    ])
      expect(isStudioAssetPath(name), name).toBe(true);
    for (const name of [
      `_expo/static/js/web/[a/b]-${hash}.js`,
      `_expo/static/js/web/[agentId]-short.js`,
      `_expo/static/js/web/a+b-${hash}.js`,
      `assets/[agentId]-${hash}.js`,
      `_expo/static/js/web/../[agentId]-${hash}.js`,
      `/_expo/static/js/web/[agentId]-${hash}.js`,
    ])
      expect(isStudioAssetPath(name), name).toBe(false);
    expect(
      rewriteStudioJavaScriptAssetRoots('const font="/fonts/Amble Sans (regular).woff2";'),
    ).toBe(
      'const font=(globalThis.__AMBLE_STUDIO_RESOURCE_ROOT__+"/fonts/Amble Sans (regular).woff2");',
    );
    expect(
      rewriteStudioCssAssetRoots(
        'url("/fonts/Amble Sans (regular).woff2")',
        "_expo/static/css/style.css",
      ),
    ).toBe('url("../../../fonts/Amble Sans (regular).woff2")');
  });
  const manifest = {
    version: 1 as const,
    bootstrap: "studio-bootstrap.js",
    scripts: ["_expo/entry.js"],
    styles: ["_expo/style.css"],
  };
  it("rejects traversal, external and executable manifest resources", () => {
    for (const path of [
      "../entry.js",
      "https://evil/entry.js",
      "/entry.js",
      "a//entry.js",
      "a\\entry.js",
      "entry.html",
    ])
      expect(() => parseStudioBundleManifest({ ...manifest, scripts: [path] })).toThrow();
  });
  it("loads only local bootstrap and retains generated typography/reset rules", () => {
    const html = createStudioHtml({
      manifest,
      resourceUri: (path) => `https://webview.vscode-cdn.net/studio/${path}`,
      cspSource: "'self' https://*.vscode-cdn.net",
      nonce: "nonce_1234567890123456",
      sessionId,
      exportHtml:
        '<style id="amble-fonts">@font-face{font-family:Amble;src:url("/assets/font.ttf")}</style><style>html,body,#root{height:100%}</style><script>private()</script>',
    });
    expect(html).toContain("@font-face");
    expect(html).toContain("html,body,#root");
    expect(html).toContain("https://webview.vscode-cdn.net/studio/assets/font.ttf");
    expect(html).not.toContain("private()");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("&#39;unsafe-eval&#39;");
    expect(html).toContain("&#39;wasm-unsafe-eval&#39;");
    expect(html).toContain("script-src-attr &#39;none&#39;");
    expect(html).toContain("default-src &#39;none&#39;");
    expect(html).toContain("&#39;self&#39; https://*.vscode-cdn.net");
    expect(html).toContain('data-resource-root="https://webview.vscode-cdn.net/studio"');
  });
  it("rewrites known Expo assets without changing app/external URLs", () => {
    expect(
      rewriteStudioJavaScriptAssetRoots(
        'const a="/assets/font.ttf",b="https://app.test",c="/api/projects";',
      ),
    ).toBe(
      'const a=(globalThis.__AMBLE_STUDIO_RESOURCE_ROOT__+"/assets/font.ttf"),b="https://app.test",c="/api/projects";',
    );
    expect(
      rewriteStudioCssAssetRoots('url("/assets/font.ttf")', "_expo/static/css/style.css"),
    ).toBe('url("../../../assets/font.ttf")');
  });
  it("rejects credential-bearing CSP origins and nonce/style injection", () => {
    const options = {
      manifest,
      resourceUri: (path: string) => `https://webview.vscode-cdn.net/${path}`,
      cspSource: "https://*.vscode-cdn.net",
      nonce: "nonce_1234567890123456",
      sessionId,
    };
    expect(() =>
      createStudioHtml({ ...options, connectOrigins: ["https://user:private@example.test"] }),
    ).toThrow();
    expect(() => createStudioHtml({ ...options, nonce: "x' unsafe-eval" })).toThrow();
    for (const cspSource of [
      "'self' https://*.vscode-cdn.net; script-src *",
      "'self' https://*.vscode-cdn.net 'unsafe-eval'",
      "https://user:private@example.test",
    ])
      expect(() => createStudioHtml({ ...options, cspSource })).toThrow();
    expect(() =>
      createStudioHtml({ ...options, exportHtml: '<style>@import "https://evil";</style>' }),
    ).toThrow();
  });
});
describe("Studio app transport composition", () => {
  it("starts disconnected, connects only on admitted identity, and retires old selection", () => {
    const bus = events();
    const close = vi.fn();
    const changed = vi.fn();
    const postMessage = vi.fn();
    const transport = {
      close,
      send: vi.fn(),
      onClose: () => () => {},
      onOpen: () => () => {},
      onError: () => () => {},
      onMessage: () => () => {},
    };
    const boot: StudioBoot = {
      initial: initialize,
      api: { postMessage, getState: () => null, setState: vi.fn() },
      subscribe(listener) {
        const unsubscribe = bus.subscribe(listener);
        listener(initialize);
        return unsubscribe;
      },
      dispose: vi.fn(),
      isDisposed: () => false,
      createTransport: () => ({ url: "opaque", transportFactory: () => transport }),
    };
    const app = createStudioAppAdapter(boot, {
      navigate: vi.fn(),
      setVisible: vi.fn(),
      setTheme: vi.fn(),
      connectionChanged: changed,
      disposeResources: vi.fn(),
    });
    expect(app.getConnection()).toBeNull();
    app.requestConnection();
    expect(postMessage).toHaveBeenLastCalledWith({ ...base, kind: "connect" });
    bus.emit({ ...base, kind: "connection", transport: identity });
    const old = app.getConnection()!;
    old.transportFactory({ url: "opaque" });
    bus.emit({ ...base, kind: "connection", transport: { ...identity, generation: 2 } });
    expect(close).toHaveBeenCalledTimes(1);
    expect(() => old.transportFactory({ url: "opaque" })).toThrow("Studio connection changed.");
    bus.emit({ ...base, kind: "connection", transport: identity });
    expect(app.getConnection()?.identity.generation).toBe(2);
    bus.emit({ ...base, kind: "connection", transport: null });
    expect(app.getConnection()).toBeNull();
    app.dispose();
    expect(boot.dispose).toHaveBeenCalledTimes(1);
    expect(bus.count()).toBe(0);
  });
});
