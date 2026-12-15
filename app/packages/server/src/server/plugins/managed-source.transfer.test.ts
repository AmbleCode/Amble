import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { runGitCommand } from "../../utils/run-git-command.js";
import { ManagedPluginSources } from "./managed-source.js";

// A real Git clone and checkout from `git http-backend`, with the file download paced or cut off.
const STALL_SECONDS = 2;
const CHUNK = 25_000;
let root: string;
let server: Server;
let remote: string;
let commit: string;
let mode: "slow" | "stall";
let slowMs: number;

function backend(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url!, "http://localhost");
  const header = (name: string) => String(request.headers[name] ?? "");
  const git = spawn("git", ["http-backend"], {
    env: {
      ...process.env,
      GIT_PROJECT_ROOT: root,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: request.method!,
      CONTENT_TYPE: header("content-type"),
      HTTP_CONTENT_ENCODING: header("content-encoding"),
      HTTP_GIT_PROTOCOL: header("git-protocol"),
    },
  });
  request.pipe(git.stdin);
  const output: Buffer[] = [];
  git.stdout.on("data", (chunk: Buffer) => output.push(chunk));
  git.on("close", () => void send(response, Buffer.concat(output)));
}

async function send(response: ServerResponse, output: Buffer): Promise<void> {
  const split = output.indexOf("\r\n\r\n");
  for (const line of output.subarray(0, split).toString().split("\r\n")) {
    const [name, ...value] = line.split(": ");
    if (name === "Status") response.statusCode = Number.parseInt(value.join(), 10);
    else response.setHeader(name!, value.join(": "));
  }
  const body = output.subarray(split + 4);
  // Only the response carrying the large file is paced; the listing requests are small.
  if (body.length < 100_000) return void response.end(body);
  const started = Date.now();
  for (let at = 0; at < body.length; at += CHUNK) {
    if (mode === "stall" && at > 0) return;
    response.write(body.subarray(at, at + CHUNK));
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  slowMs = Date.now() - started;
  response.end();
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "plugin-transfer-"));
  const repository = path.join(root, "plugin");
  const git = async (...args: string[]) =>
    (await runGitCommand(args, { cwd: repository })).stdout.trim();
  await runGitCommand(["init", "-q", "-b", "main", repository], { cwd: root });
  await writeFile(path.join(repository, "amble-plugin.json"), JSON.stringify({ id: "large" }));
  await writeFile(path.join(repository, "editor.bin"), randomBytes(250_000));
  await git("config", "uploadpack.allowFilter", "true");
  await git("config", "uploadpack.allowAnySHA1InWant", "true");
  await git("add", "-A");
  await git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "one");
  commit = await git("rev-parse", "HEAD");
  server = createServer(backend);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  remote = `http://127.0.0.1:${(server.address() as AddressInfo).port}/plugin/.git`;
  slowMs = 0;
});

afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await rm(root, { recursive: true, force: true });
});

const install = () =>
  new ManagedPluginSources(
    path.join(root, "home"),
    {},
    { stallSeconds: STALL_SECONDS, timeoutMs: 60_000 },
  ).prepareInstall({ source: remote, ref: commit });

test("a slow download that keeps moving outlasts the stall window", async () => {
  mode = "slow";
  await expect(install()).resolves.toMatchObject({ defaultId: "large" });
  expect(slowMs).toBeGreaterThan(STALL_SECONDS * 2000);
}, 60_000);

test("a download that stops is given up well before the overall limit", async () => {
  mode = "stall";
  await expect(install()).rejects.toThrow(/too slow/iu);
}, 40_000);
