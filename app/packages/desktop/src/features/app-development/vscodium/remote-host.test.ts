import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createRemoteIdeHost, getRemoteIdeHost, setRemoteIdeHost } from "./remote-host.js";

const session = { origin: "http://127.0.0.1:4300", port: 4300, runtimeId: "r", path: "/?folder=x" };
let dir: string | undefined;
afterEach(async () => {
  setRemoteIdeHost(null);
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

function deps(overrides = {}) {
  return {
    inspect: vi.fn(async () => ({ state: "verified" as const, executable: "/ide/node" })),
    standaloneActive: vi.fn(() => false),
    openRemote: vi.fn(async () => session),
    cookieFor: vi.fn(() => null),
    retainRemote: vi.fn(() => () => {}),
    ...overrides,
  };
}

test("the registered host is absent until a build that can run the IDE registers one", () => {
  expect(getRemoteIdeHost()).toBeNull();
  const host = createRemoteIdeHost(deps());
  setRemoteIdeHost(host);
  expect(getRemoteIdeHost()).toBe(host);
});

test("opens an existing absolute folder with the verified engine", async () => {
  dir = await mkdtemp(path.join(tmpdir(), "amble-ide-remote-"));
  const d = deps();
  await expect(createRemoteIdeHost(d).open(dir)).resolves.toEqual(session);
  expect(d.openRemote).toHaveBeenCalledWith("/ide/node", dir);
});

test("refuses relative paths, files and missing folders before touching the engine", async () => {
  dir = await mkdtemp(path.join(tmpdir(), "amble-ide-remote-"));
  const file = path.join(dir, "a.txt");
  await writeFile(file, "x");
  const d = deps();
  const host = createRemoteIdeHost(d);
  await expect(host.open("relative/dir")).rejects.toThrow("TOOL_RUNTIME_SOURCE");
  await expect(host.open(file)).rejects.toThrow("TOOL_RUNTIME_SOURCE");
  await expect(host.open(path.join(dir, "missing"))).rejects.toThrow("TOOL_RUNTIME_SOURCE");
  expect(d.openRemote).not.toHaveBeenCalled();
});

test("refuses when the IDE is not installed or its standalone window is open", async () => {
  dir = await mkdtemp(path.join(tmpdir(), "amble-ide-remote-"));
  const missing = deps({ inspect: vi.fn(async () => ({ state: "missing" as const })) });
  await expect(createRemoteIdeHost(missing).open(dir)).rejects.toThrow("TOOL_RUNTIME_MISSING");
  const busy = deps({ standaloneActive: vi.fn(() => true) });
  await expect(createRemoteIdeHost(busy).open(dir)).rejects.toThrow("IDE_WINDOW_OPEN");
  expect(missing.openRemote).not.toHaveBeenCalled();
  expect(busy.openRemote).not.toHaveBeenCalled();
});
