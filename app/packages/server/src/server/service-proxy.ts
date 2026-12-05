// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import http, { createServer as createHTTPServer } from "node:http";
import net from "node:net";
import { connectToLocalService, requestLocalService } from "./local-service-connection.js";
import { createHash } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import express, { type RequestHandler } from "express";
import type { Logger } from "pino";
import {
  createPublicLinkWindowCounter,
  publicLinkAddressKey,
} from "../features/remote-routes/public-links/window-counter.js";
import type { PublicLinkAccess } from "../features/remote-routes/public-links/index.js";

export type ServiceProxyListenTarget =
  | { type: "tcp"; host: string; port: number }
  | { type: "socket"; path: string }
  | { type: "pipe"; path: string };

export interface ServiceProxyRoute {
  hostname: string;
  port: number;
}

export interface ServiceProxyRouteEntry extends ServiceProxyRoute {
  workspaceId: string;
  projectSlug: string;
  scriptName: string;
  localHostname?: string;
  publicHostname?: string | null;
  publicBaseUrl?: string | null;
}

export interface ServiceProxyUrlProjection {
  localProxyUrl: string | null;
  publicProxyUrl: string | null;
  proxyUrl: string | null;
}

export interface ServiceProxyScriptProjection extends ServiceProxyUrlProjection {
  hostname: string;
}

export interface ServiceProxyWorkspaceScriptProjection extends ServiceProxyScriptProjection {
  port: number | null;
}

export interface ServiceProxyHealthTarget {
  workspaceId: string;
  scriptName: string;
  hostname: string;
  port: number;
}

export interface WorkspaceServiceIdentity {
  workspaceId: string;
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
}

export interface RegisterWorkspaceServiceInput extends WorkspaceServiceIdentity {
  port: number;
  publicBaseUrl?: string | null;
}

interface HostClassificationRegistered {
  type: "registered-service";
  route: ServiceProxyRoute;
  entry: ServiceProxyRouteEntry;
  publicAlias: boolean;
}

interface HostClassificationKnownMiss {
  type: "known-service-miss";
}

interface HostClassificationDaemon {
  type: "daemon";
}

type HostClassification =
  | HostClassificationRegistered
  | HostClassificationKnownMiss
  | HostClassificationDaemon;

const MAX_DNS_LABEL_LENGTH = 63;
const HASH_SUFFIX_LENGTH = 8;

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
]);

function normalizeHostHeader(host: string): string {
  return host.trim().toLowerCase().replace(/:\d+$/, "");
}

export function isLoopbackPeer(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase();
  if (normalized === "::1") return true;
  const ipv4 = normalized.startsWith("::ffff:") ? normalized.slice(7) : normalized;
  return net.isIP(ipv4) === 4 && ipv4.startsWith("127.");
}

function isLocalAlias(host: string | undefined): boolean {
  return Boolean(host && normalizeHostHeader(host).endsWith(".localhost"));
}

export function isLocalAliasDenied(
  host: string | undefined,
  remoteAddress: string | undefined,
  route: ServiceProxyRoute | null,
): boolean {
  return Boolean(
    route &&
    host &&
    isLocalAlias(host) &&
    normalizeHostHeader(host) === route.hostname &&
    !isLoopbackPeer(remoteAddress),
  );
}

/** A listener bound only to loopback or a local IPC path is not publicly reachable. */
export function isLoopbackListenHost(host: string | undefined): boolean {
  if (!host) return false;
  const normalized = host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    (net.isIP(normalized) === 4 && normalized.startsWith("127."))
  );
}

/**
 * Headers a reverse proxy normally adds. A `.localhost` alias that is still treated as local
 * must never be served when one is present, even from a loopback peer.
 */
const PROXY_REQUEST_HEADERS = [
  "forwarded",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
  "x-forwarded-server",
  "x-real-ip",
  "x-client-ip",
  "x-cluster-client-ip",
  "x-original-forwarded-for",
  "forwarded-for",
  "fastly-client-ip",
  "cf-connecting-ip",
  "true-client-ip",
  "via",
] as const;

function hasProxyRequestHeaders(req: IncomingMessage): boolean {
  return PROXY_REQUEST_HEADERS.some((name) => req.headers[name] !== undefined);
}

function requestAddress(req: IncomingMessage): string | undefined {
  // Express resolves req.ip through the configured trusted-proxy rule. The upgrade handler does
  // not run through Express, so it falls back to the socket peer.
  const ip = (req as IncomingMessage & { ip?: string }).ip;
  return typeof ip === "string" && ip ? ip : req.socket.remoteAddress;
}

/** HTTP origin-form only: an absolute path, or `*` for OPTIONS. Nothing authority-bearing. */
function isOriginFormTarget(url: string | undefined, method: string | undefined): boolean {
  if (method === "OPTIONS" && url === "*") return true;
  if (!url || !url.startsWith("/")) return false;
  // Reject protocol-relative and backslash forms that some clients normalize to another origin.
  return !url.startsWith("//") && !url.startsWith("/\\");
}

function toHostnameLabel(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "untitled"
  );
}

function hashLabel(label: string): string {
  return createHash("sha256").update(label).digest("hex").slice(0, HASH_SUFFIX_LENGTH);
}

function capDnsLabel(label: string): string {
  if (label.length <= MAX_DNS_LABEL_LENGTH) {
    return label;
  }
  const suffix = hashLabel(label);
  const maxPrefixLength = MAX_DNS_LABEL_LENGTH - suffix.length - 2;
  const prefix = label.slice(0, maxPrefixLength).replace(/-+$/g, "") || "svc";
  return `${prefix}--${suffix}`;
}

export function buildServiceProxyLabel({
  projectSlug,
  branchName,
  scriptName,
}: {
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
}): string {
  const labels = [toHostnameLabel(scriptName)];
  const isDefaultBranch = branchName === null || branchName === "main" || branchName === "master";
  if (!isDefaultBranch) {
    labels.push(toHostnameLabel(branchName));
  }
  labels.push(toHostnameLabel(projectSlug));
  return capDnsLabel(labels.join("--"));
}

export function buildLocalServiceHostname(input: {
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
}): string {
  return `${buildServiceProxyLabel(input)}.localhost`;
}

export function buildPublicServiceHostname({
  publicBaseUrl,
  ...service
}: {
  publicBaseUrl: string;
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
}): string {
  const base = new URL(publicBaseUrl);
  return `${buildServiceProxyLabel(service)}.${base.hostname}`;
}

