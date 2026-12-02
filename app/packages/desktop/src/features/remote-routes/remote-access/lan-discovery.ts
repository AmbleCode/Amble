import { createSocket, type Socket } from "node:dgram";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

const SERVICE = "_originai._tcp.local";
const GROUP = "224.0.0.251";
const PORT = 5353;
const MAX_HOSTS = 32;

function encodeName(value: string): Buffer {
  return Buffer.concat([
    ...value.split(".").map((label) => {
      const bytes = Buffer.from(label);
      return Buffer.concat([Buffer.from([bytes.length]), bytes]);
    }),
    Buffer.from([0]),
  ]);
}

function queryPacket(): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(1, 4);
  const question = Buffer.alloc(4);
  question.writeUInt16BE(12, 0);
  question.writeUInt16BE(1, 2);
  return Buffer.concat([header, encodeName(SERVICE), question]);
}

function normalizeName(value: string): string {
  return value.replace(/\.$/, "").toLowerCase();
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

function readTextRecord(packet: Buffer, dataStart: number, dataLength: number) {
  const values: Record<string, string> = {};
  let cursor = dataStart;
  while (cursor < dataStart + dataLength) {
    const length = packet[cursor++]!;
    if (cursor + length > dataStart + dataLength) break;
    const entry = packet.subarray(cursor, cursor + length).toString("utf8");
    const separator = entry.indexOf("=");
    if (separator > 0) values[entry.slice(0, separator)] = entry.slice(separator + 1);
    cursor += length;
  }
  return values;
}

export function parseDiscoveryResponse(packet: Buffer): unknown[] {
  if (packet.length < 12 || packet.length > 1500 || !(packet.readUInt16BE(2) & 0x8000)) return [];
  const sections = packet.readUInt16BE(6) + packet.readUInt16BE(8) + packet.readUInt16BE(10);
  let offset = 12;
  for (let i = 0; i < packet.readUInt16BE(4); i += 1) {
    const question = readName(packet, offset);
    if (!question || question.next + 4 > packet.length) return [];
    offset = question.next + 4;
  }
  const ptrs = new Set<string>();
  const srv = new Map<string, { host: string; port: number }>();
  const txt = new Map<string, Record<string, string>>();
  const addresses = new Map<string, string>();
  for (let i = 0; i < Math.min(sections, 96); i += 1) {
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
      if (target && key === SERVICE) ptrs.add(normalizeName(target.name));
    } else if (type === 33 && dataLength >= 6) {
      const target = readName(packet, dataStart + 6);
      if (target) {
        srv.set(key, {
          host: normalizeName(target.name),
          port: packet.readUInt16BE(dataStart + 4),
        });
      }
    } else if (type === 16) {
      const values = readTextRecord(packet, dataStart, dataLength);
      txt.set(key, values);
    } else if (type === 1 && dataLength === 4) {
      addresses.set(key, [...packet.subarray(dataStart, dataStart + 4)].join("."));
    }
    offset += dataLength;
  }
  return [...ptrs].flatMap((instance) => {
    const service = srv.get(instance);
    const ip = service ? addresses.get(service.host) : undefined;
    const metadata = txt.get(instance);
    const transport = metadata?.transport;
    if (!service || !ip || (transport !== "http" && transport !== "https")) return [];
    const platform = metadata?.platform;
    return [
      {
        name: metadata?.name || instance,
        address: ip,
        port: service.port,
        transport,
        ...(["macos", "windows", "linux"].includes(platform ?? "") ? { platform } : {}),
      },
    ];
  });
}

const SCAN_TIMEOUT_MS = 6000;
const QUERY_INTERVAL_MS = 2000;
/** The daemon advertises a 120 s DNS TTL; drop records no announcement refreshed. */
const HOST_TTL_MS = 120_000;
const SWEEP_INTERVAL_MS = 15_000;

export type DiscoveryListener = (hosts: unknown[]) => void;

interface InterfaceSocket {
  socket: Socket;
  address: string;
  ready: boolean;
  failed: boolean;
}

interface ScannedHost {
  value: unknown;
  seenAt: number;
}

interface NearbyBrowser {
  interfaces: Map<string, InterfaceSocket>;
  hosts: Map<string, ScannedHost>;
  listeners: Set<DiscoveryListener>;
  sweep: ReturnType<typeof setInterval> | undefined;
  queries: ReturnType<typeof setInterval> | undefined;
  /** The address set the browser was opened for; syncs compare against it. */
  desired: string[];
  /**
   * Tests inject interfaces. Production leaves this false so the sweep can
   * follow Wi-Fi and VPN changes without a restart.
   */
  fixedInterfaces: boolean;
}

