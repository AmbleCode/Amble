import { expect, test, vi } from "vitest";
import { prepareReplayEditors as existingOwner } from "../git-tools/replay-editor.js";

test("trusted public editor import retains existing owner without starting a lifecycle", async () => {
  const title = process.title;
  const signals = ["SIGTERM", "SIGINT", "message", "disconnect"] as const;
  const listeners = signals.map((signal) => process.listenerCount(signal));
  const facade = await import("./index.js");
  expect(facade.prepareReplayEditors).toBe(existingOwner);
  expect(process.title).toBe(title);
  expect(signals.map((signal) => process.listenerCount(signal))).toEqual(listeners);
});

test("public editor refuses retired or denied authority before plan metadata runtime or file access", async () => {
  const { prepareReplayEditors } = await import("./index.js");
  const forbidden = vi.fn(async (): Promise<never> => {
    throw new Error("unexpected trusted port access");
  });
  const authorize = vi.fn(async () => false);
  const lifetime = new AbortController();
  const ports: Parameters<typeof prepareReplayEditors>[0] = {
    authorize,
    resolvePlan: forbidden,
    registeredMetadata: forbidden,
    assertRegisteredMetadata: forbidden,
    privateRoot: "",
    trustedRuntime: forbidden,
    signal: lifetime.signal,
  };
  const context = { workspaceId: "private-fixture", cwd: "", sourceGeneration: "revision" };
  const query = { planId: "private-plan", revision: "retained-revision" };
  await expect(prepareReplayEditors(ports, context, query)).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(authorize).toHaveBeenCalledOnce();
  expect(forbidden).not.toHaveBeenCalled();
  lifetime.abort();
  authorize.mockClear();
  await expect(prepareReplayEditors(ports, context, query)).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(authorize).not.toHaveBeenCalled();
  expect(forbidden).not.toHaveBeenCalled();
});
