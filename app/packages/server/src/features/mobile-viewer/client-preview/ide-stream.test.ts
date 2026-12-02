import { afterEach, expect, test, vi } from "vitest";
import {
  createIdePreviewAdapters,
  IdeStreamRuntimes,
  IDE_PREVIEW_SCRIPT,
  isIdePreviewTarget,
} from "./ide-stream.js";

const target = { workspaceId: "workspace-one", scriptName: IDE_PREVIEW_SCRIPT };
const running = { port: 4301, runtimeId: "engine-one", path: "/?folder=%2Fwork%2Fproject" };

function ports(overrides: Partial<ConstructorParameters<typeof IdeStreamRuntimes>[0]> = {}) {
  return {
    available: () => true,
    folderOf: vi.fn(async () => "/work/project"),
    ensure: vi.fn(async () => running),
    probe: vi.fn(async () => true),
    ...overrides,
  };
}

let runtimes: IdeStreamRuntimes | undefined;
afterEach(() => {
  runtimes?.close();
  runtimes = undefined;
  vi.useRealTimers();
});

test("only the reserved script name is an IDE target", () => {
  expect(isIdePreviewTarget(target)).toBe(true);
  expect(isIdePreviewTarget({ workspaceId: "workspace-one", scriptName: "web" })).toBe(false);
});

test("an Owner or Developer remote principal starts and resolves the project's IDE", async () => {
  const p = ports();
  runtimes = new IdeStreamRuntimes(p);
  expect(runtimes.resolve("remote:owner", target)).toBeNull();
  await runtimes.launch("remote:owner", target);
  expect(p.ensure).toHaveBeenCalledWith("/work/project");
  expect(runtimes.resolve("remote:owner", target)).toEqual({ port: 4301, runtimeId: "engine-one" });
  expect(runtimes.resolve("rtc:remote:owner", target)).toEqual({
    port: 4301,
    runtimeId: "engine-one",
  });
  expect(runtimes.path(target)).toBe(running.path);
});

test("an app-only viewer can neither start nor resolve the IDE", async () => {
  const p = ports();
  runtimes = new IdeStreamRuntimes(p);
  await expect(runtimes.launch("device-one", target)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(runtimes.launch("rtc:device-one", target)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(p.ensure).not.toHaveBeenCalled();
  await runtimes.launch("remote:owner", target);
  expect(runtimes.resolve("device-one", target)).toBeNull();
  expect(runtimes.resolve("local:device-one", target)).toBeNull();
});

test("concurrent opens share one engine start", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const p = ports({
    ensure: vi.fn(async () => {
      await gate;
      return running;
    }),
  });
  runtimes = new IdeStreamRuntimes(p);
  const first = runtimes.launch("remote:owner", target);
  const second = runtimes.launch("remote:other", target);
  release();
  await Promise.all([first, second]);
  expect(p.ensure).toHaveBeenCalledTimes(1);
});

test("the folder comes from the host, and an archived or unknown workspace is refused", async () => {
  const p = ports({ folderOf: vi.fn(async () => null) });
  runtimes = new IdeStreamRuntimes(p);
  expect(await runtimes.isConfigured(target)).toBe(false);
  await expect(runtimes.launch("remote:owner", target)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(p.ensure).not.toHaveBeenCalled();
});

test("an owner desktop without IDE support is not configured", async () => {
  runtimes = new IdeStreamRuntimes(ports({ available: () => false }));
  expect(await runtimes.isConfigured(target)).toBe(false);
});

test("a stopped engine drops its runtime so dependent leases are revoked", async () => {
  vi.useFakeTimers();
  const probe = vi.fn(async () => true);
  runtimes = new IdeStreamRuntimes(ports({ probe }), 1_000);
  await runtimes.launch("remote:owner", target);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(runtimes.resolve("remote:owner", target)).not.toBeNull();
  probe.mockResolvedValue(false);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(runtimes.resolve("remote:owner", target)).toBeNull();
});

test("adapters route only the reserved target and leave every other script untouched", async () => {
  runtimes = new IdeStreamRuntimes(ports());
  const next = {
    isConfiguredService: vi.fn(async () => true),
    resolve: vi.fn(() => ({ port: 9, runtimeId: "script" })),
    launch: vi.fn(async () => {}),
    onInteraction: vi.fn(() => 1),
    idleDeadline: vi.fn(() => 2),
    idleState: vi.fn(() => ({ appRunning: true })),
    onLeaseRevoked: vi.fn(),
  };
  const adapters = createIdePreviewAdapters(runtimes, next);
  const script = { workspaceId: "workspace-one", scriptName: "web" };
  expect(adapters.resolve("remote:owner", script)).toEqual({ port: 9, runtimeId: "script" });
  expect(await adapters.isConfiguredService(script)).toBe(true);
  adapters.onLeaseRevoked?.("remote:owner", script, 0);
  expect(next.onLeaseRevoked).toHaveBeenCalledTimes(1);

  await adapters.launch("remote:owner", target);
  expect(next.launch).not.toHaveBeenCalled();
  expect(adapters.resolve("remote:owner", target)).toEqual({ port: 4301, runtimeId: "engine-one" });
  expect(adapters.onInteraction?.("remote:owner", target)).toBeNull();
  expect(adapters.idleDeadline?.("remote:owner", target)).toBeNull();
  expect(adapters.idleState?.("remote:owner", target)).toEqual({ appRunning: true });
  adapters.onLeaseRevoked?.("remote:owner", target, 0);
  expect(next.onLeaseRevoked).toHaveBeenCalledTimes(1);
});
