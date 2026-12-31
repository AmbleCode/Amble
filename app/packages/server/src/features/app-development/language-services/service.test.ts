import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { LanguageServiceRequest } from "@getpaseo/protocol/language-services";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { createApprovalStore } from "./approvals.js";
import { createLanguageServices, type LanguageServices } from "./service.js";

/** A real process speaking LSP, so framing, spawning and shutdown are the production ones. */
const FAKE_SERVER = `
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
fs.writeFileSync(process.env.FAKE_STARTED, process.env.GOPROXY || "");
let buffer = Buffer.alloc(0);
const docs = new Map();
function send(message) {
  const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }));
  process.stdout.write("Content-Length: " + body.length + "\\r\\n\\r\\n");
  process.stdout.write(body);
}
function publish(uri) {
  send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: [
    { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
      severity: 2, message: "text is " + docs.get(uri), source: "fake" } ] } });
}
function handle({ id, method, params }) {
  if (method === "initialize") {
    send({ id: 900, method: "workspace/configuration", params: { items: [{}] } });
    send({ id, result: { capabilities: {} } });
  } else if (method === "textDocument/didOpen") {
    docs.set(params.textDocument.uri, params.textDocument.text); publish(params.textDocument.uri);
  } else if (method === "textDocument/didChange") {
    docs.set(params.textDocument.uri, params.contentChanges[0].text); publish(params.textDocument.uri);
  } else if (method === "textDocument/completion") {
    send({ id, result: { items: [{ label: "alpha", kind: 3 }, { label: "beta" }] } });
  } else if (method === "textDocument/hover") {
    send({ id, result: { contents: { kind: "markdown", value: "\`\`\`ts\\nconst a: 1\\n\`\`\`" } } });
  } else if (method === "textDocument/definition") {
    const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } };
    send({ id, result: [
      { uri: params.textDocument.uri, range },
      { uri: pathToFileURL(process.execPath).href, range } ] });
  }
}
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const at = buffer.indexOf("\\r\\n\\r\\n");
    if (at < 0) return;
    const length = Number(/(\\d+)/.exec(buffer.subarray(0, at).toString())[1]);
    if (buffer.length < at + 4 + length) return;
    const message = JSON.parse(buffer.subarray(at + 4, at + 4 + length).toString());
    buffer = buffer.subarray(at + 4 + length);
    if (message.method) handle(message);
  }
});
`;

let home: string;
let root: string;
let shim: string;
let started: string;
let services: LanguageServices;
let untrusted = false;
let installed = true;

beforeEach(async () => {
  untrusted = false;
  installed = true;
  home = await createTempDir("amble-lsp-", { cleanup: "manual" });
  root = path.join(home, "project");
  await mkdir(root);
  await writeFile(path.join(root, "a.py"), "a = 1\n");
  await writeFile(path.join(root, "a.ts"), "const a = 1;\n");
  started = path.join(home, "started");
  const script = path.join(home, "fake.cjs");
  await writeFile(script, FAKE_SERVER);
  shim = path.join(home, process.platform === "win32" ? "server.cmd" : "server.sh");
  await writeFile(
    shim,
    process.platform === "win32"
      ? `@echo off\r\nset FAKE_STARTED=${started}\r\n"${process.execPath}" "${script}"\r\n`
      : `#!/bin/sh\nFAKE_STARTED='${started}' exec '${process.execPath}' '${script}'\n`,
  );
  await chmod(shim, 0o755);
  services = createLanguageServices({
    approvals: createApprovalStore(path.join(home, "language-services.json")),
    findOnPath: async (name) =>
      installed && (name === "pylsp" || name === "typescript-language-server") ? shim : null,
  });
});

afterEach(async () => {
  services.dispose();
  await removeTempDir(home);
});

