import { expect, test, vi } from "vitest";
vi.mock("../../agent-tools/tool-runtime/index.js", () => ({
  spawnProjectProcess: vi.fn(),
  stopProjectProcess: vi.fn(),
}));
const startIdeEngine = vi.hoisted(() => vi.fn());
vi.mock("./engine.js", () => ({ startIdeEngine }));
import {
  buildIdeViewUrl,
  IDE_VIEW_PARTITION,
  IdeViewRuntime,
  isAllowedIdeViewAttach,
  rememberIdeViewOrigin,
} from "./view.js";

const origin = "http://127.0.0.1:23456";

test("the embedded workbench URL opens the project folder", () => {
  const url = new URL(buildIdeViewUrl(origin, "/work/project", undefined));
  expect(url.origin).toBe(origin);
  expect(url.searchParams.get("folder")).toBe("/work/project");
  expect(url.searchParams.get("payload")).toBeNull();
});

test("Windows drive paths use the canonical lowercase drive letter", () => {
  const url = new URL(buildIdeViewUrl(origin, "C:\\Work\\Planner", undefined));
  expect(url.searchParams.get("folder")).toBe("/c:/Work/Planner");
});

test("a clicked file adds the reviewed payload with line and column", () => {
  const url = new URL(
    buildIdeViewUrl(origin, "/work/project", {
      path: "/work/project/src/app.ts",
      lineStart: 12,
      columnStart: 4,
    }),
  );
  const payload = JSON.parse(url.searchParams.get("payload") ?? "[]");
  expect(payload).toEqual([
    ["gotoLineMode", "true"],
    ["openFile", "vscode-remote://127.0.0.1:23456/work/project/src/app.ts:12:4"],
  ]);
});

test("files outside the workspace folder are rejected", () => {
  expect(() => buildIdeViewUrl(origin, "/work/project", { path: "/work/other/secret.ts" })).toThrow(
    "TOOL_RUNTIME_SOURCE",
  );
});

test("relative folders and files are rejected", () => {
  expect(() => buildIdeViewUrl(origin, "work/project", undefined)).toThrow("TOOL_RUNTIME_SOURCE");
  expect(() => buildIdeViewUrl(origin, "/work/project", { path: "src/app.ts" })).toThrow(
    "TOOL_RUNTIME_SOURCE",
  );
});

test("reopening the same folder keeps the running editor URL", async () => {
  startIdeEngine.mockResolvedValue({ origin, token: "token", stop: vi.fn() });
  const runtime = new IdeViewRuntime("/ide-data", IDE_VIEW_PARTITION, async () => {});
  const first = await runtime.open("/ide/node", "/work/project", {
    path: "/work/project/first.ts",
  });
  const second = await runtime.open("/ide/node", "/work/project", {
    path: "/work/project/second.ts",
  });
  expect(second.url).toBe(first.url);
  expect(second.url).toContain("first.ts");
  expect(startIdeEngine).toHaveBeenCalledTimes(1);
  await runtime.stop();
});

test("only the running origin may attach in the dedicated partition", () => {
  expect(isAllowedIdeViewAttach({ partition: IDE_VIEW_PARTITION, src: origin })).toBe(false);
  rememberIdeViewOrigin(origin);
  expect(
    isAllowedIdeViewAttach({ partition: IDE_VIEW_PARTITION, src: `${origin}/?folder=x` }),
  ).toBe(true);
  expect(isAllowedIdeViewAttach({ partition: IDE_VIEW_PARTITION, src: "http://127.0.0.1:1" })).toBe(
    false,
  );
  expect(isAllowedIdeViewAttach({ partition: "persist:other", src: origin })).toBe(false);
  rememberIdeViewOrigin(null);
  expect(isAllowedIdeViewAttach({ partition: IDE_VIEW_PARTITION, src: origin })).toBe(false);
});

test("a second folder reuses the running engine instead of restarting it", async () => {
  startIdeEngine.mockClear();
  const stop = vi.fn();
  startIdeEngine.mockResolvedValue({ origin, token: "token", stop });
  const runtime = new IdeViewRuntime("/ide-data", IDE_VIEW_PARTITION, async () => {});
  const remote = await runtime.openRemote("/ide/node", "/work/project");
  expect(remote.port).toBe(23456);
  expect(remote.origin).toBe(origin);
  expect(new URL(remote.path, origin).searchParams.get("folder")).toBe("/work/project");
  expect(remote.runtimeId).toMatch(/^[0-9a-f]{32}$/);
  expect(remote.runtimeId).not.toContain("token");
  await runtime.open("/ide/node", "/work/other");
  const again = await runtime.openRemote("/ide/node", "/work/third");
  expect(again.runtimeId).toBe(remote.runtimeId);
  expect(startIdeEngine).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  await runtime.stop();
  expect(stop).toHaveBeenCalledTimes(1);
});

test("only the engine's own loopback port receives the connection cookie", async () => {
  startIdeEngine.mockResolvedValue({ origin, token: "token", stop: vi.fn() });
  const runtime = new IdeViewRuntime("/ide-data", IDE_VIEW_PARTITION, async () => {});
  expect(runtime.cookieFor(23456)).toBeNull();
  await runtime.openRemote("/ide/node", "/work/project");
  expect(runtime.cookieFor(23456)).toEqual({ origin, name: "vscode-tkn", value: "token" });
  expect(runtime.cookieFor(4300)).toBeNull();
  await runtime.stop();
  expect(runtime.cookieFor(23456)).toBeNull();
});

test("an idle streamed engine stops after the last view is released, not while one is held", async () => {
  vi.useFakeTimers();
  try {
    const stop = vi.fn();
    startIdeEngine.mockResolvedValue({ origin, token: "token", stop });
    const runtime = new IdeViewRuntime("/ide-data", IDE_VIEW_PARTITION, async () => {});
    await runtime.openRemote("/ide/node", "/work/project");
    const release = runtime.retainRemote();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(stop).not.toHaveBeenCalled();
    release();
    release();
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
    expect(stop).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("the engine can only be held while idle, and cannot start while held", async () => {
  const stop = vi.fn().mockResolvedValue(undefined);
  startIdeEngine.mockResolvedValue({ origin, token: "token", stop });
  const runtime = new IdeViewRuntime("/ide-data", IDE_VIEW_PARTITION, async () => {});
  const folder = process.platform === "win32" ? "C:\\work" : "/work";

  const release = runtime.holdIdle()!;
  await expect(runtime.open("/node", folder)).rejects.toThrow("TOOL_RUNTIME_SETUP");
  release();

  const opening = runtime.open("/node", folder);
  expect(runtime.holdIdle()).toBeNull();
  await opening;
  expect(runtime.holdIdle()).toBeNull();
  expect(stop).not.toHaveBeenCalled();

  await runtime.stop();
  expect(runtime.holdIdle()).not.toBeNull();
});