export function buildPublicServiceProxyUrl(options: {
  publicBaseUrl: string;
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
}): string {
  const base = new URL(options.publicBaseUrl);
  const hostname = buildPublicServiceHostname(options);
  const port = base.port ? `:${base.port}` : "";
  return `${base.protocol}//${hostname}${port}`;
}

export function projectServiceProxyUrls(options: {
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
  daemonPort: number | null | undefined;
  publicBaseUrl?: string | null;
}): ServiceProxyUrlProjection {
  const localHostname = buildLocalServiceHostname(options);
  const localProxyUrl =
    options.daemonPort === null || options.daemonPort === undefined
      ? null
      : `http://${localHostname}:${options.daemonPort}`;
  const publicProxyUrl = options.publicBaseUrl
    ? buildPublicServiceProxyUrl({
        projectSlug: options.projectSlug,
        branchName: options.branchName,
        scriptName: options.scriptName,
        publicBaseUrl: options.publicBaseUrl,
      })
    : null;
  return {
    localProxyUrl,
    publicProxyUrl,
    proxyUrl: publicProxyUrl ?? localProxyUrl,
  };
}

export function projectWorkspaceService(input: {
  projectSlug: string;
  branchName: string | null;
  scriptName: string;
  daemonPort: number | null | undefined;
  publicBaseUrl?: string | null;
}): ServiceProxyScriptProjection {
  return {
    hostname: buildLocalServiceHostname(input),
    ...projectServiceProxyUrls(input),
  };
}

export function projectRegisteredServiceProxyUrls(options: {
  route: Pick<
    ServiceProxyRouteEntry,
    "hostname" | "publicHostname" | "publicBaseUrl" | "projectSlug" | "scriptName"
  >;
  daemonPort: number | null | undefined;
}): ServiceProxyUrlProjection {
  const localProxyUrl =
    options.daemonPort === null || options.daemonPort === undefined
      ? null
      : `http://${options.route.hostname}:${options.daemonPort}`;
  let publicProxyUrl: string | null = null;
  if (options.route.publicHostname && options.route.publicBaseUrl) {
    const base = new URL(options.route.publicBaseUrl);
    const port = base.port ? `:${base.port}` : "";
    publicProxyUrl = `${base.protocol}//${options.route.publicHostname}${port}`;
  }
  return {
    localProxyUrl,
    publicProxyUrl,
    proxyUrl: publicProxyUrl ?? localProxyUrl,
  };
}

function toHealthTarget(route: ServiceProxyRouteEntry): ServiceProxyHealthTarget {
  return {
    workspaceId: route.workspaceId,
    scriptName: route.scriptName,
    hostname: route.hostname,
    port: route.port,
  };
}

function stripHopByHopHeaders(
  rawHeaders: http.IncomingHttpHeaders,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    if (HOP_BY_HOP_HEADERS.has(key.toLowerCase())) continue;
    out[key] = value;
  }
  return out;
}

const MAX_TCP_PORT = 65535;

function parseHostHeaderPort(hostHeader: string): string | null {
  const match = /:(\d+)$/.exec(hostHeader);
  if (!match) {
    return null;
  }
  // The authority is client-supplied — route lookup strips the port before
  // matching, so any digits reach us. Only pass on something that could be a
  // real port rather than handing services a number they will build URLs from.
  const port = Number(match[1]);
  return port >= 1 && port <= MAX_TCP_PORT ? match[1] : null;
}

function buildForwardedHeaders({
  req,
  route,
  protocol,
}: {
  req: IncomingMessage;
  route: ServiceProxyRoute;
  protocol: string;
}): Record<string, string | string[]> {
  const hostHeader = String(req.headers.host ?? route.hostname);
  const forwardedHeaders = stripHopByHopHeaders(req.headers);
  forwardedHeaders["x-forwarded-for"] = req.socket.remoteAddress ?? "127.0.0.1";
  // Forward the authority verbatim, port included. Services derive their public
  // origin from this header, so a stripped port makes them emit absolute URLs
  // (redirects, links) pointing at port 80. Route lookup already normalized the
  // port away, which also means the port here is client-chosen: upstream apps
  // must treat the forwarded authority as untrusted input.
  forwardedHeaders["x-forwarded-host"] = hostHeader;
  forwardedHeaders["x-forwarded-proto"] = protocol;
  // Keep the two headers consistent: x-forwarded-host is set from Host just
  // above, and frameworks apply x-forwarded-port afterwards, so an inbound port
  // that disagrees would silently win over the authority we forwarded. The port
  // in Host therefore takes precedence. When Host carries no port there is
  // nothing to derive from and an upstream proxy's value survives — the
  // nginx-on-:8443 case, where $host drops the port and x-forwarded-port is the
  // only source. Never derive the port from the scheme: the upgrade path
  // hardcodes "http", so defaulting would turn a correct 443 into 80.
  //
  // LIMITATION: none of this is authenticated, and the port in Host is not an
  // observation of the connection — it is whatever the client wrote, since
  // route lookup normalizes the port away before matching. Amble also does not
  // check whether an inbound x-forwarded-port arrived from a configured trusted
  // proxy. Services must treat the forwarded authority as client-influenced
  // input, not as a trusted origin. This predates the header handling here:
  // Host has always carried a client-chosen port, and an inbound
  // x-forwarded-port has always passed straight through. Closing it means
  // threading the daemon's trustedProxies into this subsystem and into the
  // upgrade path, which has no Express trust context. Tracked separately.
  const port = parseHostHeaderPort(hostHeader);
  if (port !== null) {
    forwardedHeaders["x-forwarded-port"] = port;
  }
  return forwardedHeaders;
}

/**
 * Browser-facing page for a preview whose workspace service is not running.
 * A proxy host that resolves to no live route is a dead end for a person, so a
 * navigation gets a designed page; programmatic callers still get the plain
 * 404/502 they expect.
 */
