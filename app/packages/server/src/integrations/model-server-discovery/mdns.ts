import { createSocket } from "node:dgram";

/**
 * Bounded DNS-SD/mDNS browse adapter for model-server discovery. The browser is opt-in and
 * off by default; callers inject the socket factory so the parser and lifecycle are
 * testable without live multicast. A live multicast browser is a device capability: on
 * hosts where the mDNS port is already owned by a system responder, `browse` rejects and
 * discovery records an unavailable diagnostic instead of failing the whole scan.
 */
export interface MdnsServiceRecord {
  type: string;
  instance: string;
  host: string;
  port: number;
  addresses: string[];
  txt: Record<string, string>;
}

export interface MdnsSocket {
  on(event: "message", listener: (message: Buffer) => void): void;
  on(event: "error", listener: (error: Error) => void): void;
  bind(port: number, callback: () => void): void;
  addMembership(group: string): void;
  setMulticastTTL(ttl: number): void;
  send(message: Buffer, port: number, address: string): void;
  close(): void;
}

export interface MdnsBrowser {
  browse(types: readonly string[], timeoutMs: number): Promise<MdnsServiceRecord[]>;
}

export interface DnsSdBrowserOptions {
  createSocket?: () => MdnsSocket;
  group?: string;
  port?: number;
  maxRecords?: number;
}

const DEFAULT_GROUP = "224.0.0.251";
const DEFAULT_PORT = 5353;
const MAX_RECORDS = 64;
const MAX_SECTIONS = 256;
// A DNS-SD/mDNS datagram that exceeds the classic 1500-byte Ethernet MTU bound is
// not a valid single-question response for this browse and is rejected whole.
const MAX_PACKET_BYTES = 1500;

function serviceTypeOf(name: string): string {
  const labels = name.replace(/\.$/, "").split(".");
  const marker = labels.findIndex(
    (label) => label.toLowerCase() === "_tcp" || label.toLowerCase() === "_udp",
  );
  return marker > 0
    ? labels
        .slice(marker - 1, marker + 1)
        .join(".")
        .toLowerCase()
    : "";
}

function normalizeName(value: string): string {
  return value.replace(/\.$/, "").toLowerCase();
}

function encodeName(value: string): Buffer {
  return Buffer.concat([
    ...value.split(".").map((label) => {
      const bytes = Buffer.from(label);
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    }),
    Buffer.from([0]),
  ]);
}

function queryPacket(type: string): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(1, 4);
  const question = Buffer.alloc(4);
  question.writeUInt16BE(12, 0);
  question.writeUInt16BE(1, 2);
  return Buffer.concat([header, encodeName(type), question]);
}

function readName(packet: Buffer, start: number): { name: string; next: number } | null {
  const labels: string[] = [];
  let cursor = start;
  let next = -1;
  const visited = new Set<number>();
  for (let depth = 0; depth < 32; depth += 1) {
    if (cursor >= packet.length || visited.has(cursor)) return null;
    visited.add(cursor);
    const size = packet[cursor++]!;
    if (size === 0) {
      if (next < 0) next = cursor;
      return { name: labels.join("."), next };
    }
    if ((size & 0xc0) === 0xc0) {
      if (cursor >= packet.length) return null;
      if (next < 0) next = cursor + 1;
      cursor = ((size & 0x3f) << 8) | packet[cursor]!;
      continue;
    }
    if (size > 63 || cursor + size > packet.length) return null;
    labels.push(packet.subarray(cursor, cursor + size).toString("utf8"));
    cursor += size;
  }
  return null;
}

function readTextRecord(packet: Buffer, start: number, length: number): Record<string, string> {
  const values: Record<string, string> = {};
  let cursor = start;
  while (cursor < start + length) {
    const size = packet[cursor++]!;
    if (cursor + size > start + length) break;
    const entry = packet.subarray(cursor, cursor + size).toString("utf8");
    const separator = entry.indexOf("=");
    if (separator > 0) values[entry.slice(0, separator)] = entry.slice(separator + 1);
    cursor += size;
  }
  return values;
}

function ipv6(buffer: Buffer): string {
  const groups: string[] = [];
  for (let index = 0; index < 16; index += 2) groups.push(buffer.readUInt16BE(index).toString(16));
  return groups.join(":");
}

