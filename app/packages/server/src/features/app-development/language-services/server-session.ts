import { once } from "node:events";
import { pathToFileURL } from "node:url";
import type { LspConnection } from "./lsp-client.js";

const START_TIMEOUT_MS = 20_000;
export const REQUEST_TIMEOUT_MS = 10_000;
const DIAGNOSTIC_WAIT_MS = 6_000;
const DIAGNOSTIC_SETTLE_MS = 300;
const MAX_OPEN_DOCUMENTS = 16;

interface OpenDocument {
  version: number;
  text: string;
  diagnostics: unknown[];
  /** Counts publishes, so a caller can tell an answer to its own edit from an older one. */
  published: number;
  waiters: Set<() => void>;
}

/** One running language server for one folder. */
export async function startServerSession(connection: LspConnection, root: string) {
  const documents = new Map<string, OpenDocument>();
  connection.onNotification((method, params) => {
    if (method !== "textDocument/publishDiagnostics") return;
    const { uri, diagnostics } = params as { uri?: string; diagnostics?: unknown[] };
    const document = uri ? documents.get(normalizeUri(uri)) : undefined;
    if (!document) return;
    document.diagnostics = Array.isArray(diagnostics) ? diagnostics : [];
    document.published += 1;
    for (const waiter of document.waiters) waiter();
  });

  const rootUri = pathToFileURL(root).href;
  await connection.request(
    "initialize",
    {
      processId: process.pid,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: "workspace" }],
      // typescript-language-server otherwise downloads type packages for JavaScript projects.
      initializationOptions: { disableAutomaticTypingAcquisition: true },
      capabilities: {
        general: { positionEncodings: ["utf-16"] },
        textDocument: {
          completion: { completionItem: { snippetSupport: false } },
          hover: { contentFormat: ["plaintext", "markdown"] },
          definition: { linkSupport: true },
          publishDiagnostics: {},
        },
        workspace: { configuration: true, workspaceFolders: true },
      },
    },
    START_TIMEOUT_MS,
  );
  connection.notify("initialized", {});

  return {
    /** Opens or updates a document and returns its URI. */
    sync(file: string, languageId: string, text: string): string {
      const uri = pathToFileURL(file).href;
      const key = normalizeUri(uri);
      const open = documents.get(key);
      if (!open) {
        documents.set(key, {
          version: 1,
          text,
          diagnostics: [],
          published: 0,
          waiters: new Set(),
        });
        connection.notify("textDocument/didOpen", {
          textDocument: { uri, languageId, version: 1, text },
        });
        evict(key);
      } else {
        // Re-insert so eviction drops the file used longest ago.
        documents.delete(key);
        documents.set(key, open);
        if (open.text !== text) {
          open.version += 1;
          open.text = text;
          // What was published described the previous text.
          open.diagnostics = [];
          open.published = 0;
          connection.notify("textDocument/didChange", {
            textDocument: { uri, version: open.version },
            contentChanges: [{ text }],
          });
        }
      }
      return uri;
    },
    async diagnostics(uri: string): Promise<unknown[]> {
      const document = documents.get(normalizeUri(uri));
      if (!document) return [];
      await quietAfterPublish(document, connection);
      return document.diagnostics;
    },
    request: (method: string, params: unknown) =>
      connection.request(method, params, REQUEST_TIMEOUT_MS),
    onClose: (listener: () => void) => connection.onClose(listener),
    close: () => connection.close(),
  };

  function evict(keep: string): void {
    for (const key of documents.keys()) {
      if (documents.size <= MAX_OPEN_DOCUMENTS) return;
      if (key === keep) continue;
      documents.delete(key);
      connection.notify("textDocument/didClose", { textDocument: { uri: key } });
    }
  }
}

/** Servers often publish syntax results first and type results shortly after. */
async function quietAfterPublish(document: OpenDocument, connection: LspConnection): Promise<void> {
  // Aborting twice is a no-op, so the publish, the time limit and a stopped server may all end it.
  const quiet = new AbortController();
  const finish = () => quiet.abort();
  const ended = once(quiet.signal, "abort");
  let settle: ReturnType<typeof setTimeout> | null = null;
  const waiter = () => {
    if (settle) clearTimeout(settle);
    settle = setTimeout(finish, DIAGNOSTIC_SETTLE_MS);
  };
  const limit = setTimeout(finish, DIAGNOSTIC_WAIT_MS);
  document.waiters.add(waiter);
  const unsubscribe = connection.onClose(finish);
  if (document.published > 0) waiter();
  if (!quiet.signal.aborted) await ended;
  clearTimeout(limit);
  if (settle) clearTimeout(settle);
  document.waiters.delete(waiter);
  unsubscribe();
}

/** Servers may re-encode a URI they were given, notably the Windows drive colon. */
function normalizeUri(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    return /^file:\/\/\/[a-z]:/i.test(decoded) ? decoded.toLowerCase() : decoded;
  } catch {
    return uri;
  }
}

export type ServerSession = Awaited<ReturnType<typeof startServerSession>>;