interface PendingScan {
  resolve: (hosts: unknown[]) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let browser: NearbyBrowser | undefined;
const pendingScans = new Set<PendingScan>();

function localIpv4Addresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): string[] {
  const addresses = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) addresses.add(entry.address);
    }
  }
  return [...addresses];
}

function settleScans(hosts?: unknown[], error?: Error): void {
  const scans = [...pendingScans];
  pendingScans.clear();
  for (const scan of scans) {
    clearTimeout(scan.timer);
    if (error) scan.reject(error);
    else scan.resolve(hosts ?? []);
  }
  if (browser) updateQueries(browser);
}

function allInterfacesFailed(state: NearbyBrowser): boolean {
  return state.interfaces.size > 0 && [...state.interfaces.values()].every((entry) => entry.failed);
}

function freshHosts(state: NearbyBrowser): unknown[] {
  const now = Date.now();
  const hosts: unknown[] = [];
  for (const record of state.hosts.values()) {
    if (now - record.seenAt > HOST_TTL_MS) continue;
    hosts.push(record.value);
    if (hosts.length >= MAX_HOSTS) break;
  }
  return hosts;
}

function notify(state: NearbyBrowser): void {
  if (!state.listeners.size) return;
  const hosts = freshHosts(state);
  for (const listener of state.listeners) listener(hosts);
}

function collect(state: NearbyBrowser, message: Buffer): void {
  let added = false;
  for (const item of parseDiscoveryResponse(message)) {
    if (item && typeof item === "object" && "address" in item && "port" in item) {
      const value = item as { address: string; port: number };
      // The browser joins this machine's own interfaces, so the built-in daemon
      // answers its own query. A computer is never its own nearby host.
      if (state.desired.includes(value.address)) continue;
      const key = `${value.address}:${value.port}`;
      if (!state.hosts.has(key)) added = true;
      state.hosts.set(key, { value: item, seenAt: Date.now() });
    }
  }
  if (added) notify(state);
}

function closeInterface(state: NearbyBrowser, address: string): void {
  const entry = state.interfaces.get(address);
  if (!entry) return;
  state.interfaces.delete(address);
  try {
    entry.socket.close();
  } catch {
    // A socket that failed to bind can already be closed.
  }
}

function failInterface(state: NearbyBrowser, address: string): void {
  const entry = state.interfaces.get(address);
  if (!entry || entry.failed) return;
  entry.failed = true;
  entry.ready = false;
  try {
    entry.socket.close();
  } catch {
    // Already closed by a bind failure.
  }
  // One unreachable adapter must not abort discovery through the others; the
  // scan fails only when every attempted interface has failed.
  if (allInterfacesFailed(state)) settleScans(undefined, new Error("NET_DISCOVERY_BLOCKED"));
}

function openInterface(state: NearbyBrowser, address: string): void {
  if (state.interfaces.has(address)) return;
  const socket: Socket = createSocket({ type: "udp4", reuseAddr: true });
  const entry: InterfaceSocket = { socket, address, ready: false, failed: false };
  state.interfaces.set(address, entry);
  socket.on("error", () => failInterface(state, address));
  socket.on("message", (message) => {
    if (browser === state && state.interfaces.get(address) === entry) collect(state, message);
  });
  try {
    socket.bind(PORT, () => {
      if (entry.failed || state.interfaces.get(address) !== entry) return;
      try {
        socket.addMembership(GROUP, address);
        socket.setMulticastInterface(address);
        socket.setMulticastTTL(255);
        entry.ready = true;
        // Every adapter owes its own initial query. A shared pending flag lets
        // the first adapter consume it before Wi-Fi has finished binding.
        socket.send(queryPacket(), PORT, GROUP);
      } catch {
        failInterface(state, address);
      }
    });
  } catch {
    failInterface(state, address);
  }
}

function syncInterfaces(state: NearbyBrowser, addresses: string[]): void {
  state.desired = addresses;
  const wanted = new Set(addresses);
  // Deleting the current entry during Map iteration is safe.
  for (const address of state.interfaces.keys()) {
    if (!wanted.has(address)) closeInterface(state, address);
  }
  // A failed interface is not retried on its own; a changed address set or an
  // explicit refresh replaces it.
  for (const address of addresses) openInterface(state, address);
}

function retryFailedInterfaces(state: NearbyBrowser): void {
  for (const [address, entry] of state.interfaces) {
    if (entry.failed) closeInterface(state, address);
  }
  syncInterfaces(state, state.desired);
}

