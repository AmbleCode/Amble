import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { open, readdir, realpath } from "node:fs/promises";
import { writePrivateFileAtomicSync } from "../../../private-files.js";

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function geminiAccountError(): Error {
  return new Error(
    "GEMINI_ACCOUNT_CONTINUATION_UNAVAILABLE: Restore this conversation's original Gemini account and retry.",
  );
}
export function geminiHome(env: NodeJS.ProcessEnv): string {
  return path.resolve(env.GEMINI_CLI_HOME?.trim() || homedir());
}
export function geminiHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}
/** Only the documented native executable/package and ACP invocation opt in. */
export function isGeminiCommand(command: readonly string[] | undefined): boolean {
  if (!command) return false;
  const executable = path.basename(command[0] ?? "").replace(/\.(?:exe|cmd)$/i, "");
  if (executable === "gemini") return command.length === 2 && command[1] === "--acp";
  return (
    executable === "npx" &&
    command.length === 4 &&
    command[1] === "-y" &&
    /^@google\/gemini-cli(?:@\d+\.\d+\.\d+)?$/.test(command[2]!) &&
    command[3] === "--acp"
  );
}
const ALTERNATE_AUTH = [
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "GOOGLE_GENAI_USE_VERTEXAI",
  "GOOGLE_GENAI_USE_GCA",
  "GOOGLE_GEMINI_BASE_URL",
] as const;
export function geminiAccountEnv(home: string): Record<string, string> {
  return { ...Object.fromEntries(ALTERNATE_AUTH.map((name) => [name, ""])), GEMINI_CLI_HOME: home };
}
export function geminiCliIdentity(env: NodeJS.ProcessEnv) {
  if (ALTERNATE_AUTH.some((name) => env[name]?.trim())) return undefined;
  return { cliAccountSource: "gemini" as const, cliAccountKey: geminiHomeKey(geminiHome(env)) };
}
function inside(root: string, filename: string): boolean {
  const relative = path.relative(root, filename);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
async function readNativeFile(filename: string, limit?: number): Promise<string> {
  const file = await open(filename, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw geminiAccountError();
    if (limit === undefined) return await file.readFile("utf8");
    if (stat.size > limit) throw geminiAccountError();
    const buffer = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const read = await file.read(buffer, offset, buffer.length - offset, null);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
    }
    if (offset > limit) throw geminiAccountError();
    return buffer.subarray(0, offset).toString("utf8");
  } finally {
    await file.close();
  }
}
async function projectChats(home: string, cwd: string): Promise<string> {
  const canonicalHome = await realpath(home);
  const storage = await realpath(path.join(home, ".gemini"));
  if (!inside(canonicalHome, storage)) throw geminiAccountError();
  const normalize = (value: string) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const project = await realpath(cwd);
  let identifier = createHash("sha256").update(cwd).digest("hex");
  const registryPath = path.join(storage, "projects.json");
  const canonicalRegistry = await realpath(registryPath).catch(() => null);
  if (canonicalRegistry) {
    if (!inside(storage, canonicalRegistry)) throw geminiAccountError();
    const registry = JSON.parse(await readNativeFile(canonicalRegistry, 256 * 1024)) as {
      projects?: Record<string, string>;
    };
    const key = Object.keys(registry.projects ?? {}).find(
      (value) => normalize(value) === normalize(cwd) || normalize(value) === normalize(project),
    );
    const mapped = key && registry.projects?.[key];
    if (mapped) identifier = mapped;
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}$/.test(identifier) || identifier.includes(".."))
    throw geminiAccountError();
  const chats = await realpath(path.join(storage, "tmp", identifier, "chats"));
  if (!inside(storage, chats)) throw geminiAccountError();
  return chats;
}
interface NativeHistory {
  filename: string;
  rows: Record<string, unknown>[];
  jsonl: boolean;
}
async function nativeHistory(home: string, sessionId: string, cwd: string): Promise<NativeHistory> {
  if (!UUID.test(sessionId)) throw geminiAccountError();
  const chats = await projectChats(home, cwd);
  const files = await readdir(chats);
  if (files.length > 4096) throw geminiAccountError();
  const candidates = files.filter(
    (name) =>
      /^session-[a-zA-Z0-9T:-]+\.(?:json|jsonl)$/.test(name) &&
      name.endsWith(`-${sessionId.slice(0, 8)}${path.extname(name)}`),
  );
  const hashes = new Set(
    [cwd, await realpath(cwd)].map((value) => createHash("sha256").update(value).digest("hex")),
  );
  const matches: NativeHistory[] = [];
  for (const name of candidates) {
    const filename = await realpath(path.join(chats, name));
    if (!inside(chats, filename)) throw geminiAccountError();
    const raw = await readNativeFile(filename);
    const jsonl = name.endsWith(".jsonl");
    const rows = (
      jsonl
        ? raw
            .trimEnd()
            .split("\n")
            .map((line) => JSON.parse(line))
        : [JSON.parse(raw)]
    ) as Record<string, unknown>[];
    if (rows[0]?.sessionId === sessionId && hashes.has(String(rows[0].projectHash)))
      matches.push({ filename, rows, jsonl });
  }
  if (matches.length !== 1) throw geminiAccountError();
  return matches[0]!;
}
/** Host-known roots only; registry lookup never copies registry or authentication data. */
export async function transferGeminiHistory(input: {
  knownHomes: readonly string[];
  sourceKey: string;
  sourceId: string;
  selectedHome: string;
  targetId: string;
  cwd: string;
}): Promise<void> {
  try {
    const sourceHome = input.knownHomes.find((home) => geminiHomeKey(home) === input.sourceKey);
    if (!sourceHome || !UUID.test(input.targetId) || input.targetId === input.sourceId)
      throw geminiAccountError();
    const source = await nativeHistory(sourceHome, input.sourceId, input.cwd);
    // The native adapter just created this target. Refuse any target with messages.
    const target = await nativeHistory(input.selectedHome, input.targetId, input.cwd);
    if (
      target.rows.some((row) => row.id) ||
      (Array.isArray(target.rows[0]?.messages) && target.rows[0].messages.length)
    )
      throw geminiAccountError();
    const rows = source.rows.map((row) => {
      if (row.sessionId) return { ...row, sessionId: input.targetId };
      const update = row.$set as Record<string, unknown> | undefined;
      return update?.sessionId ? { ...row, $set: { ...update, sessionId: input.targetId } } : row;
    });
    let outputRows = rows;
    if (!source.jsonl && target.jsonl) {
      const { messages, ...metadata } = rows[0]!;
      if (!Array.isArray(messages)) throw geminiAccountError();
      outputRows = [metadata, ...messages];
    } else if (source.jsonl && !target.jsonl) throw geminiAccountError();
    const content = target.jsonl
      ? outputRows.map((row) => JSON.stringify(row)).join("\n") + "\n"
      : JSON.stringify(outputRows[0]) + "\n";
    writePrivateFileAtomicSync(target.filename, content);
  } catch {
    throw geminiAccountError();
  }
}
