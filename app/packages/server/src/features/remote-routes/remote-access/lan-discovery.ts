import { randomBytes } from "node:crypto";
import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { isIP } from "node:net";

export const AMBLE_SERVICE = "_originai._tcp.local";
const MULTICAST_GROUP = "224.0.0.251";
const MULTICAST_PORT = 5353;

function encodeName(value: string): Buffer {
  const labels = value.split(".").map((label) => Buffer.from(label));
  if (labels.some((label) => !label.length || label.length > 63)) {
    throw new Error("NET_DISCOVERY_BLOCKED");
  }
  return Buffer.concat([
    ...labels.flatMap((label) => [Buffer.from([label.length]), label]),
    Buffer.from([0]),
  ]);
}

function encodeRecord(owner: string, type: number, data: Buffer, ttl: number): Buffer {
  const header = Buffer.alloc(10);
  header.writeUInt16BE(type, 0);
  header.writeUInt16BE(type === 12 ? 1 : 0x8001, 2);
  header.writeUInt32BE(ttl, 4);
  header.writeUInt16BE(data.length, 8);
  return Buffer.concat([encodeName(owner), header, data]);
}

function discoveryPlatform(platform: NodeJS.Platform) {
  if (platform === "darwin") return "macos";
  if (platform === "win32") return "windows";
  if (platform === "linux") return "linux";
  return null;
}

/** Fixed DNS-SD metadata only. It never contains pairing codes or credentials. */
export function discoveryPacket(id: string, label: string, ip: string, port: number, ttl = 120) {
  if (
    !/^[a-f0-9]{12}$/.test(id) ||
    isIP(ip) !== 4 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("NET_DISCOVERY_BLOCKED");
  }
  const instance = `Amble-${id}.${AMBLE_SERVICE}`;
  const host = `amble-${id}.local`;
  const srv = Buffer.alloc(6);
  srv.writeUInt16BE(port, 4);
  const cleanLabel = [...label]
    .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
    .slice(0, 48)
    .join("");
  const hostPlatform = discoveryPlatform(process.platform);
  const txt = [
    "v=1",
    "transport=http",
    `name=${cleanLabel}`,
    ...(hostPlatform ? [`platform=${hostPlatform}`] : []),
  ].map((entry) => {
    const bytes = Buffer.from(entry);
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
  });
  const records = [
    encodeRecord(AMBLE_SERVICE, 12, encodeName(instance), ttl),
    encodeRecord(instance, 33, Buffer.concat([srv, encodeName(host)]), ttl),
    encodeRecord(instance, 16, Buffer.concat(txt), ttl),
    encodeRecord(host, 1, Buffer.from(ip.split(".").map(Number)), ttl),
  ];
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x8400, 2);
  header.writeUInt16BE(records.length, 6);
  return Buffer.concat([header, ...records]);
}

function readQuestionName(packet: Buffer, offset: number) {
  const labels: string[] = [];
  let cursor = offset;
  let end = -1;
  let length = 0;
  const visited = new Set<number>();
  while (true) {
    if (cursor >= packet.length || visited.has(cursor) || visited.size > 32) return null;
    visited.add(cursor);
    const size = packet[cursor++]!;
    if (!size) break;
    if ((size & 0xc0) === 0xc0) {
      if (cursor >= packet.length) return null;
      if (end < 0) end = cursor + 1;
      cursor = ((size & 0x3f) << 8) | packet[cursor]!;
      continue;
    }
    if (size > 63 || cursor + size > packet.length || (length += size + 1) > 255) return null;
    labels.push(packet.subarray(cursor, cursor + size).toString("utf8"));
    cursor += size;
  }
  return { name: labels.join(".").toLowerCase(), next: (end < 0 ? cursor : end) + 4 };
}

/** Bounded question parser. Malformed names and compression cycles are ignored. */
export function asksForAmble(packet: Buffer, names: readonly string[]): boolean {
  if (packet.length < 12 || packet.length > 1500 || packet.readUInt16BE(2) & 0x8000) return false;
  const count = packet.readUInt16BE(4);
  if (count > 16) return false;
  let offset = 12;
  try {
    for (let question = 0; question < count; question += 1) {
      const questionName = readQuestionName(packet, offset);
      if (!questionName) return false;
      offset = questionName.next;
      if (offset > packet.length) return false;
      const type = packet.readUInt16BE(offset - 4);
      const klass = packet.readUInt16BE(offset - 2) & 0x7fff;
      if (klass === 1 && [1, 12, 16, 33, 255].includes(type) && names.includes(questionName.name)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/** Advertise only when the daemon is already bound to a non-loopback interface. */
export function advertiseAmble(options: {
  enabled: boolean;
  address: string;
  port: number;
  /** A getter keeps the TXT name current after a rename without rebinding sockets. */
  name: string | (() => string);
  onError: () => void;
}): () => void {
  if (!options.enabled || options.address.startsWith("127.") || options.address === "::1") {
    return () => {};
  }
  const addresses = [
    ...new Set(
      Object.values(networkInterfaces())
        .flatMap((entries) => entries ?? [])
        .filter(
          (entry) =>
            !entry.internal &&
            entry.family === "IPv4" &&
            (options.address === "0.0.0.0" ||
              options.address === "::" ||
              options.address === entry.address),
        )
        .map((entry) => entry.address),
    ),
  ].slice(0, 8);
  const id = randomBytes(6).toString("hex");
  if (!addresses.length) options.onError();
  const cleanups: Array<() => void> = [];
  for (const ip of addresses) {
    const socket = createSocket({ type: "udp4", reuseAddr: true });
    let closed = false;
    let ready = false;
    let lastReply = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const send = () => {
      if (!closed && ready) {
        const name = typeof options.name === "function" ? options.name() : options.name;
        const packet = discoveryPacket(id, name, ip, options.port);
        socket.send(packet, MULTICAST_PORT, MULTICAST_GROUP, (error) => {
          if (error && !closed) options.onError();
        });
      }
    };
    const close = () => {
      if (closed) return;
      closed = true;
      if (timer) clearInterval(timer);
      try {
        socket.close();
      } catch {
        // The socket can already be closed after a bind failure.
      }
    };
    socket.on("error", () => {
      options.onError();
      close();
    });
    socket.on("message", (message, peer) => {
      if (
        peer.port !== MULTICAST_PORT ||
        Date.now() - lastReply < 1000 ||
        !asksForAmble(message, [AMBLE_SERVICE, `amble-${id}.${AMBLE_SERVICE}`, `amble-${id}.local`])
      ) {
        return;
      }
      lastReply = Date.now();
      send();
    });
    socket.bind(MULTICAST_PORT, () => {
      if (closed) return;
      try {
        socket.addMembership(MULTICAST_GROUP, ip);
        socket.setMulticastInterface(ip);
        socket.setMulticastTTL(255);
        ready = true;
        send();
        timer = setInterval(send, 30_000);
        timer.unref();
        socket.unref();
      } catch {
        options.onError();
        close();
      }
    });
    cleanups.push(close);
  }
  return () => cleanups.forEach((close) => close());
}
