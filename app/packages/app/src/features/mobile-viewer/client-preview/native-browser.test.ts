import { afterEach, expect, test, vi } from "vitest";
import {
  connectSavedBrowserNative,
  getHostedNativeSimulatorBridge,
  openSavedNativeBrowserChannel,
} from "./native-browser";

const f = vi.hoisted(() => ({
  connect: vi.fn(),
  remote: vi.fn(),
  open: vi.fn(),
  cleanup: vi.fn(() => () => {}),
}));
vi.mock("./simulator-channel", () => ({ createNativeSimulatorChannel: f.connect }));
vi.mock("./native-channel.web", () => ({ openNativeChannel: f.open }));
vi.mock("@/features/remote-routes/remote-access/client/index", () => ({
  resolveNativeRemotePreview: f.remote,
  registerRemotePreviewCleanup: f.cleanup,
}));
const record = {
  connectionId: "device",
  credential: "saved-secret",
  label: "Native",
  offer: {
    version: 2 as const,
    serverId: "host",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  },
  nativePreview: {
    target: { workspaceId: "workspace", scriptName: "native" },
    scope: { projectId: "project", targetId: "target", grant: "view" as const },
  },
};
const binding = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  deviceId: "device",
  sessionId: "session",
  grantId: "grant",
  generation: 1,
  grant: "view" as const,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function browser() {
  vi.stubGlobal("window", Object.assign(new EventTarget(), { crypto: globalThis.crypto }));
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  const close = vi.fn();
  f.connect.mockResolvedValue({
    binding,
    viewport: { width: 1080, height: 1920 },
    capture: vi.fn(),
    input: vi.fn(),
    close,
  });
  return close;
}
test("public saved native owner uses the exact enrolled record, caps unknown route and disposes on abort", async () => {
  const close = browser();
  const abort = new AbortController();
  const channel = await connectSavedBrowserNative(record, abort.signal);
  expect(f.connect).toHaveBeenCalledWith(
    expect.objectContaining({
      credential: "saved-secret",
      browserDeviceId: "device",
      expectedProjectId: "project",
      grant: "view",
      targetId: "target",
      enableVideo: false,
    }),
  );
  expect(f.remote).not.toHaveBeenCalled();
  expect(channel.relayed).toBe(true);
  abort.abort();
  expect(close).toHaveBeenCalledTimes(1);
});
test("native identity refresh supplies full saved proof context without an owner resolver", () => {
  const signal = new AbortController().signal;
  openSavedNativeBrowserChannel(record, signal);
  expect(f.open).toHaveBeenCalledWith(record.offer, signal, {
    credential: "saved-secret",
    browserDeviceId: "device",
    target: record.nativePreview.target,
    targetId: "target",
    grant: "view",
    expectedProjectId: "project",
    observe: undefined,
  });
  expect(f.remote).not.toHaveBeenCalled();
});
test("hosted developer facade rejects saved-app requests and resolves only the requested owner", async () => {
  const close = browser();
  const bridge = getHostedNativeSimulatorBridge()!;
  expect(Object.keys(bridge).every((key) => key.startsWith("simulator"))).toBe(true);
  const viewerId = "00000000-0000-4000-8000-000000000001";
  await expect(bridge.simulatorOpen!({ viewerId, connectionId: "device" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(f.remote).not.toHaveBeenCalled();
  f.remote.mockResolvedValue({ offer: record.offer, credential: "owner-secret" });
  await bridge.simulatorOpen!({ viewerId, serverId: "host", target: record.nativePreview });
  expect(f.remote).toHaveBeenCalledWith("host");
  expect(f.connect).toHaveBeenCalledWith(
    expect.objectContaining({ remote: true, credential: "owner-secret" }),
  );
  expect(f.connect.mock.calls[0][0]).not.toHaveProperty("browserDeviceId");
  await bridge.simulatorClose!({ viewerId });
  expect(close).toHaveBeenCalledTimes(1);
});