const SERVICE_NOT_RUNNING_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>App not running</title>
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --fg: #1a1a1e; --muted: #62625e; --frame: #d7d7de; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #18181b; --fg: #f2f2f0; --muted: #a1a1aa; --frame: #303036; }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: var(--bg); color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  main { display: flex; flex-direction: column; align-items: center; gap: 24px; padding: 32px; text-align: center; }
  .mark { width: 180px; height: 150px; }
  h1 { margin: 0; font-size: clamp(28px, 8vw, 40px); font-weight: 600; letter-spacing: -0.02em; }
  p { margin: 0; max-width: 340px; font-size: 15px; line-height: 1.5; color: var(--muted); }
  button {
    margin-top: 8px; padding: 12px 22px; font: inherit; font-weight: 500;
    color: var(--bg); background: var(--fg); border: 0; border-radius: 999px; cursor: pointer;
  }
  button:hover { opacity: 0.9; }
</style>
</head>
<body>
  <main>
    <svg class="mark" viewBox="0 0 240 200" aria-hidden="true" fill="none">
      <rect x="28" y="30" width="184" height="136" rx="14" stroke="var(--frame)" stroke-width="1.5" stroke-dasharray="3 8" />
      <path d="M28 64h184" stroke="var(--frame)" stroke-width="1.5" />
      <circle cx="46" cy="47" r="2.5" fill="var(--muted)" />
      <circle cx="57" cy="47" r="2.5" fill="var(--muted)" />
      <circle cx="68" cy="47" r="2.5" fill="var(--muted)" />
      <path d="M56 96h96M56 116h76M56 136h52" stroke="var(--muted)" stroke-width="2" stroke-linecap="round" />
      <circle cx="184" cy="150" r="32" fill="var(--fg)" />
      <path d="M176 136l22 14-22 14z" fill="var(--bg)" />
    </svg>
    <h1>App not running</h1>
    <p>This preview isn't live. Start the app for this workspace in Studio, then reload.</p>
    <button type="button" onclick="location.reload()">Reload</button>
  </main>
</body>
</html>`;

function isHtmlNavigation(accept: string | undefined): boolean {
  return typeof accept === "string" && accept.includes("text/html");
}

function sendServiceNotRunning({
  res,
  accept,
  status,
}: {
  res: Parameters<RequestHandler>[1];
  accept: string | undefined;
  status: 404 | 502;
}): void {
  if (isHtmlNavigation(accept)) {
    res.status(status).type("html").send(SERVICE_NOT_RUNNING_PAGE);
    return;
  }
  res.status(status).send(status === 502 ? "502 Bad Gateway" : "404 Not Found");
}

function proxyHttpRequest({
  req,
  res,
  route,
  logger,
  publicAuth = null,
}: {
  req: Parameters<RequestHandler>[0];
  res: Parameters<RequestHandler>[1];
  route: ServiceProxyRoute;
  logger: Logger;
  publicAuth?: "cookie" | "header" | null;
}): void {
  const forwardedHeaders = buildForwardedHeaders({ req, route, protocol: req.protocol });
  if (publicAuth) stripPublicCredential(forwardedHeaders, publicAuth);

  const proxyReq = requestLocalService(
    {
      port: route.port,
      path: req.originalUrl,
      method: req.method,
      headers: forwardedHeaders,
    },
    (proxyRes) => {
      const responseHeaders = stripHopByHopHeaders(proxyRes.headers);
      res.writeHead(proxyRes.statusCode ?? 502, responseHeaders);
      proxyRes.pipe(res, { end: true });
    },
  );
  let clientClosed = false;
  res.on("close", () => {
    if (res.writableFinished) return;
    clientClosed = true;
    proxyReq.destroy();
  });
  proxyReq.on("error", (err) => {
    if (clientClosed) return;
    logger.warn(
      { err, hostname: route.hostname, port: route.port },
      "Service proxy: upstream unreachable",
    );
    if (!res.headersSent) {
      sendServiceNotRunning({ res, accept: req.headers.accept, status: 502 });
    }
  });
  req.pipe(proxyReq, { end: true });
}

function proxyUpgradeRequest({
  req,
  socket,
  head,
  route,
  logger,
  publicAuth = null,
}: {
  req: IncomingMessage;
  socket: net.Socket;
  head: Buffer;
  route: ServiceProxyRoute;
  logger: Logger;
  publicAuth?: "cookie" | "header" | null;
}): net.Socket {
  const targetSocket = connectToLocalService(route.port);
  targetSocket.on("connect", () => {
    const forwardedHeaders = buildForwardedHeaders({ req, route, protocol: "http" });
    if (publicAuth) stripPublicCredential(forwardedHeaders, publicAuth);
    forwardedHeaders.connection = "Upgrade";
    forwardedHeaders.upgrade = req.headers.upgrade ?? "websocket";

    const headerLines: string[] = [];
    headerLines.push(`${req.method ?? "GET"} ${req.url ?? "/"} HTTP/${req.httpVersion}`);
    for (const [key, value] of Object.entries(forwardedHeaders)) {
      if (Array.isArray(value)) {
        for (const v of value) headerLines.push(`${key}: ${v}`);
      } else {
        headerLines.push(`${key}: ${value}`);
      }
    }
    headerLines.push("\r\n");
    targetSocket.write(headerLines.join("\r\n"));
    if (head.length > 0) targetSocket.write(head);
    targetSocket.pipe(socket);
    socket.pipe(targetSocket);
  });
  targetSocket.on("error", (err) => {
    logger.warn(
      { err, hostname: route.hostname, port: route.port },
      "Service proxy: WebSocket upstream unreachable",
    );
    socket.end();
  });
  socket.on("error", () => {
    targetSocket.destroy();
  });
  socket.on("close", () => {
    targetSocket.destroy();
  });
  return targetSocket;
}

const PUBLIC_LINK_COOKIE = "lyre_public_link";
const PUBLIC_LINK_QUERY = "lyre_public_link";
const PUBLIC_LINK_ATTEMPT_WINDOW_MS = 60_000;
/** Unauthenticated public attempts per address per minute; a valid cookie or bearer is not counted. */
const PUBLIC_LINK_ATTEMPT_LIMIT = 60;
type PublicLinkAttempts = (key: string) => number;
const PUBLIC_LINK_UNAUTHORIZED_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Public link unavailable</title><body style="font:16px system-ui;margin:10vh auto;max-width:34rem;padding:1rem"><h1>Public link unavailable</h1><p>This app needs an active public link. Ask its owner for a new link.</p><code>PUBLIC_LINK_UNAUTHORIZED</code></body></html>`;

