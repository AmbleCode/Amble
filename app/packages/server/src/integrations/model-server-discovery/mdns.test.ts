import { afterEach, describe, expect, test, vi } from "vitest";
import { createDnsSdBrowser, parseDnsSdResponse, type MdnsSocket } from "./mdns.js";

function encodeName(value: string): Buffer {
  return Buffer.concat([
    ...value.split(".").map((label) => {
      const bytes = Buffer.from(label);
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    }),
    Buffer.from([0]),
  ]);
}

function record(name: string, type: number, data: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(1, 2);
  header.writeUInt32BE(120, 4);
  header.writeUInt16BE(data.length, 8);
  return Buffer.concat([encodeName(name), header, data]);
}

function srv(priority: number, weight: number, port: number, target: string): Buffer {
  const head = Buffer.alloc(6);
  head.writeUInt16BE(priority, 0);
  head.writeUInt16BE(weight, 2);
  head.writeUInt16BE(port, 4);
  return Buffer.concat([head, encodeName(target)]);
}

function packet(records: Buffer[]): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x8400, 2);
  header.writeUInt16BE(records.length, 6);
  return Buffer.concat([header, ...records]);
}

const discoveryPacket = packet([
  record("_ollama._tcp.local", 12, encodeName("rig._ollama._tcp.local")),
  record("rig._ollama._tcp.local", 33, srv(0, 0, 11434, "rig.local")),
  record("rig.local", 1, Buffer.from([192, 168, 1, 60])),
  record("rig._ollama._tcp.local", 16, Buffer.concat([Buffer.from([8]), Buffer.from("name=Rig")])),
]);

afterEach(() => {
  vi.useRealTimers();
});

describe("dns-sd parsing and browse adapter", () => {
  test("parses PTR/SRV/A/TXT into a service record", () => {
    expect(parseDnsSdResponse(discoveryPacket)).toEqual([
      {
        type: "_ollama._tcp",
        instance: "rig._ollama._tcp.local",
        host: "rig.local",
        port: 11434,
        addresses: ["192.168.1.60"],
        txt: { name: "Rig" },
      },
    ]);
  });

  test("ignores query packets and malformed data", () => {
    const query = Buffer.alloc(12);
    expect(parseDnsSdResponse(query)).toEqual([]);
    expect(parseDnsSdResponse(Buffer.from([1, 2, 3]))).toEqual([]);
  });

  test("rejects an oversize datagram and truncates a partial record without allocating", () => {
    const oversize = Buffer.concat([discoveryPacket, Buffer.alloc(2000)]);
    expect(oversize.length).toBeGreaterThan(1500);
    expect(parseDnsSdResponse(oversize)).toEqual([]);

    const truncated = discoveryPacket.subarray(0, discoveryPacket.length - 4);
    expect(parseDnsSdResponse(truncated)).toEqual([]);
  });

  test("caps parsed records at the configured maximum", () => {
    const many = packet(
      Array.from({ length: 8 }, (_value, index) => [
        record("_llm._tcp.local", 12, encodeName(`rig${index}._llm._tcp.local`)),
        record(`rig${index}._llm._tcp.local`, 33, srv(0, 0, 11434 + index, `rig${index}.local`)),
        record(`rig${index}.local`, 1, Buffer.from([192, 168, 1, 60 + index])),
      ]).flat(),
    );
    expect(parseDnsSdResponse(many, 2)).toHaveLength(2);
  });

  test("browses through an injected socket and settles on the first capped record", async () => {
    let messageHandler: ((message: Buffer) => void) | undefined;
    const socket: MdnsSocket = {
      on(event, listener) {
        if (event === "message") messageHandler = listener as (message: Buffer) => void;
      },
      bind(_port, callback) {
        callback();
      },
      addMembership: vi.fn(),
      setMulticastTTL: vi.fn(),
      send() {
        messageHandler?.(discoveryPacket);
      },
      close: vi.fn(),
    };
    const browser = createDnsSdBrowser({ createSocket: () => socket, maxRecords: 1 });
    const records = await browser.browse(["_ollama._tcp.local"], 1000);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ host: "rig.local", port: 11434 });
    expect(socket.close).toHaveBeenCalled();
  });

  test("rejects a blocked multicast socket and resolves empty type lists", async () => {
    const errorListeners: ((error: Error) => void)[] = [];
    const blocked: MdnsSocket = {
      on(event, listener) {
        if (event === "error") errorListeners.push(listener as (error: Error) => void);
      },
      bind() {},
      addMembership() {},
      setMulticastTTL() {},
      send() {},
      close: vi.fn(),
    };
    const browser = createDnsSdBrowser({ createSocket: () => blocked });
    const pending = browser.browse(["_llm._tcp.local"], 1000);
    errorListeners.forEach((listener) => listener(new Error("EACCES")));
    await expect(pending).rejects.toThrow("MODEL_DISCOVERY_MDNS_UNAVAILABLE");
    await expect(browser.browse([], 1000)).resolves.toEqual([]);
  });

  test("sends one bounded query per type, joins the group and closes on the total deadline", async () => {
    vi.useFakeTimers();
    const sent: Buffer[] = [];
    const socket: MdnsSocket = {
      on() {},
      bind(_port, callback) {
        callback();
      },
      addMembership: vi.fn(),
      setMulticastTTL: vi.fn(),
      send(message) {
        sent.push(message);
      },
      close: vi.fn(),
    };
    const browser = createDnsSdBrowser({ createSocket: () => socket });
    const pending = browser.browse(["_ollama._tcp.local", "_llm._tcp.local", "_llm._tcp"], 1500);
    expect(sent).toHaveLength(3);
    expect((socket.addMembership as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBe(
      "224.0.0.251",
    );
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toEqual([]);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });
});
