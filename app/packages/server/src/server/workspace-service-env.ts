// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { assignAmbleEnv, ambleEnvPair } from "../utils/amble-env.js";
import { projectServiceProxyUrls } from "./service-proxy.js";

export interface WorkspaceServicePeer {
  scriptName: string;
  port: number;
}

export interface BuildWorkspaceServiceEnvOptions {
  scriptName: string;
  daemonListenHost: string | null | undefined;
  peers: readonly WorkspaceServicePeer[];
  /** Amble's public links: the proxy URL replaces the local one when a link exists. */
  projectSlug?: string;
  branchName?: string | null;
  daemonPort?: number | null;
  serviceProxyPublicBaseUrl?: string | null;
}

export function normalizeServiceEnvName(scriptName: string): string {
  return scriptName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function buildLocalServiceUrl(port: number): string {
  return `http://localhost:${port}`;
}

export function buildWorkspaceServiceEnv(
  options: BuildWorkspaceServiceEnvOptions,
): Record<string, string> {
  const scriptNames = options.peers.map((peer) => peer.scriptName);
  assertNoServiceEnvNameCollisions(scriptNames);

  const selfPeer = options.peers.find((peer) => peer.scriptName === options.scriptName);
  if (!selfPeer) {
    throw new Error(`Service '${options.scriptName}' is missing from workspace service peers`);
  }

  const env: Record<string, string> = {
    HOST: resolveServiceBindHost(options.daemonListenHost),
    ...ambleEnvPair("PORT", String(selfPeer.port)),
  };

  const selfProxyUrl = buildServiceProxyUrl({
    projectSlug: options.projectSlug,
    branchName: options.branchName,
    scriptName: options.scriptName,
    daemonPort: options.daemonPort,
    serviceProxyPublicBaseUrl: options.serviceProxyPublicBaseUrl,
  });
  assignAmbleEnv(env, "URL", selfProxyUrl ?? buildLocalServiceUrl(selfPeer.port));

  for (const peer of options.peers) {
    const envName = normalizeServiceEnvName(peer.scriptName);
    assignAmbleEnv(env, `SERVICE_${envName}_PORT`, String(peer.port));

    const peerProxyUrl = buildServiceProxyUrl({
      projectSlug: options.projectSlug,
      branchName: options.branchName,
      scriptName: peer.scriptName,
      daemonPort: options.daemonPort,
      serviceProxyPublicBaseUrl: options.serviceProxyPublicBaseUrl,
    });
    assignAmbleEnv(env, `SERVICE_${envName}_URL`, peerProxyUrl ?? buildLocalServiceUrl(peer.port));
  }

  return env;
}

export function resolveServiceBindHost(daemonListenHost: string | null | undefined): string {
  return isLoopbackListenHost(daemonListenHost) ? "127.0.0.1" : "0.0.0.0";
}

interface BuildServiceProxyUrlOptions {
  projectSlug?: string;
  branchName?: string | null;
  scriptName: string;
  daemonPort: number | null | undefined;
  serviceProxyPublicBaseUrl?: string | null;
}

function buildServiceProxyUrl(options: BuildServiceProxyUrlOptions): string | null {
  // Without a project slug the daemon runs without Amble's proxy; the service keeps its local URL.
  if (!options.projectSlug) return null;
  return projectServiceProxyUrls({
    projectSlug: options.projectSlug,
    branchName: options.branchName ?? null,
    scriptName: options.scriptName,
    daemonPort: options.daemonPort,
    // SEC-02: v0.1.3 injected a bare public alias. A service
    // environment has no owner authority to mint a redemption URL.
    publicBaseUrl: null,
  }).localProxyUrl;
}

function isLoopbackListenHost(host: string | null | undefined): boolean {
  if (!host) {
    return true;
  }

  const normalizedHost = host.trim().toLowerCase();
  return (
    normalizedHost === "localhost" ||
    normalizedHost === "127.0.0.1" ||
    normalizedHost === "::1" ||
    normalizedHost === "[::1]"
  );
}

export function assertNoServiceEnvNameCollisions(scriptNames: readonly string[]): void {
  const scriptNamesByEnvName = new Map<string, string[]>();

  for (const scriptName of scriptNames) {
    const envName = normalizeServiceEnvName(scriptName);
    const namesForEnvName = scriptNamesByEnvName.get(envName) ?? [];
    namesForEnvName.push(scriptName);
    scriptNamesByEnvName.set(envName, namesForEnvName);
  }

  const collisions: string[] = [];
  for (const [envName, names] of scriptNamesByEnvName) {
    if (names.length > 1) {
      collisions.push(`Service env name collision for ${envName}: ${names.join(", ")}`);
    }
  }

  if (collisions.length > 0) {
    throw new Error(collisions.join("; "));
  }
}
