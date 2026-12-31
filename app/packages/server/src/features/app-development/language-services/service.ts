import { realpath } from "node:fs/promises";
import path from "node:path";
import {
  LANGUAGE_DOCUMENT_MAX_CHARS,
  type LanguageServiceRequest,
  type LanguageServiceResult,
} from "@getpaseo/protocol/language-services";
import { spawnProcess } from "../../../utils/spawn.js";
import { terminateWithTreeKill } from "../../../utils/tree-kill.js";
import type { ApprovalStore } from "./approvals.js";
import { basicResult, wordAt } from "./basic.js";
import { languageForPath, OFFLINE_ENV } from "./catalog.js";
import { discoverServers, isInside, type FindOnPath, type FoundServer } from "./discovery.js";
import { connectLanguageServer } from "./lsp-client.js";
import * as results from "./results.js";
import { startServerSession, type ServerSession } from "./server-session.js";

const IDLE_STOP_MS = 5 * 60_000;
const MAX_SERVERS = 4;
const MAX_BUFFERS = 24;
const CONTROL_ACTIONS: ReadonlySet<string> = new Set(["status", "allow", "forget"]);

export interface LanguageServiceContext {
  /** Separates the unsaved buffers of different connections. */
  clientKey: string;
  /** The folder came from a source whose code must not run on its own. */
  untrusted(root: string): Promise<boolean>;
  /** The request is still permitted; checked again after slow steps. */
  authorized(): boolean;
}

export interface LanguageServicesOptions {
  approvals: ApprovalStore;
  findOnPath?: FindOnPath;
  start?: (server: FoundServer, root: string) => Promise<ServerSession>;
}

