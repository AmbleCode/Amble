import { lookup } from "node:dns/promises";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import type {
  LocalModelCatalogResult,
  LocalModelConnection,
  LocalModelDiagnostic,
  LocalModelEntry,
  LocalModelProvider,
} from "@getpaseo/protocol/local-model-catalog";
import {
  connectLocalModels,
  LOCAL_MODEL_DEFAULT_PORTS,
  type LocalModelRequestOptions,
} from "../local-models/index.js";
import { createDnsSdBrowser, type MdnsBrowser, type MdnsServiceRecord } from "./mdns.js";

export const MODEL_DISCOVERY_DEFAULT_PORTS: readonly number[] = LOCAL_MODEL_DEFAULT_PORTS;
export const MODEL_DISCOVERY_MDNS_SERVICE_TYPES: readonly string[] = [
  "_ollama._tcp.local",
  "_llm._tcp.local",
  "_llm._tcp",
];
export const MODEL_DISCOVERY_DEFAULT_MAX_HOSTS = 256;
export const MODEL_DISCOVERY_DEFAULT_CONCURRENCY = 24;
export const MODEL_DISCOVERY_DEFAULT_PROBE_TIMEOUT_MS = 1200;
export const MODEL_DISCOVERY_DEFAULT_DEADLINE_MS = 15000;
export const MODEL_DISCOVERY_MAX_CANDIDATES = 200;
export const MODEL_DISCOVERY_MAX_MODEL_IDS = 20;
const MODEL_DISCOVERY_MDNS_TIMEOUT_MS = 2500;
const MAX_DIAGNOSTICS = 20;

export interface PrivateIpv4Interface {
  interfaceName: string;
  address: string;
  netmask: string;
}

/**
 * Injected network surface. Real hosts supply `node:os` interfaces, the OS `.local`
 * resolver and the existing local-models HTTP probe; tests supply fixtures. An optional
 * mDNS browser is only consulted when discovery explicitly opts in.
 */
export interface ModelServerDiscoveryEnvironment {
  listPrivateIpv4(): PrivateIpv4Interface[];
  resolveLocalHostname(hostname: string): Promise<string[]>;
  probe(
    connection: LocalModelConnection,
    options?: LocalModelRequestOptions,
  ): Promise<LocalModelCatalogResult>;
  browseMdns?(types: readonly string[], timeoutMs: number): Promise<MdnsServiceRecord[]>;
}

export interface ModelServerDiscoveryInput {
  loopback?: boolean;
  lan?: boolean;
  mdns?: boolean;
  localHostnames?: string[];
  ports?: number[];
  maxHosts?: number;
  concurrency?: number;
  probeTimeoutMs?: number;
  deadlineMs?: number;
  /** Transport override for the shared local-models probe; never persisted. */
  fetch?: typeof fetch;
}

export interface ModelServerDiscoveryCandidate {
  id: string;
  address: string;
  baseUrl: string;
  host: string;
  port: number;
  provider: LocalModelProvider;
  location: "computer" | "network";
  source: "loopback" | "lan" | "local-hostname" | "mdns";
  status: "reachable" | "authentication-required" | "discovery-unavailable";
  models: LocalModelEntry[];
  modelCount: number;
  diagnostic?: LocalModelDiagnostic;
}

export interface ModelServerDiscoveryResult {
  candidates: ModelServerDiscoveryCandidate[];
  diagnostics: LocalModelDiagnostic[];
  truncated: boolean;
  deadlineReached: boolean;
  scannedHosts: number;
}

type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;
type DiscoverySource = ModelServerDiscoveryCandidate["source"];

interface ProbeTarget {
  source: DiscoverySource;
  host: string;
  port: number;
}

function diagnostic(code: string, message: string): LocalModelDiagnostic {
  return { code, message };
}

function ipv4ToInt(value: string): number | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    result = ((result << 8) | octet) >>> 0;
  }
  return result;
}

