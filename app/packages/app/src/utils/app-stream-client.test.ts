/** @vitest-environment jsdom */
import { expect, test, vi, beforeEach } from "vitest";
import { createAppStreamPorts } from "./app-stream-client.web";

const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[], legacy: false }));
vi.mock("@/utils/preview-channel.web", () => ({
  openWebPreviewChannel: async () => {
    let receive: (value: string) => void = () => undefined;
    return {
      message: (listener: typeof receive) => {
        receive = listener;
        return () => undefined;
      },
      closed: () => () => undefined,
      close: vi.fn(),
      send: async (raw: string) => {
        const request = JSON.parse(raw);
        if (!request || typeof request !== "object") throw new Error("DOUBLE_ENCODED");
        wire.sent.push(request);
        let reply: object = { ready: true };
        if (wire.legacy && request.includePreviewCapabilities)
          reply = { type: "amble.identity.denied", code: "OWNER_ADMISSION_DENIED" };
        else if (request.type === "amble.preview.link") reply = { linked: true };
        queueMicrotask(() => receive(JSON.stringify(reply)));
      },
    };
  },
}));
vi.mock("@/features/pairing/client-identity", () => ({
  identityRequest: async (
    _server: string,
    _purpose: string,
    _key: string,
    request: unknown,
    open: () => Promise<unknown>,
    exchange: (channel: unknown, input: unknown) => Promise<unknown>,
  ) => exchange(await open(), request),
}));
const offer = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "key",
  direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
};
beforeEach(() => {
  wire.sent = [];
  wire.legacy = false;
});
test("real stream adapter encodes enrollment, stream and link once", async () => {
  const ports = createAppStreamPorts();
  await ports.enrollRequest(offer, "code");
  const channel = await ports.openChannel(offer);
  await ports.exchange(channel, {
    type: "amble.stream.open",
    credential: "c",
    sourceId: "app",
    grant: "view",
  });
  await ports.linkRequest(offer, "c");
  expect(wire.sent).toEqual([
    { type: "amble.preview.enroll", code: "code" },
    { type: "amble.stream.open", credential: "c", sourceId: "app", grant: "view" },
    { type: "amble.preview.link", credential: "c", includePreviewCapabilities: true },
  ]);
});
test("old strict host rejection falls back to unchanged plain authenticated link", async () => {
  wire.legacy = true;
  expect(await createAppStreamPorts().linkRequest(offer, "c")).toEqual({ linked: true });
  expect(wire.sent).toEqual([
    { type: "amble.preview.link", credential: "c", includePreviewCapabilities: true },
    { type: "amble.preview.link", credential: "c" },
  ]);
});
