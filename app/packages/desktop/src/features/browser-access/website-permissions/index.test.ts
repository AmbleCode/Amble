import { EventEmitter } from "node:events";
import type { Session, WebContents } from "electron";
import { expect, test, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: {}, dialog: {} }));
import { installWebsitePermissions, websitePermissionCopy } from "./index.js";

function fixture() {
  let request!: NonNullable<Parameters<Session["setPermissionRequestHandler"]>[0]>;
  let check!: NonNullable<Parameters<Session["setPermissionCheckHandler"]>[0]>;
  const profile = {
    setPermissionRequestHandler(handler: typeof request) {
      request = handler;
    },
    setPermissionCheckHandler(handler: typeof check) {
      check = handler;
    },
  } as Session;
  const frame = {
    url: "https://app.example/",
    detached: false,
    processId: 1,
    routingId: 1,
    framesInSubtree: [] as unknown[],
  };
  frame.framesInSubtree = [frame];
  const contents = Object.assign(new EventEmitter(), {
    session: profile,
    mainFrame: frame,
    getURL: () => frame.url,
    isDestroyed: () => false,
  }) as unknown as WebContents;
  const prompt = vi.fn().mockResolvedValue(true);
  const dispose = installWebsitePermissions(profile, prompt);
  const ask = (permission = "media", details: object = { mediaTypes: ["video"] }) => {
    const reply = vi.fn();
    request(contents, permission as "media", reply, {
      requestingUrl: frame.url,
      isMainFrame: true,
      ...details,
    });
    return reply;
  };
  const allowed = (mediaType: "audio" | "video" = "video", origin = "https://app.example") =>
    check(contents, "media", origin, { mediaType, isMainFrame: true });
  return { profile, contents, frame, prompt, dispose, ask, allowed, check };
}

test("microphone consent warns about recording this computer and trusting the page", () => {
  const copy = websitePermissionCopy({
    origin: "http://127.0.0.1:4444",
    embeddingOrigin: "paseo://app",
    capabilities: ["microphone"],
  });
  expect(copy.message).toBe("http://127.0.0.1:4444 wants to use your microphone");
  expect(copy.detail).toContain("record audio from this computer's microphone");
  expect(copy.detail).toContain("Allow it only if you trust this page");
  expect(copy.detail).toContain("until the page navigates or the preview closes");
});

test("camera and microphone together name both devices and the embedding page", () => {
  const copy = websitePermissionCopy({
    origin: "https://camera.example",
    embeddingOrigin: "https://app.example",
    capabilities: ["camera", "microphone"],
  });
  expect(copy.message).toBe("https://camera.example wants to use your camera and microphone");
  expect(copy.detail).toContain("Embedded in https://app.example.");
  expect(copy.detail).toContain("camera");
  expect(copy.detail).toContain("microphone");
});

test("camera, microphone and notifications each require explicit consent", async () => {
  const f = fixture();
  expect(f.allowed()).toBe(false);
  const camera = f.ask();
  expect(camera).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(camera).toHaveBeenCalledWith(true));
  expect(f.allowed()).toBe(true);
  expect(f.allowed("audio")).toBe(false);
  expect(f.allowed("video", "https://other.example")).toBe(false);
  const microphone = f.ask("media", { mediaTypes: ["audio"] });
  await vi.waitFor(() => expect(microphone).toHaveBeenCalledWith(true));
  const notifications = f.ask("notifications", {});
  await vi.waitFor(() => expect(notifications).toHaveBeenCalledWith(true));
  expect(f.prompt.mock.calls.map(([input]) => input.capabilities)).toEqual([
    ["camera"],
    ["microphone"],
    ["notifications"],
  ]);
  f.dispose();
});

test("preview error Copy can write the clipboard without a device-consent prompt", () => {
  const f = fixture();
  expect(
    f.check(f.contents, "clipboard-sanitized-write", "https://app.example", { isMainFrame: true }),
  ).toBe(true);
  expect(f.ask("clipboard-sanitized-write", {})).toHaveBeenCalledExactlyOnceWith(true);
  expect(f.prompt).not.toHaveBeenCalled();
  expect(f.allowed()).toBe(false);
  expect(f.allowed("audio")).toBe(false);
  f.dispose();
});

test("clipboard writes do not grant clipboard reads or other capabilities", () => {
  const f = fixture();
  f.ask("clipboard-sanitized-write", {});
  for (const permission of [
    "clipboard-read",
    "deprecated-sync-clipboard-read",
    "display-capture",
  ] as const) {
    expect(f.check(f.contents, permission, "https://app.example", { isMainFrame: true })).toBe(
      false,
    );
    expect(f.ask(permission, {})).toHaveBeenCalledExactlyOnceWith(false);
  }
  expect(f.prompt).not.toHaveBeenCalled();
  f.dispose();
});

