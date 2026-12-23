// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import {
  buildDesktopDaemonTransportUrl,
  createDesktopDaemonTransportFactory,
} from "./desktop-daemon-transport";
import { createFakeLocalDaemonTransportRpc } from "./test-local-daemon-transport-rpc";

const LOCAL_URL = "paseo+desktop://socket?path=%2Ftmp%2Fpaseo.sock";

describe("desktop-daemon-transport", () => {
  it("passes a saved viewer connection ID to main without any credential or host URL", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const factory = createDesktopDaemonTransportFactory(rpc)!;
    const url = buildDesktopDaemonTransportUrl({
      transportType: "viewerDesktop",
      connectionId: "viewer_1",
    });
    const transport = factory({ url });
    rpc.resolveListen(vi.fn());
    await Promise.resolve();
    expect(rpc.openCalls[0]?.target).toEqual({
      transportType: "viewerDesktop",
      connectionId: "viewer_1",
    });
    expect(url).not.toContain("credential");
    transport.close();
  });
  it("reports the route selected by main before open handlers run", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const transport = createDesktopDaemonTransportFactory(rpc)!({ url: LOCAL_URL });
    const route = { type: "directTcp" as const, endpoint: "192.168.1.2:6792" };
    const opened = vi.fn(() => expect(transport.getConnectionRoute?.()).toEqual(route));
    transport.onOpen(opened);
    rpc.resolveListen(vi.fn());
    await Promise.resolve();
    rpc.emitEvent({ sessionId: rpc.openCalls[0]!.sessionId, kind: "open", route });
    expect(opened).toHaveBeenCalledOnce();
    transport.close();
    expect(transport.getConnectionRoute?.()).toBeUndefined();
  });
  it("round trips an owner relay identity through the desktop URL without credentials", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const factory = createDesktopDaemonTransportFactory(rpc)!;
    const url = buildDesktopDaemonTransportUrl({
      transportType: "ownerRelay",
      serverId: "srv_approved",
    });
    const transport = factory({ url });
    rpc.resolveListen(vi.fn());
    await Promise.resolve();
    expect(rpc.openCalls[0]?.target).toEqual({
      transportType: "ownerRelay",
      serverId: "srv_approved",
    });
    transport.close();
  });
  it("uses the main-process event as readiness when it races registration", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const cleanup = vi.fn();
    const transportFactory = createDesktopDaemonTransportFactory(rpc);
    expect(transportFactory).not.toBeNull();

    const transport = transportFactory!({ url: LOCAL_URL });

    const onOpen = vi.fn();
    transport.onOpen(onOpen);

    rpc.resolveListen(cleanup);
    await Promise.resolve();

    const sessionId = rpc.openCalls[0]?.sessionId ?? "";
    expect(sessionId).not.toBe("");
    rpc.emitEvent({ sessionId, kind: "open" });
    expect(onOpen).toHaveBeenCalledTimes(1);

    rpc.resolveRegistration();
    await Promise.resolve();

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("does not start a session when listener setup finishes after close", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const cleanup = vi.fn();

    const transportFactory = createDesktopDaemonTransportFactory(rpc);
    expect(transportFactory).not.toBeNull();

    const transport = transportFactory!({ url: LOCAL_URL });

    transport.close();

    rpc.resolveListen(cleanup);
    await Promise.resolve();
    await Promise.resolve();

    expect(rpc.openCalls).toHaveLength(0);
    expect(rpc.closedSessions).toHaveLength(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("cancels a registered session while readiness is pending", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const transportFactory = createDesktopDaemonTransportFactory(rpc);
    expect(transportFactory).not.toBeNull();

    const transport = transportFactory!({ url: LOCAL_URL });
    rpc.resolveListen(vi.fn());
    await Promise.resolve();

    const sessionId = rpc.openCalls[0]?.sessionId ?? "";
    expect(sessionId).not.toBe("");

    transport.close();

    expect(rpc.closedSessions).toEqual([sessionId]);
  });

  it("passes Remote SSH parameters to the desktop transport bridge", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    const transportFactory = createDesktopDaemonTransportFactory(rpc);
    expect(transportFactory).not.toBeNull();

    const url = buildDesktopDaemonTransportUrl({
      transportType: "ssh",
      host: "deploy@example.com",
      sshPort: 2222,
      daemonPort: 7777,
    });
    transportFactory!({ url });
    rpc.resolveListen(vi.fn());
    await Promise.resolve();

    expect(rpc.openCalls).toHaveLength(1);
    expect(rpc.openCalls[0]?.target).toEqual({
      transportType: "ssh",
      host: "deploy@example.com",
      sshPort: 2222,
      daemonPort: 7777,
    });
  });

  it("reports socket and pipe sessions as local and Remote SSH sessions as remote", () => {
    const transportFactory = createDesktopDaemonTransportFactory(
      createFakeLocalDaemonTransportRpc(),
    );
    const open = (target: Parameters<typeof buildDesktopDaemonTransportUrl>[0]) =>
      transportFactory!({ url: buildDesktopDaemonTransportUrl(target) });

    expect(open({ transportType: "socket", transportPath: "/tmp/paseo.sock" }).local).toBe(true);
    expect(open({ transportType: "pipe", transportPath: "\\\\.\\pipe\\paseo" }).local).toBe(true);
    expect(open({ transportType: "ssh", host: "deploy@example.com" }).local).toBe(false);
  });

  it.each([0, 65536])("rejects an out-of-range Remote SSH port (%s)", (sshPort) => {
    const transportFactory = createDesktopDaemonTransportFactory(
      createFakeLocalDaemonTransportRpc(),
    );
    expect(transportFactory).not.toBeNull();

    const url = buildDesktopDaemonTransportUrl({
      transportType: "ssh",
      host: "deploy@example.com",
      sshPort,
    });

    expect(() => transportFactory!({ url })).toThrow("Invalid SSH transport target");
  });
});

