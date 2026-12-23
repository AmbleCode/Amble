import { beforeEach, describe, expect, test, vi } from "vitest";

const handlers = vi.hoisted(() => new Map<string, (event: unknown) => unknown>());
vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown) => unknown) =>
      handlers.set(channel, handler),
    removeHandler: (channel: string) => handlers.delete(channel),
  },
}));

import { ELEVATED_INPUT_AVAILABLE_COMMAND, registerElevatedInputIpc } from "./ipc.js";

beforeEach(() => handlers.clear());

describe("elevated input availability IPC", () => {
  test("answers only trusted windows", async () => {
    registerElevatedInputIpc({
      isTrustedRequest: (event) => (event as { trusted: boolean }).trusted,
      available: () => Promise.resolve(true),
    });
    const handler = handlers.get(ELEVATED_INPUT_AVAILABLE_COMMAND)!;
    await expect(handler({ trusted: true })).resolves.toEqual({ available: true });
    await expect(handler({ trusted: false })).rejects.toThrow("UNTRUSTED");
  });

  test("a failing probe reads as not available", async () => {
    registerElevatedInputIpc({
      isTrustedRequest: () => true,
      available: () => Promise.reject(new Error("boom")),
    });
    await expect(handlers.get(ELEVATED_INPUT_AVAILABLE_COMMAND)!({})).resolves.toEqual({
      available: false,
    });
  });

  test("closing removes the handler", () => {
    const close = registerElevatedInputIpc({ isTrustedRequest: () => true });
    expect(handlers.has(ELEVATED_INPUT_AVAILABLE_COMMAND)).toBe(true);
    close();
    expect(handlers.has(ELEVATED_INPUT_AVAILABLE_COMMAND)).toBe(false);
  });
});