test("clipboard writes require a live HTTP page in the correct session", () => {
  const f = fixture();
  const allowed = (contents: WebContents | null, origin = "https://app.example") =>
    f.check(contents, "clipboard-sanitized-write", origin, { isMainFrame: true });
  expect(allowed(null)).toBe(false);
  expect(allowed(f.contents, "https://other.example")).toBe(false);
  expect(
    f.ask("clipboard-sanitized-write", { requestingUrl: "https://other.example" }),
  ).toHaveBeenCalledWith(false);
  const otherSession = Object.assign(Object.create(f.contents), { session: {} });
  expect(allowed(otherSession)).toBe(false);
  const destroyed = Object.assign(Object.create(f.contents), { isDestroyed: () => true });
  expect(allowed(destroyed)).toBe(false);
  f.frame.detached = true;
  expect(allowed(f.contents)).toBe(false);
  f.frame.detached = false;
  f.frame.url = "file:///fixture.html";
  expect(allowed(f.contents, f.frame.url)).toBe(false);
  expect(f.ask("clipboard-sanitized-write", {})).toHaveBeenCalledWith(false);
  f.dispose();
});

test("embedded clipboard writes keep the requesting-frame checks", () => {
  const f = fixture();
  const child = {
    url: "https://embedded.example/log",
    detached: false,
    processId: 2,
    routingId: 2,
  };
  f.frame.framesInSubtree.push(child);
  const check = () =>
    f.check(f.contents, "clipboard-sanitized-write", "https://embedded.example", {
      isMainFrame: false,
    });
  expect(check()).toBe(true);
  expect(
    f.ask("clipboard-sanitized-write", { requestingUrl: child.url, isMainFrame: false }),
  ).toHaveBeenCalledWith(true);
  f.frame.framesInSubtree.push({ ...child, routingId: 3 });
  expect(check()).toBe(false);
  expect(
    f.ask("clipboard-sanitized-write", { requestingUrl: child.url, isMainFrame: false }),
  ).toHaveBeenCalledWith(false);
  expect(f.prompt).not.toHaveBeenCalled();
  f.dispose();
});

test("clipboard writes fail closed when the preview permission owner is disposed", () => {
  const f = fixture();
  f.dispose();
  expect(
    f.check(f.contents, "clipboard-sanitized-write", "https://app.example", { isMainFrame: true }),
  ).toBe(false);
  expect(f.ask("clipboard-sanitized-write", {})).toHaveBeenCalledExactlyOnceWith(false);
});

test("denial, ambiguous media and unsupported capabilities fail closed", async () => {
  const f = fixture();
  f.prompt.mockResolvedValue(false);
  const camera = f.ask();
  await vi.waitFor(() => expect(camera).toHaveBeenCalledWith(false));
  expect(f.allowed()).toBe(false);
  expect(f.ask()).toHaveBeenCalledWith(false);
  expect(f.ask("media", { mediaTypes: [] })).toHaveBeenCalledWith(false);
  expect(f.ask("media", { mediaTypes: ["display"] })).toHaveBeenCalledWith(false);
  expect(f.ask("display-capture")).toHaveBeenCalledWith(false);
  expect(f.ask("clipboard-read")).toHaveBeenCalledWith(false);
  expect(f.prompt).toHaveBeenCalledTimes(1);
  f.dispose();
});

test("iframe consent is bound to the embedding page and exact requesting frame", async () => {
  const f = fixture();
  const child = { url: "https://video.example/call", detached: false, processId: 2, routingId: 2 };
  f.frame.framesInSubtree.push(child);
  const reply = f.ask("media", {
    requestingUrl: child.url,
    isMainFrame: false,
    mediaTypes: ["audio"],
  });
  await vi.waitFor(() => expect(reply).toHaveBeenCalledWith(true));
  expect(f.prompt).toHaveBeenCalledWith(
    expect.objectContaining({
      origin: "https://video.example",
      embeddingOrigin: "https://app.example",
      capabilities: ["microphone"],
    }),
  );
  expect(
    f.check(f.contents, "media", "https://video.example", {
      mediaType: "audio",
      isMainFrame: false,
    }),
  ).toBe(true);
  expect(f.allowed("audio")).toBe(false);
  child.routingId++;
  expect(
    f.check(f.contents, "media", "https://video.example", {
      mediaType: "audio",
      isMainFrame: false,
    }),
  ).toBe(false);
  f.dispose();
});

test("navigation, renderer loss and disposal revoke decisions and pending replies", async () => {
  for (const event of ["did-start-navigation", "render-process-gone", "destroyed", "dispose"]) {
    const f = fixture();
    let allow!: (value: boolean) => void;
    f.prompt.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          allow = resolve;
        }),
    );
    const reply = f.ask();
    await vi.waitFor(() => expect(f.prompt).toHaveBeenCalledOnce());
    if (event === "dispose") f.dispose();
    else f.contents.emit(event, {}, "https://app.example/other", false);
    expect(reply).toHaveBeenCalledExactlyOnceWith(false);
    allow(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reply).toHaveBeenCalledTimes(1);
    expect(f.allowed()).toBe(false);
    f.dispose();
  }
});

test("duplicate requests share one prompt and cached approval ends on navigation", async () => {
  const f = fixture();
  const first = f.ask();
  const duplicate = f.ask();
  expect(f.ask("notifications")).toHaveBeenCalledWith(false);
  await vi.waitFor(() => expect(first).toHaveBeenCalledWith(true));
  expect(duplicate).toHaveBeenCalledWith(true);
  expect(f.ask()).toHaveBeenCalledWith(true);
  expect(f.prompt).toHaveBeenCalledOnce();
  f.contents.emit("did-start-navigation", {}, f.frame.url, false);
  expect(f.allowed()).toBe(false);
  f.dispose();
});