// eslint-disable-next-line complexity -- one bounded DNS-SD section reader owns the record switch.
export function parseDnsSdResponse(packet: Buffer, maxRecords = MAX_RECORDS): MdnsServiceRecord[] {
  if (packet.length < 12 || packet.length > MAX_PACKET_BYTES) return [];
  if (!(packet.readUInt16BE(2) & 0x8000)) return [];
  const sections = packet.readUInt16BE(6) + packet.readUInt16BE(8) + packet.readUInt16BE(10);
  let offset = 12;
  for (let index = 0; index < packet.readUInt16BE(4); index += 1) {
    const question = readName(packet, offset);
    if (!question || question.next + 4 > packet.length) return [];
    offset = question.next + 4;
  }
  const ptrs: { type: string; instance: string }[] = [];
  const srv = new Map<string, { host: string; port: number }>();
  const txt = new Map<string, Record<string, string>>();
  const addresses = new Map<string, string[]>();
  for (let index = 0; index < Math.min(sections, MAX_SECTIONS); index += 1) {
    const owner = readName(packet, offset);
    if (!owner || owner.next + 10 > packet.length) return [];
    offset = owner.next;
    const type = packet.readUInt16BE(offset);
    const dataLength = packet.readUInt16BE(offset + 8);
    offset += 10;
    if (offset + dataLength > packet.length) return [];
    const dataStart = offset;
    const key = normalizeName(owner.name);
    if (type === 12) {
      const target = readName(packet, dataStart);
      if (target) ptrs.push({ type: serviceTypeOf(key), instance: normalizeName(target.name) });
    } else if (type === 33 && dataLength >= 6) {
      const target = readName(packet, dataStart + 6);
      if (target)
        srv.set(key, {
          host: normalizeName(target.name),
          port: packet.readUInt16BE(dataStart + 4),
        });
    } else if (type === 16) {
      txt.set(key, readTextRecord(packet, dataStart, dataLength));
    } else if (type === 1 && dataLength === 4) {
      addresses.set(key, [
        ...(addresses.get(key) ?? []),
        [...packet.subarray(dataStart, dataStart + 4)].join("."),
      ]);
    } else if (type === 28 && dataLength === 16) {
      addresses.set(key, [
        ...(addresses.get(key) ?? []),
        ipv6(packet.subarray(dataStart, dataStart + 16)),
      ]);
    }
    offset += dataLength;
  }
  const records: MdnsServiceRecord[] = [];
  const seen = new Set<string>();
  for (const { type, instance } of ptrs) {
    if (seen.has(instance)) continue;
    seen.add(instance);
    const service = srv.get(instance);
    if (!service) continue;
    records.push({
      type,
      instance,
      host: service.host,
      port: service.port,
      addresses: addresses.get(service.host) ?? [],
      txt: txt.get(instance) ?? {},
    });
    if (records.length >= maxRecords) break;
  }
  return records;
}

export function createDnsSdBrowser(options: DnsSdBrowserOptions = {}): MdnsBrowser {
  const group = options.group ?? DEFAULT_GROUP;
  const port = options.port ?? DEFAULT_PORT;
  const maxRecords = options.maxRecords ?? MAX_RECORDS;
  return {
    browse(types, timeoutMs) {
      if (types.length === 0) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        const socket = (options.createSocket ?? defaultCreateSocket)();
        let settled = false;
        const records: MdnsServiceRecord[] = [];
        const seen = new Set<string>();
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            socket.close();
          } catch {
            // The socket may already be closed after an error or timeout.
          }
          if (error && records.length === 0) reject(error);
          else resolve(records);
        };
        const timer = setTimeout(() => finish(), Math.max(1, timeoutMs));
        timer.unref();
        socket.on("error", () => finish(new Error("MODEL_DISCOVERY_MDNS_UNAVAILABLE")));
        socket.on("message", (message) => {
          for (const record of parseDnsSdResponse(message, maxRecords)) {
            const key = `${record.host}:${record.port}`;
            if (seen.has(key)) continue;
            seen.add(key);
            records.push(record);
          }
          if (records.length >= maxRecords) finish();
        });
        try {
          socket.bind(port, () => {
            if (settled) return;
            try {
              socket.addMembership(group);
              socket.setMulticastTTL(255);
              for (const type of types) socket.send(queryPacket(type), port, group);
            } catch {
              finish(new Error("MODEL_DISCOVERY_MDNS_UNAVAILABLE"));
            }
          });
        } catch {
          finish(new Error("MODEL_DISCOVERY_MDNS_UNAVAILABLE"));
        }
      });
    },
  };
}

function defaultCreateSocket(): MdnsSocket {
  // The default socket is only created for an explicitly requested, opt-in mDNS browse.
  return createSocket({ type: "udp4", reuseAddr: true }) as unknown as MdnsSocket;
}