async function startProcess(server: FoundServer, root: string): Promise<ServerSession> {
  const child = spawnProcess(server.executable, [...server.args], {
    cwd: root,
    envOverlay: OFFLINE_ENV,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const connection = connectLanguageServer(child, () => {
    void terminateWithTreeKill(child, { gracefulTimeoutMs: 2_000, forceTimeoutMs: 2_000 });
  });
  try {
    return await startServerSession(connection, root);
  } catch (error) {
    connection.close();
    throw error;
  }
}

interface Running {
  session: Promise<ServerSession>;
  idle: ReturnType<typeof setTimeout> | null;
  lastUsed: number;
  /** Requests on one server run in turn, so each sees the buffer it synced. */
  queue: Promise<unknown>;
}

export function createLanguageServices(options: LanguageServicesOptions) {
  const { approvals, findOnPath, start = startProcess } = options;
  const running = new Map<string, Running>();
  const buffers = new Map<string, { version: number; content: string }>();
  let disposed = false;
  let uses = 0;

  function stop(key: string): void {
    const entry = running.get(key);
    if (!entry) return;
    running.delete(key);
    if (entry.idle) clearTimeout(entry.idle);
    void entry.session.then(
      (session) => session.close(),
      () => undefined,
    );
  }

  function serverFor(root: string, server: FoundServer): [string, Running] {
    const key = JSON.stringify([root, server.executable]);
    let entry = running.get(key);
    if (!entry) {
      if (running.size >= MAX_SERVERS) {
        const [oldest] = [...running].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0]!;
        stop(oldest);
      }
      const session = start(server, root);
      entry = { session, idle: null, lastUsed: 0, queue: Promise.resolve() };
      running.set(key, entry);
      const forget = () => {
        if (running.get(key)?.session === session) stop(key);
      };
      void session.then((started) => started.onClose(forget), forget);
    }
    if (entry.idle) clearTimeout(entry.idle);
    entry.idle = setTimeout(() => stop(key), IDLE_STOP_MS);
    entry.idle.unref?.();
    entry.lastUsed = ++uses;
    return [key, entry];
  }

  /** The buffer the client is editing, rebuilt from a splice when that is all it sent. */
  function buffer(key: string, document: LanguageServiceRequest["document"]): string | null {
    if (!document) return null;
    const held = buffers.get(key);
    let content = document.content;
    const change = document.change;
    if (content === undefined && change && held?.version === change.baseVersion) {
      if (change.from <= change.to && change.to <= held.content.length)
        content =
          held.content.slice(0, change.from) + change.insert + held.content.slice(change.to);
    } else if (content === undefined && !change && held?.version === document.version) {
      content = held.content;
    }
    if (content === undefined || content.length > LANGUAGE_DOCUMENT_MAX_CHARS) return null;
    buffers.delete(key);
    buffers.set(key, { version: document.version, content });
    if (buffers.size > MAX_BUFFERS) buffers.delete(buffers.keys().next().value!);
    return content;
  }

  async function query(
    request: LanguageServiceRequest,
    server: FoundServer,
    file: { root: string; absolute: string; relative: string; languageId: string },
    content: string,
  ): Promise<LanguageServiceResult> {
    const [, entry] = serverFor(file.root, server);
    const described = describe(server);
    const run = entry.queue.then(async (): Promise<LanguageServiceResult> => {
      const session = await entry.session;
      const uri = session.sync(file.absolute, file.languageId, content);
      const ready = { state: "ready", server: described };
      if (request.action === "diagnostics")
        return { ...ready, diagnostics: results.diagnostics(await session.diagnostics(uri)) };
      const position = request.position!;
      const params = { textDocument: { uri }, position };
      if (request.action === "completion") {
        const line = content.split(/\r\n|\n|\r/)[position.line] ?? "";
        const typed = wordAt(line.slice(0, position.character), position.character) ?? "";
        const response = await session.request("textDocument/completion", params);
        return { ...ready, completions: results.completions(response, position, typed) };
      }
      if (request.action === "hover") {
        const response = await session.request("textDocument/hover", params);
        return { ...ready, hover: results.hoverText(response) };
      }
      const response = await session.request(
        `textDocument/${request.action}`,
        request.action === "references"
          ? { ...params, context: { includeDeclaration: true } }
          : params,
      );
      return { ...ready, ...(await results.locations(response, file.root)) };
    });
    entry.queue = run.catch(() => undefined);
    return run;
  }

  async function forgetApprovals(root: string, found: readonly FoundServer[]): Promise<void> {
    const executables = found.map((server) => server.executable);
    await approvals.forget(root, executables);
    for (const executable of executables) stop(JSON.stringify([root, executable]));
  }

  /** Records the approval only for the program the person was shown. */
  async function allow(root: string, found: readonly FoundServer[], executable?: string) {
    const shown = found.find((server) => server.executable === executable);
    if (shown) await approvals.allow(root, shown.executable);
    return shown;
  }

  async function handle(
    request: LanguageServiceRequest,
    context: LanguageServiceContext,
  ): Promise<LanguageServiceResult> {
    const file = disposed ? null : await openedFile(request);
    if (!file) return { state: disposed ? "error" : "unsupported" };
    const { root, relative, language } = file;

    const found = await discoverServers(root, language.language, findOnPath);
    const allowed = await approvals.allowedFor(root);
    const untrusted = await context.untrusted(root);
    if (!context.authorized()) return { state: "error" };

    let server = untrusted ? undefined : found.find((s) => allowed.has(s.executable));
    if (CONTROL_ACTIONS.has(request.action)) {
      if (request.action === "forget") {
        await forgetApprovals(root, found);
        server = undefined;
      } else if (request.action === "allow") {
        server = untrusted ? undefined : await allow(root, found, request.executable);
      }
      return server
        ? { state: "ready", server: describe(server) }
        : status(found, untrusted, language);
    }

    const needsPosition = request.action !== "diagnostics";
    if (needsPosition && !request.position) return { state: "error" };
    const content = buffer(JSON.stringify([context.clientKey, root, relative]), request.document);
    if (content === null) return { state: "content_needed" };
    if (!server) return withoutServer(request, status(found, untrusted, language), file, content);
    try {
      return await query(request, server, file, content);
    } catch {
      return { state: "error", server: describe(server) };
    }
  }

  return {
    handle,
    dispose(): void {
      disposed = true;
      buffers.clear();
      for (const key of running.keys()) stop(key);
    },
  };
}

/** The requested file, when it is a supported one inside the folder. */
async function openedFile(request: LanguageServiceRequest) {
  const language = languageForPath(request.path);
  if (!language) return null;
  try {
    const root = await realpath(request.cwd);
    const absolute = await realpath(path.resolve(root, request.path));
    if (!isInside(root, absolute)) return null;
    const relative = path.relative(root, absolute).split(path.sep).join("/");
    return { root, absolute, relative, language, languageId: language.languageId };
  } catch {
    return null;
  }
}

/** TypeScript and JavaScript still get the built-in basics while no server answers. */
async function withoutServer(
  request: LanguageServiceRequest,
  answer: LanguageServiceResult,
  file: { relative: string },
  content: string,
): Promise<LanguageServiceResult> {
  const { action, position } = request;
  if (!answer.basic || (action !== "diagnostics" && action !== "definition")) return answer;
  try {
    const basic = await basicResult(action, { path: file.relative, content }, position);
    return { ...answer, ...basic };
  } catch {
    return answer;
  }
}

function describe(server: FoundServer) {
  return { name: server.name, executable: server.executable, source: server.source };
}

/** What to tell someone when no allowed server is answering. */
function status(
  found: readonly FoundServer[],
  untrusted: boolean,
  language: NonNullable<ReturnType<typeof languageForPath>>,
): LanguageServiceResult {
  const basic = language.language.id === "typescript" ? { basic: true } : {};
  if (untrusted) return { state: "blocked", ...basic };
  if (found[0]) return { state: "ask", server: describe(found[0]), ...basic };
  return { state: "missing", lookedFor: language.language.servers.map((s) => s.name), ...basic };
}

export type LanguageServices = ReturnType<typeof createLanguageServices>;
