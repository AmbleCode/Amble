import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { rendererContentSecurityPolicy } from "../../safety/renderer-security/index.js";
import {
  ISOLATED_FRAME_CREATE_CHANNEL,
  ISOLATED_FRAME_RELEASE_CHANNEL,
  setupIsolatedFrames,
} from "./electron.js";
import {
  createIsolatedFrameStore,
  hostPage,
  hostPagePolicy,
  HOST_PAGE_SCRIPT_HASH,
  ISOLATED_FRAME_LOADED_CHANNEL,
  ISOLATED_FRAME_MESSAGE_CHANNEL,
  ISOLATED_FRAME_PARTITIONS,
  isAllowedFrameRequest,
  isPublicAddress,
  isRefusedFrameNavigation,
  ISOLATED_FRAME_NETWORK_POLICY,
  ISOLATED_FRAME_POLICY,
} from "./index.js";

const directives = new Map(
  ISOLATED_FRAME_POLICY.split("; ").map((part) => {
    const [name, ...sources] = part.split(" ");
    return [name, sources];
  }),
);

describe("the isolated frame's policy", () => {
  it("sandboxes the response itself, with an opaque origin", () => {
    expect(directives.get("treat-as-public-address")).toEqual([]);
    expect(directives.get("sandbox")).toEqual(["allow-scripts", "allow-forms"]);
  });

  it("opens only public https and wss when a document asks for the network", () => {
    expect(ISOLATED_FRAME_NETWORK_POLICY).toContain("sandbox allow-scripts allow-forms");
    expect(ISOLATED_FRAME_NETWORK_POLICY).not.toContain("'self' ");
    expect(ISOLATED_FRAME_NETWORK_POLICY).not.toMatch(/(?:^| )(?:http|ws):|\*/u);
    let next = 0;
    const store = createIsolatedFrameStore(undefined, () => String((next += 1)));
    const closed = store.create(1, "a");
    const open = store.create(1, "b", true);
    const policy = (path: string) => store.respond(path)!.headers.get("content-security-policy");
    expect([policy(closed), policy(open)]).toEqual([
      ISOLATED_FRAME_POLICY,
      ISOLATED_FRAME_NETWORK_POLICY,
    ]);
    expect([store.isNetworked(closed), store.isNetworked(open)]).toEqual([false, true]);
  });

  it("names no source that reaches the network or the app, unless asked", () => {
    const allowed = new Set([
      "'none'",
      "'self'",
      "'unsafe-inline'",
      "'unsafe-eval'",
      "'wasm-unsafe-eval'",
      "data:",
      "blob:",
      "'block'",
      "allow-scripts",
      "allow-forms",
    ]);
    for (const [name, sources] of directives) {
      for (const source of sources) expect(allowed, `${name} ${source}`).toContain(source);
      // 'self' is the app's own origin, so only the question of who may frame the page uses it.
      if (name !== "frame-ancestors") expect(sources, name).not.toContain("'self'");
    }
    for (const name of ["default-src", "frame-src", "object-src", "base-uri", "form-action"]) {
      expect(directives.get(name), name).toEqual(["'none'"]);
    }
  });

  it("leaves the app's own policy as strict as it was", () => {
    const app = rendererContentSecurityPolicy("<html></html>");
    expect(app).toContain("frame-src 'self' https: http: blob:");
    const scripts = app.split("; ").find((part) => part.startsWith("script-src "))!;
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toMatch(/'unsafe-eval'|data:|blob:/u);
  });
});

