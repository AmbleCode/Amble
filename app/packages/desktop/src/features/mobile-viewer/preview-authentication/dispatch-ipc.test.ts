import { expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: Record<string, unknown>, raw: unknown) => void>(),
}));
vi.mock("electron", () => ({
  ipcMain: {
    on: (name: string, fn: (event: Record<string, unknown>, raw: unknown) => void) =>
      fixture.handlers.set(name, fn),
    removeListener: (name: string) => fixture.handlers.delete(name),
  },
}));
import { createPreviewAuthDispatchPort } from "./dispatch-ipc.js";
test("dispatch IPC authenticates exact registered sender and main frame before touching a permit", () => {
  const guest = { mainFrame: {}, isDestroyed: () => false };
  const port = createPreviewAuthDispatchPort(guest as never);
  const permit = port.issue(() => {});
  const handler = fixture.handlers.get("amble:preview-auth:dispatch-permit")!;
  const call = (sender: unknown, senderFrame: unknown, raw: unknown) => {
    const event = { sender, senderFrame, returnValue: null as unknown };
    handler(event, raw);
    return event.returnValue;
  };
  expect(call(guest, {}, permit.id)).toBe("PREVIEW_AUTH_CHANGED");
  expect(
    call(
      {
        isDestroyed() {
          throw new Error("unregistered sender was examined");
        },
      },
      {},
      { malicious: true },
    ),
  ).toBe("PREVIEW_AUTH_CHANGED");
  expect(call(guest, guest.mainFrame, permit.id)).toBe("allowed");
  expect(call(guest, guest.mainFrame, permit.id)).toBe("PREVIEW_AUTH_CHANGED");
  port.close();
  port.close();
  expect(fixture.handlers.size).toBe(0);
});
