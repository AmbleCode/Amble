import {
  createServer,
  request,
  type Server,
  type ServerResponse,
  type IncomingMessage,
} from "node:http";
import { createServer as createPortServer } from "node:net";
import { open } from "node:fs/promises";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import { resolveExplorerFilePath } from "../../../server/file-explorer/service.js";
import { PACKAGE_FILE, publicFile, releaseDirectory } from "./artifacts.js";
import { startCommand, stopCommand } from "./process.js";
import { LocalPublishError, LOCAL_PUBLISH_CODES } from "./errors.js";
import type { LocalPublishLimits, OwnedRuntime, StoredRelease } from "./types.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
};
function deny(response: ServerResponse, status = 404): void {
  response.writeHead(status, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
  response.end("LOCAL_PUBLISH_OUTPUT_DENIED");
}
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
async function closeHttp(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
function requestPath(req: IncomingMessage): string | null {
  try {
    const pathname = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    if (
      !pathname.startsWith("/") ||
      /[\\:]/.test(pathname) ||
      pathname.includes("\0") ||
      pathname.split("/").some((segment) => segment === ".." || segment === ".")
    )
      return null;
    return pathname;
  } catch {
    return null;
  }
}
function serveFilesInfo(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  release: StoredRelease,
): void {
  if (pathname !== "/" && pathname !== "/index.html") {
    deny(res);
    return;
  }
  const files = release.files.filter((file) => file.fileId);
  const body = `<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(release.config.name)}</title><body><h1>${escapeHtml(release.config.name)}</h1><p>Build artifacts. Download access must be enabled by the app owner.</p><ul>${files.map((file) => `<li>${escapeHtml(file.name)} (${file.size} bytes)</li>`).join("")}</ul></body></html>`;
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'none'; frame-ancestors *",
  });
  res.end(req.method === "HEAD" ? undefined : body);
}
async function serveAsset(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  release: StoredRelease,
  directory: string,
): Promise<void> {
  let name = pathname.slice(1);
  if (!name || pathname.endsWith("/")) name += "index.html";
  if (!publicFile(name) || PACKAGE_FILE.test(name)) {
    deny(res);
    return;
  }
  let file = release.files.find((entry) => entry.name === name);
  if (
    !file &&
    release.config.mode === "static" &&
    release.config.spaFallback &&
    req.headers.accept?.includes("text/html") &&
    !path.extname(name)
  )
    file = release.files.find((entry) => entry.name === "index.html");
  if (!file) {
    deny(res);
    return;
  }
  const mime = MIME[path.extname(file.name).toLowerCase()];
  if (!mime) {
    deny(res);
    return;
  }
  const filename = await resolveExplorerFilePath({ root: directory, relativePath: file.name });
  const handle = await open(filename, "r");
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size !== file.size || before.mtimeMs !== file.modifiedAt) {
      deny(res);
      return;
    }
    const etag = `"${file.sha256}"`;
    const cache =
      /(?:^|[.-])[a-f0-9]{8,}(?:[.-]|$)/i.test(path.basename(file.name)) &&
      !file.name.endsWith(".html")
        ? "public, max-age=31536000, immutable"
        : "no-cache";
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag, "Cache-Control": cache });
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": mime,
      "Content-Length": file.size,
      ETag: etag,
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else await pipeline(handle.createReadStream({ autoClose: false }), res);
  } finally {
    await handle.close();
  }
}
async function staticRequest(
  req: IncomingMessage,
  res: ServerResponse,
  release: StoredRelease,
  directory: string,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    deny(res, 405);
    return;
  }
  const pathname = requestPath(req);
  if (pathname === null) {
    deny(res);
    return;
  }
  if (release.mode === "files") serveFilesInfo(req, res, pathname, release);
  else await serveAsset(req, res, pathname, release, directory);
}
async function serveStatic(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  limits: LocalPublishLimits,
  exited: () => void,
): Promise<OwnedRuntime> {
  const directory = releaseDirectory(root, workspaceId, release.releaseId);
  let closed = false;
  const server = createServer((req, res) => {
    void staticRequest(req, res, release, directory).catch(() => {
      if (res.headersSent) res.destroy();
      else deny(res);
    });
  });
  server.requestTimeout = limits.httpTimeoutMs;
  server.headersTimeout = limits.httpTimeoutMs;
  server.maxConnections = limits.httpConnections;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  server.on("error", () => {
    if (!closed) exited();
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    await closeHttp(server);
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.START_FAILED);
  }
  return {
    port: address.port,
    runtimeId: randomUUID(),
    releaseId: release.releaseId,
    alive: () => !closed && server.listening,
    close: async () => {
      if (!closed) {
        closed = true;
        await closeHttp(server);
      }
    },
  };
}
async function unusedPort(): Promise<number> {
  const server = createPortServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.START_FAILED);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}