function intToIpv4(value: number): string {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

/** RFC 1918 only: discovery never enumerates a public range. */
export function isPrivateIpv4(value: string): boolean {
  const parsed = ipv4ToInt(value);
  if (parsed === null) return false;
  return parsed >>> 24 === 10 || parsed >>> 20 === 0xac1 || parsed >>> 16 === 0xc0a8;
}

export function privateIpv4Interfaces(
  interfaces: Interfaces = networkInterfaces(),
): PrivateIpv4Interface[] {
  return Object.entries(interfaces).flatMap(([interfaceName, entries]) =>
    (entries ?? []).flatMap((entry) =>
      entry.family === "IPv4" && !entry.internal && isPrivateIpv4(entry.address)
        ? [{ interfaceName, address: entry.address, netmask: entry.netmask }]
        : [],
    ),
  );
}

/**
 * Derive candidate hosts from the private subnets this machine is attached to. The scan is
 * capped by `maxHosts` and never includes the machine's own address, the network address or
 * the broadcast address. Interface order is preserved so results are deterministic.
 */
export function enumerateLanHosts(
  interfaces: PrivateIpv4Interface[],
  maxHosts: number,
): { hosts: string[]; truncated: boolean } {
  const hosts: string[] = [];
  const seen = new Set<string>();
  let truncated = false;
  for (const candidate of interfaces) {
    if (hosts.length >= maxHosts) {
      truncated = true;
      break;
    }
    const address = ipv4ToInt(candidate.address);
    const mask = ipv4ToInt(candidate.netmask);
    if (address === null || mask === null) continue;
    const inverse = ~mask >>> 0;
    if (inverse < 3 || (inverse & (inverse + 1)) !== 0) continue;
    const network = (address & mask) >>> 0;
    const broadcast = (network | inverse) >>> 0;
    for (let host = network + 1; host < broadcast; host += 1) {
      if (hosts.length >= maxHosts) {
        truncated = true;
        break;
      }
      const value = intToIpv4(host);
      if (value === candidate.address || seen.has(value)) continue;
      seen.add(value);
      hosts.push(value);
    }
  }
  return { hosts, truncated };
}

function hostAddress(host: string, port: number): string {
  const wrapped = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  return `http://${wrapped}:${port}`;
}

function rootAddress(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
}

function candidateStatus(
  status: LocalModelCatalogResult["servers"][number] | undefined,
): ModelServerDiscoveryCandidate["status"] {
  if (status?.status === "authentication-required") return "authentication-required";
  if (status?.status === "discovery-unavailable") return "discovery-unavailable";
  return "reachable";
}

async function mapBounded<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index]!, index);
    }
  });
  await Promise.all(runners);
  return results;
}

function pushTargets(
  targets: ProbeTarget[],
  host: string,
  ports: readonly number[],
  source: DiscoverySource,
): void {
  for (const port of ports) targets.push({ source, host, port });
}

async function resolveHostname(
  environment: ModelServerDiscoveryEnvironment,
  hostname: string,
): Promise<string[]> {
  try {
    return await environment.resolveLocalHostname(hostname);
  } catch {
    return [];
  }
}

async function collectLocalHostnameTargets(
  environment: ModelServerDiscoveryEnvironment,
  hostnames: readonly string[],
  ports: readonly number[],
  diagnostics: LocalModelDiagnostic[],
): Promise<ProbeTarget[]> {
  const targets: ProbeTarget[] = [];
  for (const hostname of hostnames) {
    const wanted = hostname.trim().toLowerCase().replace(/\.$/, "");
    if (!wanted) continue;
    const addresses = await resolveHostname(environment, wanted);
    if (addresses.length === 0) {
      diagnostics.push(
        diagnostic("MODEL_DISCOVERY_LOCAL_UNRESOLVED", "A local host name could not be resolved."),
      );
      continue;
    }
    for (const address of addresses) pushTargets(targets, address, ports, "local-hostname");
  }
  return targets;
}

async function mdnsHosts(
  environment: ModelServerDiscoveryEnvironment,
  record: MdnsServiceRecord,
): Promise<string[]> {
  if (record.addresses.length > 0) return record.addresses;
  if (record.host.endsWith(".local")) {
    const resolved = await resolveHostname(environment, record.host);
    if (resolved.length > 0) return resolved;
  }
  return [record.host];
}

async function collectMdnsTargets(
  environment: ModelServerDiscoveryEnvironment,
  timeoutMs: number,
  diagnostics: LocalModelDiagnostic[],
): Promise<ProbeTarget[]> {
  const targets: ProbeTarget[] = [];
  if (!environment.browseMdns) {
    diagnostics.push(
      diagnostic(
        "MODEL_DISCOVERY_MDNS_UNAVAILABLE",
        "mDNS discovery isn't available on this host.",
      ),
    );
    return targets;
  }
  let records: MdnsServiceRecord[];
  try {
    records = await environment.browseMdns(MODEL_DISCOVERY_MDNS_SERVICE_TYPES, timeoutMs);
  } catch {
    diagnostics.push(
      diagnostic(
        "MODEL_DISCOVERY_MDNS_UNAVAILABLE",
        "mDNS discovery isn't available on this host.",
      ),
    );
    return targets;
  }
  for (const record of records) {
    if (!record.host || !record.port) continue;
    const hosts = await mdnsHosts(environment, record);
    for (const host of hosts) pushTargets(targets, host, [record.port], "mdns");
  }
  return targets;
}