/** One unreachable adapter must not hide hosts on the others. */
function ensureBrowser(interfaces?: NodeJS.Dict<NetworkInterfaceInfo[]>): NearbyBrowser {
  if (!browser) {
    const state: NearbyBrowser = {
      interfaces: new Map(),
      hosts: new Map(),
      listeners: new Set(),
      sweep: undefined,
      queries: undefined,
      desired: [],
      fixedInterfaces: interfaces !== undefined,
    };
    browser = state;
    syncInterfaces(state, localIpv4Addresses(interfaces ?? networkInterfaces()));
    const sweep = setInterval(() => {
      if (browser !== state) return;
      if (!state.fixedInterfaces) syncInterfaces(state, localIpv4Addresses(networkInterfaces()));
      let expired = false;
      const now = Date.now();
      for (const [key, record] of state.hosts) {
        if (now - record.seenAt > HOST_TTL_MS) {
          state.hosts.delete(key);
          expired = true;
        }
      }
      if (expired) notify(state);
    }, SWEEP_INTERVAL_MS);
    sweep.unref?.();
    state.sweep = sweep;
    return state;
  }
  if (interfaces) {
    browser.fixedInterfaces = true;
    syncInterfaces(browser, localIpv4Addresses(interfaces));
  }
  return browser;
}

function sendQuery(state: NearbyBrowser): void {
  const packet = queryPacket();
  for (const entry of state.interfaces.values()) {
    if (!entry.ready || entry.failed) continue;
    try {
      entry.socket.send(packet, PORT, GROUP);
    } catch {
      failInterface(state, entry.address);
    }
  }
}

/** Retry lost multicast questions only while a search has an interested caller. */
function updateQueries(state: NearbyBrowser): void {
  if (browser !== state || (!state.listeners.size && !pendingScans.size)) {
    clearInterval(state.queries);
    state.queries = undefined;
  } else if (!state.queries) {
    state.queries = setInterval(() => {
      if (!state.fixedInterfaces) syncInterfaces(state, localIpv4Addresses(networkInterfaces()));
      sendQuery(state);
    }, QUERY_INTERVAL_MS);
    state.queries.unref?.();
  }
}

/**
 * Open the passive browser and keep it for the app's lifetime. It joins every
 * local IPv4 interface once, so a later scan answers from a warm cache instead
 * of waiting for the first advertisement.
 */
export function startNearbyBrowser(interfaces?: NodeJS.Dict<NetworkInterfaceInfo[]>): void {
  ensureBrowser(interfaces);
}

/**
 * Query every local IPv4 interface. One socket joined through the default route
 * misses hosts answering on any other adapter, which made wired and wireless
 * discovery asymmetric on machines with several networks. A warm browser
 * answers from its cache; a cold one waits up to six seconds for late replies.
 */
export function discoverNearbyHosts(
  interfaces?: NodeJS.Dict<NetworkInterfaceInfo[]>,
): Promise<unknown[]> {
  const state = ensureBrowser(interfaces);
  // A fully blocked browser is retried on the next search; one blocked adapter
  // must not keep hosts on the remaining interfaces from answering.
  if (allInterfacesFailed(state)) retryFailedInterfaces(state);
  sendQuery(state);
  if (allInterfacesFailed(state)) return Promise.reject(new Error("NET_DISCOVERY_BLOCKED"));
  const cached = freshHosts(state);
  if (cached.length) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => settleScans(freshHosts(state)), SCAN_TIMEOUT_MS);
    timer.unref?.();
    pendingScans.add({ resolve, reject, timer });
    updateQueries(state);
  });
}

/** Replay the cached hosts, then stream additions until the caller unsubscribes. */
export function subscribeNearbyHosts(
  listener: DiscoveryListener,
  interfaces?: NodeJS.Dict<NetworkInterfaceInfo[]>,
): () => void {
  const state = ensureBrowser(interfaces);
  state.listeners.add(listener);
  listener(freshHosts(state));
  sendQuery(state);
  updateQueries(state);
  return () => {
    state.listeners.delete(listener);
    updateQueries(state);
  };
}

/** Cancel pending scans; the passive browser and its cache stay warm. */
export function stopNearbyDiscovery(): void {
  settleScans(browser ? freshHosts(browser) : []);
}

/** Release the browser, its sockets and its sweeper. */
export function closeNearbyBrowser(): void {
  const state = browser;
  browser = undefined;
  if (!state) return;
  if (state.sweep) clearInterval(state.sweep);
  if (state.queries) clearInterval(state.queries);
  settleScans(freshHosts(state));
  for (const address of state.interfaces.keys()) closeInterface(state, address);
  state.listeners.clear();
  state.hosts.clear();
}