function publicLinkCookie(req: IncomingMessage): string | null {
  const cookie = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${PUBLIC_LINK_COOKIE}=`));
  return cookie ? cookie.slice(PUBLIC_LINK_COOKIE.length + 1) : null;
}

function stripPublicCredential(
  headers: Record<string, string | string[]>,
  source: "cookie" | "header",
): void {
  if (source === "header") delete headers.authorization;
  const cookie = headers.cookie;
  if (typeof cookie !== "string") return;
  const remaining = cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => !part.startsWith(`${PUBLIC_LINK_COOKIE}=`));
  if (remaining.length) headers.cookie = remaining.join("; ");
  else delete headers.cookie;
}

function publicLinkRedemption(req: IncomingMessage): string | null {
  try {
    return new URL(req.url ?? "/", "https://public.invalid").searchParams.get(PUBLIC_LINK_QUERY);
  } catch {
    return null;
  }
}

function publicLinkRedirect(req: IncomingMessage): string {
  const url = new URL(req.url ?? "/", "https://public.invalid");
  url.searchParams.delete(PUBLIC_LINK_QUERY);
  return `${url.pathname}${url.search}${url.hash}`;
}

function sameRouteOwner(left: ServiceProxyRouteEntry, right: ServiceProxyRouteEntry): boolean {
  return left.workspaceId === right.workspaceId && left.scriptName === right.scriptName;
}

export class ServiceProxyRouteCollisionError extends Error {
  constructor(
    public readonly hostname: string,
    public readonly existing: Pick<ServiceProxyRouteEntry, "workspaceId" | "scriptName">,
    public readonly incoming: Pick<ServiceProxyRouteEntry, "workspaceId" | "scriptName">,
  ) {
    super(
      `Another workspace is already serving "${incoming.scriptName}" at ${hostname}. Stop that service or run this one on a different branch to free the address.`,
    );
    this.name = "ServiceProxyRouteCollisionError";
  }
}

export class ServiceProxyRouteRegistry {
  private routes = new Map<string, ServiceProxyRouteEntry>();
  private hostnameAliases = new Map<string, string>();
  private workspaceHostnames = new Map<string, Set<string>>();
  private configuredPublicBaseHostnames = new Set<string>();
  private publicBaseHostnames = new Set<string>();
  private readonly upgrades = new Map<string, Set<net.Socket>>();

  constructor(
    publicBaseUrl?: string | null,
    private readonly publicLinks?: PublicLinkAccess,
  ) {
    if (publicBaseUrl) {
      const hostname = new URL(publicBaseUrl).hostname.toLowerCase();
      this.configuredPublicBaseHostnames.add(hostname);
      this.publicBaseHostnames.add(hostname);
    }
    publicLinks?.onRevoke((workspaceId, scriptName) => {
      const key = JSON.stringify([workspaceId, scriptName]);
      for (const socket of this.upgrades.get(key) ?? []) socket.destroy();
      this.upgrades.delete(key);
    });
  }

  authorizePublic(entry: ServiceProxyRouteEntry, req: IncomingMessage): "cookie" | "header" | null {
    const cookie = publicLinkCookie(req);
    if (cookie && this.publicLinks?.authorize(entry.workspaceId, entry.scriptName, cookie))
      return "cookie";
    const authorization = req.headers.authorization;
    if (
      typeof authorization === "string" &&
      authorization.startsWith("Bearer ") &&
      this.publicLinks?.authorize(entry.workspaceId, entry.scriptName, authorization.slice(7))
    )
      return "header";
    return null;
  }
  redeemPublic(entry: ServiceProxyRouteEntry, req: IncomingMessage): string | null {
    const token = publicLinkRedemption(req);
    return token
      ? (this.publicLinks?.redeem(entry.workspaceId, entry.scriptName, token) ?? null)
      : null;
  }
  trackUpgrade(entry: ServiceProxyRouteEntry, client: net.Socket, upstream: net.Socket): void {
    const key = JSON.stringify([entry.workspaceId, entry.scriptName]);
    const sockets = this.upgrades.get(key) ?? new Set<net.Socket>();
    sockets.add(client);
    sockets.add(upstream);
    this.upgrades.set(key, sockets);
    const cleanup = () => {
      sockets.delete(client);
      sockets.delete(upstream);
      if (!sockets.size) this.upgrades.delete(key);
    };
    client.once("close", () => {
      upstream.destroy();
      cleanup();
    });
    upstream.once("close", () => {
      client.destroy();
      cleanup();
    });
  }

  registerWorkspaceService(input: RegisterWorkspaceServiceInput): ServiceProxyRouteEntry {
    this.publicLinks?.observeLegacyService(input.workspaceId, input.scriptName);
    const localHostname = buildLocalServiceHostname(input);
    const publicHostname = input.publicBaseUrl
      ? buildPublicServiceHostname({ ...input, publicBaseUrl: input.publicBaseUrl })
      : null;
    const entry: ServiceProxyRouteEntry = {
      hostname: localHostname,
      ...(publicHostname ? { publicHostname } : {}),
      ...(input.publicBaseUrl ? { publicBaseUrl: input.publicBaseUrl } : {}),
      port: input.port,
      workspaceId: input.workspaceId,
      projectSlug: input.projectSlug,
      scriptName: input.scriptName,
    };
    this.registerRoute(entry);
    return { ...entry };
  }

  registerRoute(entry: ServiceProxyRouteEntry): void {
    this.assertCanRegister(entry);
    const previous = this.routes.get(entry.hostname);
    if (previous) {
      this.removeRoute(previous.hostname);
    }
    const storedEntry = this.toStoredEntry(entry);
    this.routes.set(storedEntry.hostname, storedEntry);
    for (const alias of this.getRouteHostnames(storedEntry)) {
      this.hostnameAliases.set(alias, storedEntry.hostname);
    }
    if (storedEntry.publicBaseUrl) {
      this.publicBaseHostnames.add(new URL(storedEntry.publicBaseUrl).hostname.toLowerCase());
    }
    this.addHostnameToWorkspaceIndex(storedEntry.workspaceId, storedEntry.hostname);
  }

  replaceWorkspaceBranchRoutes(params: { workspaceId: string; newBranch: string | null }): boolean {
    const routes = this.listRoutesForWorkspace(params.workspaceId);
    if (routes.length === 0) {
      return false;
    }
    const updates = routes.map((route) => ({
      oldHostname: route.hostname,
      entry: this.toStoredEntry({
        ...route,
        hostname: buildLocalServiceHostname({
          projectSlug: route.projectSlug,
          branchName: params.newBranch,
          scriptName: route.scriptName,
        }),
        publicHostname: route.publicBaseUrl
          ? buildPublicServiceHostname({
              projectSlug: route.projectSlug,
              branchName: params.newBranch,
              scriptName: route.scriptName,
              publicBaseUrl: route.publicBaseUrl,
            })
          : null,
      }),
    }));

    if (
      updates.every(
        ({ oldHostname, entry }) =>
          oldHostname === entry.hostname &&
          (this.routes.get(oldHostname)?.publicHostname ?? null) === (entry.publicHostname ?? null),
      )
    ) {
      return false;
    }

    const replacingHostnames = new Set(routes.map((route) => route.hostname));
    this.assertNoInternalCollisions(updates.map(({ entry }) => entry));
    for (const { entry } of updates) {
      this.assertCanRegister(entry, replacingHostnames);
    }
    for (const { oldHostname } of updates) {
      this.removeRoute(oldHostname);
    }
    for (const { entry } of updates) {
      this.registerRoute(entry);
    }
    return true;
  }

  removeRoute(hostname: string): void {
    const canonicalHostname = this.hostnameAliases.get(normalizeHostHeader(hostname)) ?? hostname;
    const entry = this.routes.get(canonicalHostname);
    if (!entry) {
      return;
    }
    this.routes.delete(canonicalHostname);
    for (const alias of this.getRouteHostnames(entry)) {
      this.hostnameAliases.delete(alias);
    }
    this.removeHostnameFromWorkspaceIndex(entry.workspaceId, canonicalHostname);
    this.rebuildPublicBaseHostnames();
  }

  removeRouteForWorkspaceScript(params: { workspaceId: string; scriptName: string }): void {
    const route = this.listRoutesForWorkspace(params.workspaceId).find(
      (entry) => entry.scriptName === params.scriptName,
    );
    if (route) {
      this.removeRoute(route.hostname);
    }
  }

  removeWorkspaceService(params: { workspaceId: string; scriptName: string }): void {
    this.removeRouteForWorkspaceScript(params);
  }

  projectUrls(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyUrlProjection {
    return projectServiceProxyUrls({ ...input, publicBaseUrl: null });
  }

  projectWorkspaceService(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyScriptProjection {
    return projectWorkspaceService({ ...input, publicBaseUrl: null });
  }

  projectWorkspaceServiceState(input: {
    workspaceId: string;
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyWorkspaceScriptProjection {
    const route = this.listRoutesForWorkspace(input.workspaceId).find(
      (entry) => entry.scriptName === input.scriptName,
    );
    if (route) {
      return {
        hostname: route.hostname,
        port: route.port,
        ...projectRegisteredServiceProxyUrls({
          route: this.projectPublicRoute(route),
          daemonPort: input.daemonPort,
        }),
      };
    }
    return {
      port: null,
      ...projectWorkspaceService({ ...input, publicBaseUrl: null }),
    };
  }

  getHealthCheckTargets(): ServiceProxyHealthTarget[] {
    return this.listRoutes().map(toHealthTarget);
  }

  getWorkspaceHealthTargets(workspaceId: string): ServiceProxyHealthTarget[] {
    return this.listRoutesForWorkspace(workspaceId).map(toHealthTarget);
  }

  getHealthTargetForHostname(hostname: string): ServiceProxyHealthTarget | null {
    const entry = this.getRouteEntry(hostname);
    return entry ? toHealthTarget(entry) : null;
  }

  removeServiceRoutesByHostnames(hostnames: string[]): void {
    for (const hostname of hostnames) {
      this.removeRoute(hostname);
    }
  }

  removeRoutesForPort(port: number): void {
    for (const [hostname, entry] of Array.from(this.routes)) {
      if (entry.port === port) {
        this.routes.delete(hostname);
        for (const alias of this.getRouteHostnames(entry)) {
          this.hostnameAliases.delete(alias);
        }
        this.removeHostnameFromWorkspaceIndex(entry.workspaceId, hostname);
      }
    }
    this.rebuildPublicBaseHostnames();
  }

  classifyHost(
    host: string | undefined,
    options: { localAliasesRequireGrant?: boolean } = {},
  ): HostClassification {
    if (!host) {
      return { type: "daemon" };
    }
    const hostname = normalizeHostHeader(host);
    const exactRoute = this.getRouteByHostname(hostname);
    if (exactRoute) {
      return {
        type: "registered-service",
        route: { hostname: exactRoute.hostname, port: exactRoute.port },
        entry: exactRoute,
        publicAlias:
          hostname !== exactRoute.hostname ||
          (options.localAliasesRequireGrant === true && isLocalAlias(hostname)),
      };
    }
    if (hostname.endsWith(".localhost") && hostname.split(".")[0]?.includes("--")) {
      return { type: "known-service-miss" };
    }
    for (const baseHostname of this.publicBaseHostnames) {
      if (hostname === baseHostname || hostname.endsWith(`.${baseHostname}`)) {
        return { type: "known-service-miss" };
      }
    }
    return { type: "daemon" };
  }

  private projectPublicRoute(route: ServiceProxyRouteEntry): ServiceProxyRouteEntry {
    // Public URLs need a one-time redemption secret. The ordinary script wire
    // projection has no owner authority and must never advertise a bare alias.
    return { ...route, publicHostname: null, publicBaseUrl: null };
  }

  findRoute(host: string): ServiceProxyRoute | null {
    const classification = this.classifyHost(host);
    return classification.type === "registered-service" ? classification.route : null;
  }

  getRouteEntry(hostname: string): ServiceProxyRouteEntry | null {
    const entry = this.getRouteByHostname(normalizeHostHeader(hostname));
    return entry ? { ...entry } : null;
  }

  listRoutes(): ServiceProxyRouteEntry[] {
    return Array.from(this.routes.values()).map((entry) => Object.assign({}, entry));
  }

  listRoutesForWorkspace(workspaceId: string): ServiceProxyRouteEntry[] {
    const hostnames = this.workspaceHostnames.get(workspaceId);
    if (!hostnames) {
      return [];
    }
    const routes: ServiceProxyRouteEntry[] = [];
    for (const hostname of hostnames) {
      const entry = this.routes.get(hostname);
      if (entry) {
        routes.push({ ...entry });
      }
    }
    return routes;
  }

  private assertCanRegister(
    entry: ServiceProxyRouteEntry,
    replacingHostnames = new Set<string>(),
  ): void {
    const incomingHostnames = this.getRouteHostnames(entry);
    for (const hostname of incomingHostnames) {
      const canonical = this.hostnameAliases.get(hostname) ?? hostname;
      if (replacingHostnames.has(canonical)) {
        continue;
      }
      const existing = this.routes.get(canonical);
      if (existing && !sameRouteOwner(existing, entry)) {
        throw new ServiceProxyRouteCollisionError(hostname, existing, entry);
      }
    }
  }

  private assertNoInternalCollisions(entries: ServiceProxyRouteEntry[]): void {
    const ownersByHostname = new Map<string, ServiceProxyRouteEntry>();
    for (const entry of entries) {
      for (const hostname of this.getRouteHostnames(entry)) {
        const existing = ownersByHostname.get(hostname);
        if (existing) {
          throw new ServiceProxyRouteCollisionError(hostname, existing, entry);
        }
        ownersByHostname.set(hostname, entry);
      }
    }
  }

  private toStoredEntry(entry: ServiceProxyRouteEntry): ServiceProxyRouteEntry {
    const { publicHostname, publicBaseUrl, ...requiredEntry } = entry;
    return {
      ...requiredEntry,
      ...(publicHostname ? { publicHostname } : {}),
      ...(publicBaseUrl ? { publicBaseUrl } : {}),
    };
  }

  private getRouteByHostname(hostname: string): ServiceProxyRouteEntry | undefined {
    const canonicalHostname = this.hostnameAliases.get(hostname) ?? hostname;
    return this.routes.get(canonicalHostname);
  }

  private getRouteHostnames(
    entry: Pick<ServiceProxyRouteEntry, "hostname" | "publicHostname">,
  ): string[] {
    return [entry.hostname, ...(entry.publicHostname ? [entry.publicHostname] : [])].map((host) =>
      host.toLowerCase(),
    );
  }

  private addHostnameToWorkspaceIndex(workspaceId: string, hostname: string): void {
    const hostnames = this.workspaceHostnames.get(workspaceId) ?? new Set<string>();
    hostnames.add(hostname);
    this.workspaceHostnames.set(workspaceId, hostnames);
  }

  private removeHostnameFromWorkspaceIndex(workspaceId: string, hostname: string): void {
    const hostnames = this.workspaceHostnames.get(workspaceId);
    if (!hostnames) {
      return;
    }
    hostnames.delete(hostname);
    if (hostnames.size === 0) {
      this.workspaceHostnames.delete(workspaceId);
    }
  }

  private rebuildPublicBaseHostnames(): void {
    this.publicBaseHostnames = new Set(this.configuredPublicBaseHostnames);
    for (const entry of this.routes.values()) {
      if (entry.publicBaseUrl) {
        this.publicBaseHostnames.add(new URL(entry.publicBaseUrl).hostname.toLowerCase());
      }
    }
  }
}

export { ServiceProxyRouteRegistry as ScriptRouteStore };
export type ScriptRoute = ServiceProxyRoute;
export type ScriptRouteEntry = ServiceProxyRouteEntry;
export type LocalAliasPolicy = "allow" | "grant" | "deny";

export function createScriptProxyMiddleware({
  routeStore,
  logger,
  publicLinkAttempts = createPublicLinkWindowCounter(PUBLIC_LINK_ATTEMPT_WINDOW_MS),
  localAliasesRequireGrant = false,
  localAliasesDenied = false,
  publicOnly = false,
}: {
  routeStore: ServiceProxyRouteRegistry;
  logger: Logger;
  publicLinkAttempts?: PublicLinkAttempts;
  /** A listener that may be publicly reachable treats every `.localhost` alias as public. */
  localAliasesRequireGrant?: boolean;
  /** A listener with no grant mechanism refuses local aliases outright. */
  localAliasesDenied?: boolean;
  /** The public/proxy listener never falls through to a daemon stack. */
  publicOnly?: boolean;
}): RequestHandler {
  return (req, res, next) => {
    if (!isOriginFormTarget(req.url, req.method)) {
      res.status(400).set("Cache-Control", "no-store").type("text").send("BAD_REQUEST_TARGET");
      return;
    }
    const classification = routeStore.classifyHost(req.headers.host, {
      localAliasesRequireGrant,
    });
    if (
      isLocalAliasDenied(
        req.headers.host,
        requestAddress(req),
        classification.type === "registered-service" ? classification.route : null,
      )
    ) {
      res.status(403).type("text").send("LOCAL_APP_UNAUTHORIZED");
      return;
    }
    if (
      localAliasesDenied &&
      classification.type === "registered-service" &&
      isLocalAlias(req.headers.host)
    ) {
      // This listener has no grant store, so a local alias could never be authorized here.
      res.status(403).type("text").send("LOCAL_APP_UNAUTHORIZED");
      return;
    }
    if (
      classification.type === "registered-service" &&
      !classification.publicAlias &&
      isLocalAlias(req.headers.host) &&
      hasProxyRequestHeaders(req)
    ) {
      // A proxy that forwards a local alias is not local, even when it connects from loopback.
      res.status(403).type("text").send("LOCAL_APP_UNAUTHORIZED");
      return;
    }
    if (classification.type === "daemon") {
      if (publicOnly) {
        // The public listener has no daemon routes; never hand a non-route Host to one.
        sendServiceNotRunning({ res, accept: req.headers.accept, status: 404 });
        return;
      }
      next();
      return;
    }
    if (classification.type === "known-service-miss") {
      sendServiceNotRunning({ res, accept: req.headers.accept, status: 404 });
      return;
    }
    let publicAuth: "cookie" | "header" | null = null;
    if (classification.publicAlias) {
      const credential = routeStore.redeemPublic(classification.entry, req);
      if (credential) {
        res
          .status(303)
          .set(
            "Set-Cookie",
            `${PUBLIC_LINK_COOKIE}=${credential}; Path=/; HttpOnly; Secure; SameSite=Lax`,
          )
          .set("Cache-Control", "no-store")
          .set("Location", publicLinkRedirect(req))
          .end();
        return;
      }
      publicAuth = routeStore.authorizePublic(classification.entry, req);
      if (!publicAuth) {
        // Only failed attempts are counted: a valid cookie or bearer never consumes the window.
        if (
          publicLinkAttempts(publicLinkAddressKey(requestAddress(req))) > PUBLIC_LINK_ATTEMPT_LIMIT
        ) {
          res
            .status(429)
            .set("Retry-After", "60")
            .set("Cache-Control", "no-store")
            .type("text")
            .send("PUBLIC_LINK_RATE_LIMITED");
          return;
        }
        res
          .status(401)
          .set("Cache-Control", "no-store")
          .type("html")
          .send(PUBLIC_LINK_UNAUTHORIZED_PAGE);
        return;
      }
    }
    proxyHttpRequest({
      req,
      res,
      route: classification.route,
      logger,
      publicAuth,
    });
  };
}

export function createScriptProxyUpgradeHandler({
  routeStore,
  logger,
  passthroughUnknown = true,
  publicLinkAttempts = createPublicLinkWindowCounter(PUBLIC_LINK_ATTEMPT_WINDOW_MS),
  localAliasesRequireGrant = false,
  localAliasesDenied = false,
  publicOnly = false,
}: {
  routeStore: ServiceProxyRouteRegistry;
  logger: Logger;
  passthroughUnknown?: boolean;
  publicLinkAttempts?: PublicLinkAttempts;
  localAliasesRequireGrant?: boolean;
  localAliasesDenied?: boolean;
  publicOnly?: boolean;
}): (req: IncomingMessage, socket: net.Socket, head: Buffer) => void {
  return (req, socket, head) => {
    if (!isOriginFormTarget(req.url, req.method)) {
      socket.end(
        "HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 18\r\n\r\nBAD_REQUEST_TARGET",
      );
      return;
    }
    const classification = routeStore.classifyHost(req.headers.host, {
      localAliasesRequireGrant,
    });
    if (
      isLocalAliasDenied(
        req.headers.host,
        socket.remoteAddress,
        classification.type === "registered-service" ? classification.route : null,
      )
    ) {
      socket.end(
        "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 22\r\n\r\nLOCAL_APP_UNAUTHORIZED",
      );
      return;
    }
    if (
      localAliasesDenied &&
      classification.type === "registered-service" &&
      isLocalAlias(req.headers.host)
    ) {
      socket.end(
        "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 22\r\n\r\nLOCAL_APP_UNAUTHORIZED",
      );
      return;
    }
    if (
      classification.type === "registered-service" &&
      !classification.publicAlias &&
      isLocalAlias(req.headers.host) &&
      hasProxyRequestHeaders(req)
    ) {
      socket.end(
        "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 22\r\n\r\nLOCAL_APP_UNAUTHORIZED",
      );
      return;
    }
    if (classification.type === "daemon" && publicOnly) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    if (classification.type === "known-service-miss") {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    if (classification.type !== "registered-service") {
      if (!passthroughUnknown) {
        socket.destroy();
      }
      return;
    }
    const publicAuth = classification.publicAlias
      ? routeStore.authorizePublic(classification.entry, req)
      : null;
    if (classification.publicAlias && !publicAuth) {
      if (
        publicLinkAttempts(publicLinkAddressKey(socket.remoteAddress)) > PUBLIC_LINK_ATTEMPT_LIMIT
      ) {
        socket.end(
          "HTTP/1.1 429 Too Many Requests\r\nRetry-After: 60\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 24\r\n\r\nPUBLIC_LINK_RATE_LIMITED",
        );
        return;
      }
      socket.end(
        "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 24\r\n\r\nPUBLIC_LINK_UNAUTHORIZED",
      );
      return;
    }
    const upstream = proxyUpgradeRequest({
      req,
      socket,
      head,
      route: classification.route,
      logger,
      publicAuth,
    });
    if (classification.publicAlias) routeStore.trackUpgrade(classification.entry, socket, upstream);
  };
}

export interface ServiceProxySubsystem {
  listRoutes(): ServiceProxyRouteEntry[];
  registerWorkspaceService(input: RegisterWorkspaceServiceInput): ServiceProxyRouteEntry;
  registerRoute(entry: ServiceProxyRouteEntry): void;
  removeWorkspaceService(params: { workspaceId: string; scriptName: string }): void;
  removeServiceRoutesByHostnames(hostnames: string[]): void;
  replaceWorkspaceBranchRoutes(params: { workspaceId: string; newBranch: string | null }): boolean;
  getHealthCheckTargets(): ServiceProxyHealthTarget[];
  getWorkspaceHealthTargets(workspaceId: string): ServiceProxyHealthTarget[];
  getHealthTargetForHostname(hostname: string): ServiceProxyHealthTarget | null;
  projectUrls(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyUrlProjection;
  projectWorkspaceService(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyScriptProjection;
  projectWorkspaceServiceState(input: {
    workspaceId: string;
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyWorkspaceScriptProjection;
  middleware(): RequestHandler;
  ownsUpgradeHost(host: string | undefined): boolean;
  upgradeHandler(options: {
    passthroughUnknown: boolean;
    publicOnly?: boolean;
  }): (req: IncomingMessage, socket: net.Socket, head: Buffer) => void;
  startStandalone(options: {
    listenTarget: ServiceProxyListenTarget;
  }): Promise<ServiceProxyListenTarget>;
  stopStandalone(): Promise<void>;
}

export function createServiceProxySubsystem({
  logger,
  publicBaseUrl,
  publicLinks,
  localAliasPolicy = "allow",
  trustProxy = "loopback",
}: {
  logger: Logger;
  publicBaseUrl?: string | null;
  publicLinks?: PublicLinkAccess;
  /**
   * The daemon listener allows local previews and relies on the non-loopback peer check and the
   * proxy-header refusal. The dedicated service listener either grant-gates local aliases (when a
   * store exists) or denies them outright (when no grant could exist).
   */
  localAliasPolicy?: LocalAliasPolicy;
  /** Express trust-proxy setting for the dedicated listener's resolved client address. */
  trustProxy?: boolean | string | string[];
}): ServiceProxySubsystem {
  return new NodeServiceProxySubsystem(
    logger,
    publicBaseUrl ?? null,
    publicLinks,
    localAliasPolicy,
    trustProxy,
  );
}

class NodeServiceProxySubsystem implements ServiceProxySubsystem {
  private readonly routes: ServiceProxyRouteRegistry;
  private readonly hasPublicLinks: boolean;
  private readonly publicLinkAttempts = createPublicLinkWindowCounter(
    PUBLIC_LINK_ATTEMPT_WINDOW_MS,
  );
  private standaloneServer: ReturnType<typeof createHTTPServer> | null = null;
  private standaloneListenTarget: ServiceProxyListenTarget | null = null;

  constructor(
    private readonly logger: Logger,
    publicBaseUrl: string | null,
    publicLinks: PublicLinkAccess | undefined,
    private readonly localAliasPolicy: LocalAliasPolicy,
    private readonly trustProxy: boolean | string | string[],
  ) {
    this.routes = new ServiceProxyRouteRegistry(publicBaseUrl, publicLinks);
    this.hasPublicLinks = Boolean(publicLinks);
  }

  registerWorkspaceService(input: RegisterWorkspaceServiceInput): ServiceProxyRouteEntry {
    return this.routes.registerWorkspaceService(input);
  }

  registerRoute(entry: ServiceProxyRouteEntry): void {
    this.routes.registerRoute(entry);
  }

  listRoutes(): ServiceProxyRouteEntry[] {
    return this.routes.listRoutes();
  }

  removeWorkspaceService(params: { workspaceId: string; scriptName: string }): void {
    this.routes.removeRouteForWorkspaceScript(params);
  }

  removeServiceRoutesByHostnames(hostnames: string[]): void {
    this.routes.removeServiceRoutesByHostnames(hostnames);
  }

  replaceWorkspaceBranchRoutes(params: { workspaceId: string; newBranch: string | null }): boolean {
    return this.routes.replaceWorkspaceBranchRoutes(params);
  }

  getHealthCheckTargets(): ServiceProxyHealthTarget[] {
    return this.routes.getHealthCheckTargets();
  }

  getWorkspaceHealthTargets(workspaceId: string): ServiceProxyHealthTarget[] {
    return this.routes.getWorkspaceHealthTargets(workspaceId);
  }

  getHealthTargetForHostname(hostname: string): ServiceProxyHealthTarget | null {
    return this.routes.getHealthTargetForHostname(hostname);
  }

  projectUrls(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyUrlProjection {
    return this.routes.projectUrls(input);
  }

  projectWorkspaceService(input: {
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyScriptProjection {
    return this.routes.projectWorkspaceService(input);
  }

  projectWorkspaceServiceState(input: {
    workspaceId: string;
    projectSlug: string;
    branchName: string | null;
    scriptName: string;
    daemonPort: number | null | undefined;
    publicBaseUrl?: string | null;
  }): ServiceProxyWorkspaceScriptProjection {
    return this.routes.projectWorkspaceServiceState(input);
  }

  middleware(): RequestHandler {
    return createScriptProxyMiddleware({
      routeStore: this.routes,
      logger: this.logger,
      publicLinkAttempts: this.publicLinkAttempts,
      localAliasesRequireGrant: this.localAliasPolicy === "grant",
      localAliasesDenied: this.localAliasPolicy === "deny",
    });
  }

  ownsUpgradeHost(host: string | undefined): boolean {
    return this.routes.classifyHost(host).type !== "daemon";
  }

  upgradeHandler(options: {
    passthroughUnknown: boolean;
    publicOnly?: boolean;
  }): (req: IncomingMessage, socket: net.Socket, head: Buffer) => void {
    // Pass passthroughUnknown explicitly: the factory defaults it to true, the
    // subsystem requires callers to choose.
    return createScriptProxyUpgradeHandler({
      routeStore: this.routes,
      logger: this.logger,
      passthroughUnknown: options.passthroughUnknown,
      publicLinkAttempts: this.publicLinkAttempts,
      localAliasesRequireGrant: options.publicOnly
        ? this.hasPublicLinks
        : this.localAliasPolicy === "grant",
      localAliasesDenied: options.publicOnly
        ? !this.hasPublicLinks
        : this.localAliasPolicy === "deny",
      publicOnly: options.publicOnly === true,
    });
  }

  async startStandalone(options: {
    listenTarget: ServiceProxyListenTarget;
  }): Promise<ServiceProxyListenTarget> {
    if (this.standaloneServer) {
      return this.standaloneListenTarget ?? options.listenTarget;
    }
    const app = express();
    app.set("trust proxy", this.trustProxy ?? "loopback");
    // This listener is the documented public/proxy entry: no daemon routes, and every
    // `.localhost` alias needs a grant.
    app.use(
      createScriptProxyMiddleware({
        routeStore: this.routes,
        logger: this.logger,
        publicLinkAttempts: this.publicLinkAttempts,
        localAliasesRequireGrant: this.hasPublicLinks,
        localAliasesDenied: !this.hasPublicLinks,
        publicOnly: true,
      }),
    );
    app.use((_req, res) => {
      res.status(404).send("404 Not Found");
    });
    const server = createHTTPServer(app);
    server.on("upgrade", this.upgradeHandler({ passthroughUnknown: false, publicOnly: true }));
    this.standaloneServer = server;
    try {
      await listen(server, options.listenTarget);
      this.standaloneListenTarget = resolveBoundListenTarget(options.listenTarget, server);
      return this.standaloneListenTarget;
    } catch (error) {
      this.standaloneServer = null;
      this.standaloneListenTarget = null;
      throw error;
    }
  }

  async stopStandalone(): Promise<void> {
    const server = this.standaloneServer;
    const listenTarget = this.standaloneListenTarget;
    this.standaloneServer = null;
    this.standaloneListenTarget = null;
    if (!server) {
      return;
    }
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    if (listenTarget?.type === "socket" && existsSync(listenTarget.path)) {
      unlinkSync(listenTarget.path);
    }
  }
}

function listen(
  server: ReturnType<typeof createHTTPServer>,
  listenTarget: ServiceProxyListenTarget,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    if (listenTarget.type === "tcp") {
      server.listen(listenTarget.port, listenTarget.host);
    } else {
      if (listenTarget.type === "socket" && existsSync(listenTarget.path)) {
        unlinkSync(listenTarget.path);
      }
      server.listen(listenTarget.path);
    }
  });
}

function resolveBoundListenTarget(
  listenTarget: ServiceProxyListenTarget,
  httpServer: ReturnType<typeof createHTTPServer>,
): ServiceProxyListenTarget {
  if (listenTarget.type !== "tcp") {
    return listenTarget;
  }
  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("HTTP server did not expose a TCP address after listening");
  }
  return { type: "tcp", host: listenTarget.host, port: address.port };
}

export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Failed to get assigned port"));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
    server.on("error", reject);
  });
}
