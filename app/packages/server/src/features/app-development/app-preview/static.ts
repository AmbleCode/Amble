import { createServer, type ServerResponse } from "node:http";
import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { isPathInsideRoot } from "../../../utils/path.js";
import { PROJECT_CONFIG_FILE_NAMES } from "../../knowledge-and-memory/project-config-files/index.js";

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
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};
const PRIVATE_NAMES = new Set([
  "package.json",
  "package-lock.json",
  ...PROJECT_CONFIG_FILE_NAMES,
  "node_modules",
]);

function isPrivateSegment(segment: string) {
  return segment.startsWith(".") || PRIVATE_NAMES.has(segment.toLowerCase());
}

function deny(response: ServerResponse, status = 404) {
  response.writeHead(status, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
  response.end("PREVIEW_STATIC_UNAVAILABLE");
}

async function serveFile(
  root: string,
  requestPath: string,
  head: boolean,
  response: ServerResponse,
) {
  const pathname = decodeURIComponent(requestPath.split("?")[0]!);
  const segments = pathname.split("/").filter(Boolean);
  if (
    !pathname.startsWith("/") ||
    /[\\:]/.test(pathname) ||
    pathname.includes("\0") ||
    segments.some(isPrivateSegment)
  ) {
    deny(response);
    return;
  }
  if (!segments.length || pathname.endsWith("/")) segments.push("index.html");
  const candidate = await realpath(path.join(root, ...segments));
  const mime = MIME[path.extname(candidate).toLowerCase()];
  if (
    !isPathInsideRoot(root, candidate) ||
    path.relative(root, candidate).split(path.sep).some(isPrivateSegment) ||
    !mime
  ) {
    deny(response);
    return;
  }
  const handle = await open(candidate, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 64 * 1024 * 1024) {
      deny(response);
      return;
    }
    response.writeHead(200, {
      "Content-Type": mime,
      "Content-Length": info.size,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (head) response.end();
    else await pipeline(handle.createReadStream({ autoClose: false }), response);
  } finally {
    await handle.close();
  }
}

/** A service payload only. The workspace's ordinary terminal owns this process and disposal. */
export async function startStaticPreview(directory: string, port: number) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("PREVIEW_CONFIG_INVALID: Invalid static preview port.");
  const root = await realpath(directory);
  if (!(await stat(root)).isDirectory())
    throw new Error("PREVIEW_CONFIG_INVALID: Static preview requires a directory.");
  const server = createServer((request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      deny(response, 405);
      return;
    }
    void serveFile(root, request.url ?? "/", request.method === "HEAD", response).catch(() => {
      if (response.headersSent) response.destroy();
      else deny(response);
    });
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.maxConnections = 64;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return server;
}