describe("the document store", () => {
  it("serves a document only at its own address, under the frame policy", async () => {
    const store = createIsolatedFrameStore(undefined, () => "one");
    expect(store.create(1, "<p>hi</p>")).toBe("/isolated-frame/one");
    const response = store.respond("/isolated-frame/one")!;
    expect(response.headers.get("content-security-policy")).toBe(ISOLATED_FRAME_POLICY);
    expect(await response.text()).toBe("<p>hi</p>");
    expect(store.respond("/index.html")).toBeNull();
  });

  it("answers an unknown frame address itself instead of letting the app load", () => {
    const response = createIsolatedFrameStore().respond("/isolated-frame/unknown")!;
    expect(response.status).toBe(404);
    expect(response.headers.get("content-security-policy")).toBe(ISOLATED_FRAME_POLICY);
  });

  it("lets only the owner release a document, and frees a closed window's documents", () => {
    let next = 0;
    const store = createIsolatedFrameStore(undefined, () => String((next += 1)));
    const first = store.create(1, "a");
    const second = store.create(1, "b");
    store.release(2, first);
    expect(store.respond(first)!.status).toBe(200);
    store.release(1, first);
    expect(store.respond(first)!.status).toBe(404);
    store.releaseOwner(1);
    expect(store.respond(second)!.status).toBe(404);
  });

  it("refuses documents over its limits", () => {
    const store = createIsolatedFrameStore({ documentBytes: 4, totalBytes: 6, documents: 2 });
    expect(() => store.create(1, "12345")).toThrow("PLUGIN_FRAME_TOO_LARGE");
    store.create(1, "1234");
    expect(() => store.create(1, "123")).toThrow("PLUGIN_FRAME_TOO_LARGE");
    store.create(1, "12");
    expect(() => store.create(1, "")).toThrow("PLUGIN_FRAME_TOO_LARGE");
    expect(() => store.create(1, 5)).toThrow("PLUGIN_FRAME_REFUSED");
  });
});

function setup() {
  const handlers = new Map<string, (...args: never[]) => unknown>();
  const frames = setupIsolatedFrames({
    ipcMain: { handle: (channel, run) => void handlers.set(channel, run as never) },
    app: { on: vi.fn() },
    appOrigin: "paseo://app",
    warn: vi.fn(),
    guestPreloadPath: "/app/guest-preload.js",
  });
  const mainFrame = { url: "paseo://app/design" };
  const contents = { id: 7, mainFrame, on: vi.fn(), once: vi.fn() };
  frames.attach(contents as never);
  const call = (
    channel: string,
    value: unknown,
    sender: unknown,
    senderFrame: unknown,
    options?: unknown,
  ) =>
    (handlers.get(channel) as (...args: unknown[]) => unknown)(
      { sender, senderFrame },
      value,
      options,
    );
  return { call, contents, mainFrame, frames };
}

