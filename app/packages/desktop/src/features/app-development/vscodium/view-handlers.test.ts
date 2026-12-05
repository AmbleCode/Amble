import { expect, test, vi } from "vitest";
import type { IdeViewRuntime } from "./view.js";
import { createIdeViewHandler } from "./view-handlers.js";

function harness(
  overrides: {
    inspect?: () => Promise<{ state: "missing" | "invalid" | "verified"; executable?: string }>;
    open?: ReturnType<typeof vi.fn>;
    session?: unknown;
  } = {},
) {
  const open =
    overrides.open ??
    vi.fn(async () => ({
      origin: "http://127.0.0.1:1",
      partition: "amble-vscodium-ide",
      url: "http://127.0.0.1:1/?folder=/work",
    }));
  const runtime = {
    get session() {
      return overrides.session ?? null;
    },
    open,
    stop: vi.fn(async () => {}),
  } as unknown as IdeViewRuntime;
  const inspect =
    overrides.inspect ??
    vi.fn(async () => ({ state: "verified" as const, executable: "/ide/node" }));
  return {
    open,
    runtime,
    handler: createIdeViewHandler({ runtime, inspect }, () => true),
  };
}

test("a missing installed engine never starts it", async () => {
  const { open, handler } = harness({ inspect: async () => ({ state: "missing" }) });
  await expect(handler({}, { action: "open", folder: "/work" })).resolves.toEqual({
    installed: false,
    running: false,
  });
  expect(open).not.toHaveBeenCalled();
});

test("a verified engine starts once with the workspace folder and file location", async () => {
  const { open, handler } = harness();
  await expect(
    handler(
      {},
      {
        action: "open",
        folder: "/work",
        filePath: "/work/src/app.ts",
        lineStart: 8,
        columnStart: 2,
      },
    ),
  ).resolves.toMatchObject({ installed: true, running: true });
  expect(open).toHaveBeenCalledWith("/ide/node", "/work", {
    path: "/work/src/app.ts",
    lineStart: 8,
    columnStart: 2,
  });
});

test("relative paths are rejected before any launch", async () => {
  const { open, handler } = harness();
  await expect(handler({}, { action: "open", folder: "work" })).rejects.toThrow(
    "TOOL_RUNTIME_SOURCE",
  );
  await expect(
    handler({}, { action: "open", folder: "/work", filePath: "src/app.ts" }),
  ).rejects.toThrow("TOOL_RUNTIME_SOURCE");
  expect(open).not.toHaveBeenCalled();
});

test("stop releases the engine and reports the inspected state", async () => {
  const { runtime, handler } = harness();
  await expect(handler({}, { action: "stop" })).resolves.toEqual({
    installed: true,
    running: false,
  });
  expect(runtime.stop).toHaveBeenCalled();
});

test("an engine failure is reported without throwing at the renderer", async () => {
  const open = vi.fn(async () => {
    throw new Error("TOOL_RUNTIME_SETUP");
  });
  const { handler } = harness({ open });
  await expect(handler({}, { action: "open", folder: "/work" })).resolves.toEqual({
    installed: true,
    running: false,
    code: "TOOL_RUNTIME_SETUP",
  });
});

test("untrusted senders are denied", async () => {
  const runtime = { session: null, open: vi.fn(), stop: vi.fn() } as unknown as IdeViewRuntime;
  const handler = createIdeViewHandler(
    { runtime, inspect: async () => ({ state: "verified", executable: "/ide/node" }) },
    () => false,
  );
  await expect(handler({}, { action: "get" })).rejects.toThrow("PREVIEW_IPC_DENIED");
});
