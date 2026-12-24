import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
async function removeFixtureHome(home: string) {
  if (!path.resolve(home).startsWith(path.resolve(tmpdir()) + path.sep))
    throw new Error("Unexpected fixture home");
  await removeTempDir(home);
}

test("Studio local authority stays on IPC, its exact target, and its live principal", async () => {
  const home = await createTempDir("amble-studio-local-host-", { cleanup: "manual" });
  const target = { workspaceId: "project-a", scriptName: "web" };
  const principalId = "studio-local:owner-a";
  let active = true;
  let running = false;
  const server = createServer((_request, response) => response.end("fixture"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const capture = vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  const input = vi.fn(async () => {});
  const close = vi.fn(async () => {});
  const launch = vi.fn(async () => {
    running = true;
  });
  const engineOpen = vi.fn(async () => ({ capture, input, close }));
  const matches = (value: typeof target) =>
    value.workspaceId === target.workspaceId && value.scriptName === target.scriptName;
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => (running ? { port, runtimeId: "run-a" } : null),
    launch,
    isConfiguredService: async (value) => matches(value),
    renderedEngine: { open: engineOpen },
    studioLocal: {
      authenticate: (credential, value) =>
        active && credential === "private-local-credential" && matches(value)
          ? { principalId, target }
          : null,
      allows: (id, value) => active && id === principalId && matches(value),
    },
  });
  const request = async (message: object, transport: "local" | "relay" = "local", expected = 1) => {
    const messages: (object | Uint8Array)[] = [];
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        messages.push(typeof raw === "string" ? (JSON.parse(raw) as object) : raw);
        if (messages.length >= expected) queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    const completed = new Promise<void>((resolve) => peer.once("close", resolve));
    if (transport === "local") host.attachLocal(peer);
    else host.attach(peer);
    peer.emit("message", JSON.stringify(message));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        completed,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(`No response for ${(message as { type: string }).type} on ${transport}`),
              ),
            1500,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
      peer.close();
    }
    return messages;
  };
  const denied = [{ type: "amble.preview.denied", code: "PREVIEW_ACCESS_DENIED" }];
  const authority = { credential: "private-local-credential", remote: target };
  try {
    expect(await request({ type: "amble.preview.open", ...authority }, "relay")).toEqual(denied);
    expect(
      await request({
        type: "amble.preview.open",
        ...authority,
        remote: { ...target, workspaceId: "project-b" },
      }),
    ).toEqual(denied);
    expect(launch).not.toHaveBeenCalled();
    const [lease] = await request({ type: "amble.preview.open", ...authority });
    expect(launch).toHaveBeenCalledWith(`local:${principalId}`, target);
    const scoped = { ...authority, token: (lease as { token: string }).token };
    const [opened] = await request({
      type: "amble.preview.render.open",
      ...scoped,
      width: 800,
      height: 600,
    });
    const renderId = (opened as { renderId: string }).renderId;
    expect(engineOpen).toHaveBeenCalledOnce();
    expect(
      await request({ type: "amble.preview.render.frame", ...scoped, renderId }, "local", 2),
    ).toEqual([
      expect.objectContaining({ codec: "jpeg", byteLength: 4 }),
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    ]);
    expect(
      await request({
        type: "amble.preview.render.input",
        ...scoped,
        renderId,
        event: { kind: "pointer", action: "down", x: 25, y: 30 },
      }),
    ).toEqual([{ type: "amble.preview.render.input.ack", renderId }]);
    expect(input).toHaveBeenCalledOnce();
    expect(
      await request({
        type: "amble.preview.render.frame",
        ...scoped,
        remote: { ...target, scriptName: "other" },
        renderId,
      }),
    ).toEqual(denied);
    active = false;
    host.revokeStudioLocalPrincipal(principalId);
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(await request({ type: "amble.preview.render.frame", ...scoped, renderId })).toEqual(
      denied,
    );
    expect(capture).toHaveBeenCalledOnce();
  } finally {
    host.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => {
        if (error) return reject(error);
        resolve();
      }),
    );
    closeTestSnapshots();
    await removeFixtureHome(home);
  }
});
