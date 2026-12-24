import { expect, test, vi } from "vitest";
import type { WebContents } from "electron";
import { registerPrivatePreviewIpc } from "./index.js";

const fixture = vi.hoisted(() => ({ handlers: new Map(), request: vi.fn() }));
vi.mock("electron", () => ({
  app: { on: vi.fn() },
  ipcMain: { handle: (name: string, handler: unknown) => fixture.handlers.set(name, handler) },
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: fixture.request }));
vi.mock("./simulator.js", () => ({ registerNativeSimulatorIpc: vi.fn() }));
vi.mock("./local-simulator.js", () => ({ localSimulatorConnection: vi.fn() }));
vi.mock("./viewer.js", () => ({ closeAllPreviewViewers: vi.fn() }));
vi.mock("./rtc-host-ipc.js", () => ({}));
vi.mock("./rendered-browser.js", () => ({}));
vi.mock("./transport.js", () => ({}));
vi.mock("./credentials.js", () => ({ connections: vi.fn() }));

test("stream discovery forwards once through local owner IPC and refuses guests, subframes and untrusted windows", async () => {
  const trusted = { getType: () => "window", mainFrame: {} };
  registerPrivatePreviewIpc(
    (sender) => sender === (trusted as unknown as WebContents),
    async () => undefined,
  );
  const handler = fixture.handlers.get("amble:client-preview:streamSources");
  expect(handler).toBeTypeOf("function");
  for (const event of [
    { sender: trusted, senderFrame: {} },
    {
      sender: { getType: () => "webview", mainFrame: trusted.mainFrame },
      senderFrame: trusted.mainFrame,
    },
    {
      sender: { getType: () => "window", mainFrame: trusted.mainFrame },
      senderFrame: trusted.mainFrame,
    },
  ])
    expect(() => handler(event)).toThrow("PREVIEW_OWNER_REQUIRED");
  expect(fixture.request).not.toHaveBeenCalled();
  const sources = [{ id: "notes", displayLabel: "Notes preview" }];
  fixture.request.mockResolvedValue(sources);
  await expect(handler({ sender: trusted, senderFrame: trusted.mainFrame })).resolves.toEqual(
    sources,
  );
  expect(fixture.request).toHaveBeenCalledExactlyOnceWith(
    "client-preview",
    "/stream-sources",
    undefined,
  );
});
