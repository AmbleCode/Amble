import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Duplex } from "node:stream";
import { decodeElevatedPipeFrame } from "@getpaseo/protocol/desktop-elevated-pipe";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createElevatedDeviceLinks } from "./device-links.js";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "elevated-links-"));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const KEY = Uint8Array.from({ length: 65 }, (_, index) => (index === 0 ? 4 : index));

/** A service that is there or not, and records what it was asked to drop. */
function fakeService() {
  const service = { up: true, saves: true, dropped: [] as string[] };
  const connect = () => {
    const socket = new Duplex({
      read() {},
      write(chunk: Buffer, _encoding, done) {
        const frame = decodeElevatedPipeFrame(chunk);
        if (frame.type === "forget" && service.saves) {
          service.dropped.push(Buffer.from(frame.deviceKey).toString("hex"));
          socket.push(chunk);
        }
        done();
        setImmediate(() => socket.destroy());
      },
    });
    process.nextTick(() => (service.up ? socket.emit("connect") : socket.destroy()));
    return socket;
  };
  return { service, connect };
}

describe("elevated device links", () => {
  test("a removed pairing drops its key, waiting until the service is there", async () => {
    const { service, connect } = fakeService();
    const file = path.join(folder, "links.json");
    const links = createElevatedDeviceLinks({ file, connect });
    await links.remember("phone", KEY);
    service.up = false;
    await links.forget("phone");
    expect(service.dropped).toEqual([]);

    // Connected is not enough: the service has to say it saved the removal.
    service.up = true;
    service.saves = false;
    await links.flush();

    // A later start of the app finishes it.
    service.saves = true;
    await createElevatedDeviceLinks({ file, connect }).flush();
    expect(service.dropped).toEqual([Buffer.from(KEY).toString("hex")]);
    await links.flush();
    expect(service.dropped).toHaveLength(1);
  });

  test("an unknown device drops nothing, and a new hello does not cancel a waiting removal", async () => {
    const { service, connect } = fakeService();
    const links = createElevatedDeviceLinks({ file: path.join(folder, "links.json"), connect });
    await links.forget("stranger");
    await links.remember("phone", KEY);
    service.up = false;
    await links.forget("phone");
    await links.remember("phone-again", KEY);
    service.up = true;
    await links.flush();
    expect(service.dropped).toEqual([Buffer.from(KEY).toString("hex")]);
  });
});
