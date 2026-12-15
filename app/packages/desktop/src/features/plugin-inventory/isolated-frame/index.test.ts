import { describe, expect, it, vi } from "vitest";
import { rendererContentSecurityPolicy } from "../../safety/renderer-security/index.js";
import {
  ISOLATED_FRAME_CREATE_CHANNEL,
  ISOLATED_FRAME_RELEASE_CHANNEL,
  setupIsolatedFrames,
} from "./electron.js";
import {
  createIsolatedFrameStore,
  isIsolatedFrameNavigation,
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
    expect(directives.get("sandbox")).toEqual(["allow-scripts", "allow-forms"]);
  });

  it("names no source that reaches the network or the app", () => {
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

describe("who may open a frame", () => {
  function setup() {
    const handlers = new Map<string, (event: never, value: unknown) => unknown>();
    const frames = setupIsolatedFrames({
      ipcMain: { handle: (channel, run) => void handlers.set(channel, run as never) },
      appOrigin: "paseo://app",
      warn: vi.fn(),
    });
    const mainFrame = { url: "paseo://app/design" };
    const contents = { id: 7, mainFrame, on: vi.fn(), once: vi.fn() };
    frames.attach(contents as never);
    const call = (channel: string, value: unknown, sender: unknown, senderFrame: unknown) =>
      handlers.get(channel)!({ sender, senderFrame } as never, value);
    return { call, contents, mainFrame };
  }

  it("answers the app window's top frame only", () => {
    const { call, contents, mainFrame } = setup();
    const url = call(ISOLATED_FRAME_CREATE_CHANNEL, "x", contents, mainFrame) as string;
    expect(url).toMatch(/^paseo:\/\/app\/isolated-frame\//u);
    const child = { url };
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

describe("navigation", () => {
  const app = { url: "paseo://app/design", parent: null };
  const frame = { url: "paseo://app/isolated-frame/one", parent: app };

  it("refuses a navigation the isolated page starts, from itself or a frame inside it", () => {
    expect(isIsolatedFrameNavigation({ initiator: frame, frame }, "paseo://app")).toBe(true);
    const nested = { url: "about:blank", parent: frame };
    expect(isIsolatedFrameNavigation({ initiator: nested, frame: nested }, "paseo://app")).toBe(true);
    expect(isIsolatedFrameNavigation({ frame }, "paseo://app")).toBe(true);
  });

  it("lets the app point a frame at another document", () => {
    expect(isIsolatedFrameNavigation({ initiator: app, frame }, "paseo://app")).toBe(false);
  });
});
