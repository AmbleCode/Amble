import { Duplex } from "node:stream";
import { expect, test, vi } from "vitest";
vi.mock("electron", () => ({ app: { isPackaged: false } }));
import { openWindowsSecureDesktop } from "./index.js";

const selection = {
  sessionId: "owner-1",
  control: true,
  screenBounds: { x: 0, y: 0, width: 1280, height: 720 },
};
function rig() {
  const writes: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, done) {
      writes.push(Buffer.from(chunk));
      done();
    },
  });
  const pending = openWindowsSecureDesktop(selection, {
    platform: "win32",
    connect: () => socket,
    timeoutMs: 50,
  });
  socket.emit("connect");
  const send = (flags: number, sequence = 1) => {
    const width = flags === 3 ? 320 : 0,
      height = flags === 3 ? 200 : 0;
    const buffer = Buffer.alloc(24 + width * height * 4);
    buffer.write("LWF1");
    buffer.writeUInt32LE(buffer.length - 24, 4);
    buffer.writeUInt32LE(width, 8);
    buffer.writeUInt32LE(height, 12);
    buffer.writeUInt32LE(sequence, 16);
    buffer.writeUInt32LE(flags, 20);
    socket.emit("data", buffer);
  };
  return { writes, socket, pending, send };
}
test("secure input needs an acknowledged fresh frame; normal transitions remove it", async () => {
  const f = rig();
  f.send(1);
  const session = (await f.pending)!;
  const received = vi.fn();
  const failed = vi.fn();
  session.attach(received, failed);
  const key = { kind: "key" as const, key: "Enter", down: true };
  expect(session.input(key).status).toBe("denied");
  f.send(3, 2);
  session.ack(999);
  expect(session.input(key).status).toBe("denied");
  session.ack(2);
  expect(session.input(key).status).toBe("accepted");
  f.send(0, 3);
  expect(session.input(key).status).toBe("denied");
  session.close();
  expect(f.socket.destroyed).toBe(true);
  expect(failed).not.toHaveBeenCalled();
});
test("helper loss retires capture and a view grant never writes input", async () => {
  const f = rig();
  f.send(1);
  const session = (await f.pending)!;
  const failed = vi.fn();
  session.attach(() => {}, failed);
  f.socket.emit("error", new Error("lost"));
  expect(failed).toHaveBeenCalledOnce();
  expect(session.isSecure()).toBe(false);
  const socket = new Duplex({
    read() {},
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const pending = openWindowsSecureDesktop(
    { ...selection, control: false },
    { platform: "win32", connect: () => socket, timeoutMs: 1 },
  );
  expect(await pending).toBeNull();
  expect(socket.destroyed).toBe(true);
});
test("unpackaged and other-platform hosts keep ordinary capture", async () => {
  expect(await openWindowsSecureDesktop(selection, { platform: "darwin" })).toBeNull();
  expect(await openWindowsSecureDesktop(selection, { platform: "win32" })).toBeNull();
});