describe("who may open a frame", () => {
  it("answers the app window's top frame only", () => {
    const { call, contents, mainFrame } = setup();
    const ticket = call(ISOLATED_FRAME_CREATE_CHANNEL, "x", contents, mainFrame) as {
      url: string;
      partition: string;
    };
    expect(ticket.url).toMatch(/^paseo:\/\/app\/isolated-frame-host\//u);
    expect(ticket.partition).toBe(ISOLATED_FRAME_PARTITIONS.closed);
    const child = { url: ticket.url };
    for (const channel of [ISOLATED_FRAME_CREATE_CHANNEL, ISOLATED_FRAME_RELEASE_CHANNEL]) {
      expect(() => call(channel, "x", contents, child)).toThrow("PLUGIN_FRAME_REFUSED");
      expect(() => call(channel, "x", { mainFrame }, mainFrame)).toThrow("PLUGIN_FRAME_REFUSED");
    }
  });

  it("gives a development server's page nothing, so it keeps using srcdoc", () => {
    const { call, contents, mainFrame } = setup();
    mainFrame.url = "http://localhost:8081/";
    expect(call(ISOLATED_FRAME_CREATE_CHANNEL, "x", contents, mainFrame)).toBeNull();
  });
});

describe("attaching a web view", () => {
  function opened(options: { network?: boolean } = {}) {
    const { call, contents, mainFrame, frames } = setup();
    const ticket = call(ISOLATED_FRAME_CREATE_CHANNEL, "x", contents, mainFrame) as {
      url: string;
      partition: string;
    };
    const networkTicket = options.network
      ? (call(ISOLATED_FRAME_CREATE_CHANNEL, "x", contents, mainFrame, { network: true }) as never)
      : null;
    return { frames, ticket, networkTicket, contents };
  }

  it("admits a web view for a document its own window registered, in the session for its mode", () => {
    const { frames, ticket } = opened();
    expect(frames.allowAttach(7, { src: ticket.url, partition: ticket.partition })).toBe(true);
    // Another window's, a session of the other mode, another address, an extra part: all refused.
    expect(frames.allowAttach(8, { src: ticket.url, partition: ticket.partition })).toBe(false);
    expect(
      frames.allowAttach(7, { src: ticket.url, partition: ISOLATED_FRAME_PARTITIONS.network }),
    ).toBe(false);
    expect(frames.allowAttach(7, { src: ticket.url, partition: "persist:browser" })).toBe(false);
    expect(frames.allowAttach(7, { src: `${ticket.url}?x=1`, partition: ticket.partition })).toBe(
      false,
    );
    expect(
      frames.allowAttach(7, {
        src: ticket.url.replace("isolated-frame-host", "isolated-frame"),
        partition: ticket.partition,
      }),
    ).toBe(false);
    expect(
      frames.allowAttach(7, { src: "https://example.com/", partition: ticket.partition }),
    ).toBe(false);
    expect(frames.allowAttach(7, { partition: ticket.partition })).toBe(false);
  });

  it("replaces what the page asked for with a sandboxed web view that has only the relay preload", () => {
    const { frames, ticket } = opened();
    const webPreferences: Record<string, unknown> = {
      nodeIntegration: true,
      nodeIntegrationInSubFrames: true,
      sandbox: false,
      contextIsolation: false,
      webSecurity: false,
      webviewTag: true,
      preload: "/evil.js",
    };
    const params: Record<string, string> = {
      src: ticket.url,
      partition: ticket.partition,
      preload: "/evil.js",
      allowpopups: "true",
      nodeintegration: "true",
      disablewebsecurity: "true",
      webpreferences: "nodeIntegration=yes",
    };
    frames.configureAttach(webPreferences as never, params);
    expect(params).toEqual({ src: ticket.url, partition: ticket.partition });
    expect(webPreferences).toMatchObject({
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      contextIsolation: true,
      webSecurity: true,
      webviewTag: false,
      preload: "/app/guest-preload.js",
    });
  });
});

describe("the host page", () => {
  const origin = "paseo://app";

  it("is built from a registered document and nothing else", () => {
    const store = createIsolatedFrameStore();
    const path = store.create(1, "<p>x</p>");
    const id = path.slice(path.lastIndexOf("/") + 1);
    const response = store.respondHost(`/isolated-frame-host/${id}`, origin)!;
    expect(response.status).toBe(200);
    expect(store.respondHost("/isolated-frame-host/unknown", origin)!.status).toBe(404);
    expect(store.respondHost("/index.html", origin)).toBeNull();
    expect(store.ownerOf(path)).toBe(1);
    expect(hostPage(id)).toContain(`src="/isolated-frame/${id}"`);
    expect(hostPage(id)).toContain('sandbox="allow-scripts allow-forms"');
    expect(hostPage('"><script>x</script>')).toContain('src="/isolated-frame/invalid"');
  });

  it("runs only its own script, and frames only documents", () => {
    const page = hostPage("0123456789abcdef");
    const script = /<script>([\s\S]*)<\/script>/u.exec(page)![1]!;
    expect(HOST_PAGE_SCRIPT_HASH).toBe(
      `sha256-${createHash("sha256").update(script).digest("base64")}`,
    );
    const policy = hostPagePolicy(origin);
    expect(policy).toContain(`script-src '${HOST_PAGE_SCRIPT_HASH}'`);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain(`frame-src ${origin}/isolated-frame/`);
    expect(policy).not.toContain("script-src *");
    expect(policy).not.toContain("unsafe-eval");
  });

  it("has a preload that needs nothing but electron, so it runs sandboxed", () => {
    const source = readFileSync(new URL("./guest-preload.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/(?:from|require\()\s*["']([^"']+)["']/gu)].map(
      (match) => match[1],
    );
    expect(imports).toEqual(["electron"]);
    expect(source).toContain("exposeInMainWorld");
    expect(source).not.toMatch(/nodeIntegration|process\.|require\(/u);
  });

  it("keeps the preload's channel names in step with the app's", () => {
    const source = readFileSync(new URL("./guest-preload.ts", import.meta.url), "utf8");
    expect(source).toContain(`"${ISOLATED_FRAME_MESSAGE_CHANNEL}"`);
    expect(source).toContain(`"${ISOLATED_FRAME_LOADED_CHANNEL}"`);
    const app = readFileSync(
      new URL("../../../../../app/src/html-frame/desktop-frame.tsx", import.meta.url),
      "utf8",
    );
    expect(app).toContain(`"${ISOLATED_FRAME_MESSAGE_CHANNEL}"`);
    expect(app).toContain(`"${ISOLATED_FRAME_LOADED_CHANNEL}"`);
  });
});

describe("navigation", () => {
  const app = { url: "paseo://app/design", parent: null };
  const frame = { url: "paseo://app/isolated-frame/one", parent: app };
  const nested = { url: "about:blank", parent: frame };
  const closed = () => false;
  const open = () => true;
  const refused = (input: object, networked: () => boolean) =>
    isRefusedFrameNavigation(input, "paseo://app", networked);

  it("refuses a navigation an isolated page starts, from itself or a frame inside it", () => {
    expect(refused({ initiator: frame, frame }, closed)).toBe(true);
    expect(refused({ initiator: nested, frame: nested }, closed)).toBe(true);
    expect(refused({ frame }, closed)).toBe(true);
    expect(refused({ initiator: frame, frame }, open)).toBe(true);
    expect(refused({ initiator: frame, frame: app }, open)).toBe(true);
  });

  it("lets frames embedded in a networked page move inside it", () => {
    expect(refused({ initiator: nested, frame: nested }, open)).toBe(false);
  });

  it("lets the app point a frame at another document", () => {
    expect(refused({ initiator: app, frame }, closed)).toBe(false);
  });
});

describe("addresses an isolated frame may reach", () => {
  const allowed = (url: string, addresses: string[] = ["93.184.216.34"], networked = true) =>
    isAllowedFrameRequest(url, {
      networked,
      appOrigin: "paseo://app",
      resolve: async () => addresses,
      localSubnets: () => ["2a01:4f8:1:2::5/64", "93.184.100.7/24"],
    });

  it.each([
    "127.0.0.1",
    "127.8.8.8",
    "0.0.0.0",
    "10.1.2.3",
    "100.101.102.103",
    "169.254.169.254",
    "172.20.0.1",
    "192.168.1.1",
    "224.0.0.251",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:192.168.0.1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it("accepts public addresses", () => {
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("refuses this computer's own networks, even when their addresses are public", async () => {
    expect(await allowed("https://a.example/", ["93.184.100.9"])).toBe(false);
    expect(await allowed("https://a.example/", ["2a01:4f8:1:2::99"])).toBe(false);
  });

  it("allows public https and wss, and data", async () => {
    expect(await allowed("https://fonts.googleapis.com/css2")).toBe(true);
    expect(await allowed("wss://a.example/socket")).toBe(true);
    expect(await allowed("data:text/plain,x", [], false)).toBe(true);
    expect(await allowed("paseo://app/isolated-frame/one", [], false)).toBe(true);
  });

  it("refuses plain http, local names, private literals and names that resolve to them", async () => {
    for (const url of [
      "http://a.example/",
      "ws://a.example/",
      "file:///etc/passwd",
      "paseo://app/index.html",
      "https://localhost:6767/",
      "https://printer.local/",
      "https://127.1/",
      "https://2130706433/",
      "https://[::1]/",
      "wss://192.168.1.2/",
    ]) {
      expect(await allowed(url), url).toBe(false);
    }
    expect(await allowed("https://rebound.example/", ["93.184.216.34", "127.0.0.1"])).toBe(false);
    expect(await allowed("https://nowhere.example/", [])).toBe(false);
    expect(await allowed("https://a.example/", ["93.184.216.34"], false)).toBe(false);
  });
});