describe("desktop-daemon-transport upload backpressure", () => {
  async function openTransport(rpc: ReturnType<typeof createFakeLocalDaemonTransportRpc>) {
    const transport = createDesktopDaemonTransportFactory(rpc)!({ url: LOCAL_URL });
    rpc.resolveListen(vi.fn());
    await Promise.resolve();
    rpc.emitEvent({ sessionId: rpc.openCalls[0]!.sessionId, kind: "open" });
    return transport;
  }

  it("resolves sendAsync only after main reports the frame written", async () => {
    // Without this wait a large upload queues every chunk at once and the encrypted
    // channel closes after 200 queued frames.
    const rpc = createFakeLocalDaemonTransportRpc();
    let written: () => void = () => {};
    rpc.sendMessage = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          written = resolve;
        }),
    );
    const transport = await openTransport(rpc);
    const settled = vi.fn();
    const sending = transport.sendAsync!(new Uint8Array([1, 2, 3])).then(settled);
    await Promise.resolve();
    expect(rpc.sendMessage).toHaveBeenCalledWith({
      sessionId: rpc.openCalls[0]!.sessionId,
      binaryBase64: "AQID",
    });
    expect(settled).not.toHaveBeenCalled();
    written();
    await sending;
    expect(settled).toHaveBeenCalledOnce();
    transport.close();
  });

  it("rejects sendAsync when the write fails or the transport is closed", async () => {
    const rpc = createFakeLocalDaemonTransportRpc();
    rpc.sendMessage = vi.fn(async () => {
      throw new Error("Local transport write failed");
    });
    const transport = await openTransport(rpc);
    await expect(transport.sendAsync!(new Uint8Array([1]))).rejects.toThrow("write failed");
    transport.close();
    await expect(transport.sendAsync!(new Uint8Array([1]))).rejects.toThrow("FILE_UPLOAD_STALLED");
  });
});