function dedupeTargets(targets: ProbeTarget[]): ProbeTarget[] {
  const seen = new Set<string>();
  return targets.filter((target) => {
    const key = `${target.host}:${target.port}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function candidateFor(
  target: ProbeTarget,
  result: LocalModelCatalogResult,
): ModelServerDiscoveryCandidate | null {
  const server = result.servers[0];
  if (!server || server.status === "offline") return null;
  const address = rootAddress(server.baseUrl);
  return {
    id: address,
    address,
    baseUrl: server.baseUrl,
    host: target.host,
    port: target.port,
    provider: server.provider,
    location: server.location,
    source: target.source,
    status: candidateStatus(server),
    models: result.models,
    modelCount: result.models.length,
    ...(server.diagnostic ? { diagnostic: server.diagnostic } : {}),
  };
}

/**
 * Discover candidate model servers with explicit bounds: the derived host set is capped,
 * probes run with bounded concurrency under a per-probe timeout and a total deadline, and
 * only reachability evidence plus a model summary are returned. This function has no
 * configuration or credential dependency by construction.
 */
// eslint-disable-next-line complexity -- one bounded orchestrator owns source selection, the deadline and the candidate cap.
export async function discoverModelServers(
  environment: ModelServerDiscoveryEnvironment,
  input: ModelServerDiscoveryInput = {},
): Promise<ModelServerDiscoveryResult> {
  const started = Date.now();
  const maxHosts = input.maxHosts ?? MODEL_DISCOVERY_DEFAULT_MAX_HOSTS;
  const concurrency = input.concurrency ?? MODEL_DISCOVERY_DEFAULT_CONCURRENCY;
  const probeTimeoutMs = input.probeTimeoutMs ?? MODEL_DISCOVERY_DEFAULT_PROBE_TIMEOUT_MS;
  const deadlineMs = input.deadlineMs ?? MODEL_DISCOVERY_DEFAULT_DEADLINE_MS;
  const deadline = started + deadlineMs;
  const ports = (input.ports ?? MODEL_DISCOVERY_DEFAULT_PORTS).filter(
    (port) => Number.isInteger(port) && port > 0 && port <= 65535,
  );
  const diagnostics: LocalModelDiagnostic[] = [];
  const targets: ProbeTarget[] = [];
  let truncated = false;
  let deadlineReached = false;

  if (input.loopback ?? false)
    for (const host of ["127.0.0.1", "::1"]) pushTargets(targets, host, ports, "loopback");

  if (input.lan ?? true) {
    const lan = enumerateLanHosts(environment.listPrivateIpv4(), maxHosts);
    truncated = truncated || lan.truncated;
    for (const host of lan.hosts) pushTargets(targets, host, ports, "lan");
  }

  const localHostnameTargets = await collectLocalHostnameTargets(
    environment,
    input.localHostnames ?? [],
    ports,
    diagnostics,
  );
  targets.push(...localHostnameTargets);

  if (input.mdns ?? false) {
    const mdnsTargets = await collectMdnsTargets(
      environment,
      Math.min(MODEL_DISCOVERY_MDNS_TIMEOUT_MS, Math.max(1, deadline - Date.now())),
      diagnostics,
    );
    targets.push(...mdnsTargets);
  }

  const boundedTargets = dedupeTargets(targets);
  let scannedHosts = 0;
  const probes = await mapBounded(boundedTargets, concurrency, async (target) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      deadlineReached = true;
      return null;
    }
    scannedHosts += 1;
    try {
      const result = await environment.probe(
        { address: hostAddress(target.host, target.port) },
        {
          ...(input.fetch ? { fetch: input.fetch } : {}),
          timeoutMs: Math.max(1, Math.min(probeTimeoutMs, remaining)),
        },
      );
      return candidateFor(target, result);
    } catch {
      return null;
    }
  });

  const candidates: ModelServerDiscoveryCandidate[] = [];
  const seen = new Set<string>();
  for (const candidate of probes) {
    if (!candidate || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    candidates.push(candidate);
    if (candidates.length >= MODEL_DISCOVERY_MAX_CANDIDATES) {
      truncated = true;
      break;
    }
  }
  if (deadlineReached)
    diagnostics.push(
      diagnostic("MODEL_DISCOVERY_DEADLINE", "The search stopped before every host answered."),
    );
  return {
    candidates,
    diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS),
    truncated,
    deadlineReached,
    scannedHosts,
  };
}

export function createModelServerDiscoveryEnvironment(
  browser: MdnsBrowser = createDnsSdBrowser(),
): ModelServerDiscoveryEnvironment {
  return {
    listPrivateIpv4: () => privateIpv4Interfaces(),
    async resolveLocalHostname(hostname) {
      const result = await lookup(hostname, { all: true, family: 4 });
      return [...new Set(result.map((entry) => entry.address))];
    },
    probe: (connection, options) => connectLocalModels(connection, options),
    browseMdns: (types, timeoutMs) => browser.browse(types, timeoutMs),
  };
}