async function serveProduction(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  limits: LocalPublishLimits,
  exited: () => void,
): Promise<OwnedRuntime> {
  if (release.config.mode !== "server" || !release.config.startCommand)
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.INVALID_CONFIG);
  const port = await unusedPort();
  const command = {
    ...release.config.startCommand,
    args: release.config.startCommand.args.map((arg) => {
      if (arg === "{{port}}") return String(port);
      if (arg === "{{host}}") return "127.0.0.1";
      return arg;
    }),
  };
  let child: ChildProcess;
  try {
    child = startCommand(command, releaseDirectory(root, workspaceId, release.releaseId), {
      PORT: String(port),
      AMBLE_PORT: String(port),
      HOST: "127.0.0.1",
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
    });
  } catch {
    throw new LocalPublishError(LOCAL_PUBLISH_CODES.START_FAILED);
  }
  let closed = false;
  let failed = false;
  let output = 0;
  const died = () => {
    failed = true;
    if (!closed) exited();
  };
  child.once("exit", died);
  child.once("error", died);
  const consume = (data: Buffer) => {
    output += data.length;
    if (output > limits.commandOutputBytes) {
      died();
      void stopCommand(child, limits).catch(() => {});
    }
  };
  child.stdout?.on("data", consume);
  child.stderr?.on("data", consume);
  return {
    port,
    runtimeId: randomUUID(),
    releaseId: release.releaseId,
    alive: () => !closed && !failed && child.exitCode === null && child.signalCode === null,
    close: async () => {
      if (!closed) {
        closed = true;
        await stopCommand(child, limits);
      }
    },
  };
}
function probe(
  port: number,
  healthPath: string,
  timeout: number,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      req.destroy();
      // The settled guard makes completion idempotent across response/error/abort.
      // eslint-disable-next-line promise/no-multiple-resolved
      resolve(ok);
    };
    const req = request({ host: "127.0.0.1", port, method: "GET", path: healthPath, agent: false });
    const abort = () => done(false);
    const timer = setTimeout(() => done(false), timeout);
    req.once("error", () => done(false));
    req.once("response", (response) => {
      response.destroy();
      done((response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300);
    });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) done(false);
    else req.end();
  });
}
export async function startReleaseRuntime(
  root: string,
  workspaceId: string,
  release: StoredRelease,
  limits: LocalPublishLimits,
  signal: AbortSignal,
  exited: () => void,
): Promise<OwnedRuntime> {
  const runtime =
    release.mode === "server"
      ? await serveProduction(root, workspaceId, release, limits, exited)
      : await serveStatic(root, workspaceId, release, limits, exited);
  const deadline = Date.now() + limits.readinessTimeoutMs;
  try {
    while (!signal.aborted && runtime.alive() && Date.now() < deadline) {
      if (
        (await probe(
          runtime.port,
          release.config.mode === "server" ? (release.config.healthPath ?? "/") : "/",
          limits.probeTimeoutMs,
          signal,
        )) &&
        runtime.alive()
      )
        return runtime;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 50);
        timer.unref?.();
      });
    }
    throw new LocalPublishError(
      signal.aborted ? LOCAL_PUBLISH_CODES.BUILD_CANCELED : LOCAL_PUBLISH_CODES.HEALTH_FAILED,
    );
  } catch (error) {
    await runtime.close();
    throw error;
  }
}