function ask(action: LanguageServiceRequest["action"], rest: Partial<LanguageServiceRequest> = {}) {
  return services.handle(
    {
      type: "workspace.language.request",
      requestId: "1",
      cwd: root,
      path: "a.py",
      action,
      ...rest,
    },
    { clientKey: "c", untrusted: async () => untrusted, authorized: () => true },
  );
}

const ran = () =>
  readFile(started, "utf8").then(
    () => true,
    () => false,
  );

describe("language services", () => {
  test("runs nothing until the shown program is allowed", async () => {
    await expect(ask("status")).resolves.toEqual({
      state: "ask",
      server: { name: "pylsp", executable: shim, source: "computer" },
    });
    const early = await ask("completion", {
      position: { line: 0, character: 0 },
      document: { version: 1, content: "a" },
    });
    expect(early.state).toBe("ask");
    await expect(ask("allow", { executable: "something-else" })).resolves.toMatchObject({
      state: "ask",
    });
    expect(await ran()).toBe(false);
  });

  test("answers from an allowed server and keeps outside locations back", async () => {
    await expect(ask("allow", { executable: shim })).resolves.toMatchObject({ state: "ready" });
    const document = { version: 1, content: "al" };
    const position = { line: 0, character: 2 };
    const completion = await ask("completion", { position, document });
    expect(completion.completions).toEqual([{ label: "alpha", kind: "function" }]);
    // The server is told not to fetch anything.
    expect(await readFile(started, "utf8")).toBe("off");
    expect((await ask("hover", { position, document: { version: 1 } })).hover).toBe("const a: 1");
    const definition = await ask("definition", { position, document: { version: 1 } });
    expect(definition.locations).toEqual([
      { path: "a.py", line: 0, character: 0, preview: "a = 1" },
    ]);
    expect(definition.outside).toBe(1);
    const changed = await ask("diagnostics", {
      document: { version: 2, change: { baseVersion: 1, from: 2, to: 2, insert: "pha" } },
    });
    expect(changed.diagnostics).toEqual([
      expect.objectContaining({ severity: "warning", message: "text is alpha" }),
    ]);
  }, 30_000);

  test("asks for the whole file when it does not hold the base of a splice", async () => {
    const result = await ask("diagnostics", {
      document: { version: 5, change: { baseVersion: 4, from: 0, to: 0, insert: "x" } },
    });
    expect(result).toEqual({ state: "content_needed" });
  });

  test("remembers the choice per folder and forgets it on request", async () => {
    await ask("allow", { executable: shim });
    expect((await ask("status")).state).toBe("ready");
    expect((await ask("forget")).state).toBe("ask");
    expect((await ask("status")).state).toBe("ask");
  });

  test("never starts a server for a folder from an untrusted source", async () => {
    await ask("allow", { executable: shim });
    untrusted = true;
    expect((await ask("status")).state).toBe("blocked");
    expect((await ask("allow", { executable: shim })).state).toBe("blocked");
  });

  test("gives TypeScript syntax and same-file definitions without a server", async () => {
    installed = false;
    const missing = await ask("diagnostics", {
      path: "a.ts",
      document: { version: 1, content: "const = ;" },
    });
    expect(missing).toMatchObject({
      state: "missing",
      basic: true,
      lookedFor: ["typescript-language-server"],
    });
    expect(missing.diagnostics!.length).toBeGreaterThan(0);
    const definition = await ask("definition", {
      path: "a.ts",
      position: { line: 1, character: 0 },
      document: { version: 2, content: "const value = 1;\nvalue;" },
    });
    expect(definition.locations).toEqual([
      { path: "a.ts", line: 0, character: 6, preview: "const value = 1;" },
    ]);
  });

  test("leaves files outside the folder and unknown types alone", async () => {
    await writeFile(path.join(home, "outside.py"), "");
    expect((await ask("status", { path: "../outside.py" })).state).toBe("unsupported");
    expect((await ask("status", { path: "notes.txt" })).state).toBe("unsupported");
  });
});
