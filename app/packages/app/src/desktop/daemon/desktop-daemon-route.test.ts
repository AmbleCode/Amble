import { expect, test, vi } from "vitest";
import { listenToLocalTransportEvents } from "./desktop-daemon";

const fixture = vi.hoisted(() => ({ receive: (_payload: unknown) => {} }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({
    events: {
      on: async (_name: string, handler: typeof fixture.receive) => {
        fixture.receive = handler;
        return () => {};
      },
    },
  }),
  isElectronRuntime: () => true,
}));
vi.mock("@/desktop/electron/invoke", () => ({ invokeDesktopCommand: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: vi.fn() }));

test("desktop event decoding preserves a valid actual route and drops malformed metadata", async () => {
  const receive = vi.fn();
  const stop = await listenToLocalTransportEvents(receive);
  const route = { type: "directTcp", endpoint: "192.168.1.20:6792" };
  fixture.receive({ sessionId: "test", kind: "open", route });
  expect(receive.mock.calls[0]?.[0].route).toEqual(route);
  fixture.receive({ sessionId: "test", kind: "open", route: { type: "directTcp", endpoint: {} } });
  expect(receive.mock.calls[1]?.[0].route).toBeUndefined();
  stop();
});
