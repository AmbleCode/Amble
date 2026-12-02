import { createHash } from "node:crypto";
import {
  CONNECTED_BUILD_LIMITS,
  ConnectedBuildManifestSchema,
  type ConnectedBuildDiagnosticCode,
  type ConnectedBuildManifest,
} from "@getpaseo/protocol/connected-build";

export class ConnectedBuildError extends Error {
  constructor(
    readonly code: ConnectedBuildDiagnosticCode,
    readonly conflicts?: string[],
  ) {
    super(code);
    this.name = "ConnectedBuildError";
  }
}
export function fail(code: ConnectedBuildDiagnosticCode): never {
  throw new ConnectedBuildError(code);
}
export function hash(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const excluded = new Set([
  ".git",
  ".hg",
  ".svn",
  ".amble",
  ".lyre",
  ".paseo",
  ".originai",
  ".ssh",
  ".aws",
  ".azure",
  ".config",
  ".cache",
  "node_modules",
  "pods",
  "deriveddata",
  ".gradle",
  ".cxx",
  ".dart_tool",
  ".expo",
  ".next",
  ".venv",
  "venv",
  "dist",
  "build",
  "coverage",
  "logs",
  ".npmrc",
  ".yarnrc",
  ".pypirc",
  ".netrc",
  ".gitconfig",
  ".ds_store",
]);
const privateName =
  /(?:secret|credential|password|private[-_.]?key)|^(?:\.env(?:\.|$)|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.|$))|\.(?:pem|key|p12|p8|pfx|jks|keystore|mobileprovision|sqlite3?|db|dump|bak|log)$/iu;
const privateLocal = new Set([
  ".ssh",
  ".aws",
  ".azure",
  ".config",
  ".npmrc",
  ".yarnrc",
  ".pypirc",
  ".netrc",
  ".gitconfig",
]);
export function excludedPath(value: string): boolean {
  return (
    generatedLocalPath(value) ||
    value.split("/").some((part) => excluded.has(part.toLowerCase()) || privateName.test(part))
  );
}
function generatedLocalPath(value: string): boolean {
  return (
    /^(?:\.flutter-plugins(?:-dependencies)?|android\/local\.properties|ios\/\.symlinks(?:\/|$)|ios\/Flutter\/(?:ephemeral(?:\/|$)|Generated\.xcconfig|flutter_export_environment\.sh))$/iu.test(
      value,
    ) || /^ios\/(?:\.symlinks|Flutter\/ephemeral)\//iu.test(value)
  );
}
export function exclusionKind(
  value: string,
  directory: boolean,
): "localPaths" | "privatePaths" | "blockedSourcePaths" | null {
  const last = value.split("/").at(-1)!;
  if (generatedLocalPath(value)) return "localPaths";
  if (privateLocal.has(last.toLowerCase())) return "privatePaths";
  if (excluded.has(last.toLowerCase())) return "localPaths";
  if (!privateName.test(last)) return null;
  if (
    directory ||
    /\.(?:dart|swift|kt|java|[cm]?[jt]sx?|[ch]|cpp|hpp|m|mm|gradle|kts|pbxproj|xcconfig|xcscheme)$/iu.test(
      last,
    )
  )
    return "blockedSourcePaths";
  return "privatePaths";
}
export function portablePath(value: string): string {
  if (
    !value ||
    Buffer.byteLength(value) > CONNECTED_BUILD_LIMITS.pathBytes ||
    /[\\:*?"<>|\p{Cc}\p{Cf}]/u.test(value)
  )
    fail("CONNECTED_BUILD_UNSAFE_PATH");
  const parts = value.split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        part.trim() !== part ||
        /[. ]$/u.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part),
    )
  )
    fail("CONNECTED_BUILD_UNSAFE_PATH");
  if (excludedPath(value)) fail("CONNECTED_BUILD_PRIVATE_FILE");
  return value;
}
export function checkContent(bytes: Uint8Array): void {
  if (bytes.byteLength > CONNECTED_BUILD_LIMITS.fileBytes) fail("CONNECTED_BUILD_LIMIT");
  const text = Buffer.from(bytes).toString("utf8");
  if (
    /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:ghp_|github_pat_|glpat-|xox[baprs]-)[A-Za-z0-9_-]{12,}|\b(?:sk_(?:live|test)_|sk-proj-|AIza)[A-Za-z0-9_-]{16,}|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|\b(?:access[_ -]?token|api[_ -]?key|client[_ -]?secret|refresh[_ -]?token|password)\s*[:=]\s*["']?[A-Za-z0-9+/=_\-.]{16,}|\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^/\s:@]+:[^@\s]+@/iu.test(
      text,
    )
  )
    fail("CONNECTED_BUILD_PRIVATE_FILE");
}
export function checkedManifest(input: unknown): ConnectedBuildManifest {
  const parsed = ConnectedBuildManifestSchema.safeParse(input);
  if (!parsed.success) fail("CONNECTED_BUILD_INVALID");
  const manifest = parsed.data;
  let total = 0;
  const aliases = new Set<string>();
  let previous = "";
  for (const file of manifest.files) {
    portablePath(file.path);
    const alias = file.path.normalize("NFC").toLowerCase();
    if (aliases.has(alias) || (previous && previous >= file.path)) fail("CONNECTED_BUILD_INVALID");
    aliases.add(alias);
    previous = file.path;
    total += file.bytes;
  }
  for (const alias of aliases) {
    const parts = alias.split("/");
    if (parts.slice(0, -1).some((_, index) => aliases.has(parts.slice(0, index + 1).join("/"))))
      fail("CONNECTED_BUILD_INVALID");
  }
  if (total !== manifest.totalBytes || total > CONNECTED_BUILD_LIMITS.totalBytes)
    fail("CONNECTED_BUILD_LIMIT");
  return manifest;
}
export function manifestDigest(manifest: ConnectedBuildManifest): string {
  return hash(
    JSON.stringify({
      version: 1,
      source: manifest.source,
      target: manifest.target,
      files: manifest.files.map(({ path, sha256, bytes, mode }) => ({ path, sha256, bytes, mode })),
      totalBytes: manifest.totalBytes,
    }),
  );
}
