import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, test } from "vitest";
import { connectElevatedPipe, installedElevatedProgram } from "./pipe-connect.js";

function fakeRelay() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    killed: false,
    kill() {
      child.killed = true;
    },
  });
  return child;
}

const open = (child: ReturnType<typeof fakeRelay>) =>
  connectElevatedPipe({
    program: "C:\\Program Files\\AmbleCode\\ElevatedInput\\amble-elevated-input.exe",
    exists: () => true,
    run: () => child as unknown as ChildProcessWithoutNullStreams,
  });

describe("connectElevatedPipe", () => {
  test("is connected by the relay's first byte and passes the rest through", async () => {
    const child = fakeRelay();
    const socket = open(child);
    const connected = once(socket, "connect");
    const data = once(socket, "data");
    child.stdout.write(Buffer.from([1, 7, 8]));
    await connected;
    expect((await data)[0]).toEqual(Buffer.from([7, 8]));
    const sent = once(child.stdin, "data");
    socket.write(Buffer.from([9]));
    expect((await sent)[0]).toEqual(Buffer.from([9]));
    socket.destroy();
    await once(socket, "close");
    expect(child.killed).toBe(true);
  });

  test("closes without connecting when the relay refuses the server", async () => {
    const child = fakeRelay();
    const socket = open(child);
    let connected = false;
    socket.once("connect", () => (connected = true));
    const closed = once(socket, "close");
    child.emit("exit", 1);
    await closed;
    expect(connected).toBe(false);
  });

  test("fails when the service program is not installed", async () => {
    const socket = connectElevatedPipe({ program: installedElevatedProgram("Z:\\none") });
    const [error] = await once(socket, "error");
    expect((error as Error).message).toBe("ELEVATED_PIPE_UNAVAILABLE");
  });
});
