import { createHash } from "node:crypto";
import { z } from "zod";
import { SelectedConfigurationDraftSchema } from "@getpaseo/protocol/configuration-preflight";

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const ConfigurationSnapshotSchema = SelectedConfigurationDraftSchema.extend({
  missingCompanions: z.number().int().min(0).max(1024).default(0),
});
export type ConfigurationSnapshot = z.infer<typeof ConfigurationSnapshotSchema>;
export type PreflightFindingCode =
  | "EXECUTABLE_COMPANION"
  | "INSTALL_SCRIPT"
  | "COMMAND"
  | "BROAD_PERMISSION"
  | "KNOWN_SECRET"
  | "DUPLICATE_HOOK"
  | "CONFLICTING_HOOK"
  | "PROVENANCE_CHANGED"
  | "SCAN_INCOMPLETE";
export interface PreflightFinding {
  code: PreflightFindingCode;
  severity: "information" | "review" | "risk";
  /** Ordinal in the exact selected inventory; no raw source, command or secret is returned. */
  file: number | null;
}
export interface ConfigurationPreflightResult {
  version: 1;
  status: "complete" | "incomplete" | "unavailable";
  diagnostic: "CONFIGURATION_PREFLIGHT_INVALID" | "CONFIGURATION_PREFLIGHT_INCOMPLETE" | null;
  binding: string | null;
  sourceDigest: string | null;
  findings: PreflightFinding[];
  filesScanned: number;
  bytesScanned: number;
  staticOnly: true;
  executionAuthorized: false;
}
const SECRET =
  /(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:api[_-]?key|access[_-]?token|password|secret)["']?\s*[=:]\s*["']?(?!\$\{|\*{3}|<redacted>|REDACTED)[A-Za-z0-9_+/-]{12,})/i;

/** Pure read-only static analysis of the exact selected inventory. Never opens or executes a file. */
export function scanSelectedConfiguration(raw: unknown): ConfigurationPreflightResult {
  const parsed = ConfigurationSnapshotSchema.safeParse(raw);
  const unavailable = (): ConfigurationPreflightResult => ({
    version: 1,
    status: "unavailable",
    diagnostic: "CONFIGURATION_PREFLIGHT_INVALID",
    binding: null,
    sourceDigest: null,
    findings: [],
    filesScanned: 0,
    bytesScanned: 0,
    staticOnly: true,
    executionAuthorized: false,
  });
  if (!parsed.success) return unavailable();
  const snapshot = parsed.data;
  const bytes = snapshot.files.reduce((total, file) => total + Buffer.byteLength(file.content), 0);
  if (
    bytes > 256 * 1024 ||
    snapshot.files.some((file) => Buffer.byteLength(file.content) > 65_536) ||
    new Set(snapshot.files.map((file) => file.path.toLowerCase())).size !== snapshot.files.length
  )
    return unavailable();
  const sourceDigest = digest(snapshot.source);
  const binding = digest({ ...snapshot, previous: undefined });
  const findings: PreflightFinding[] = [];
  const add = (
    code: PreflightFindingCode,
    file: number | null,
    severity: PreflightFinding["severity"] = "review",
  ) => {
    if (!findings.some((row) => row.code === code && row.file === file))
      findings.push({ code, file, severity });
  };
  let complete =
    snapshot.inventoryComplete && snapshot.missingCompanions === 0 && snapshot.files.length > 0;
  const hooks = new Map<string, string>();
  const hook = (event: string, matcher: string, body: unknown, file: number) => {
    const key = digest([event, matcher]);
    const commandDigest = digest(body);
    if (hooks.has(key))
      add(hooks.get(key) === commandDigest ? "DUPLICATE_HOOK" : "CONFLICTING_HOOK", file);
    else hooks.set(key, commandDigest);
  };
  const visitHooks = (child: unknown, file: number) => {
    if (child && typeof child === "object" && !Array.isArray(child)) {
      for (const [event, registrations] of Object.entries(child)) {
        if (!Array.isArray(registrations)) {
          complete = false;
          continue;
        }
        for (const entry of registrations) {
          if (!entry || typeof entry !== "object") {
            complete = false;
            continue;
          }
          const registration = entry as Record<string, unknown>;
          hook(
            event,
            typeof registration.matcher === "string" ? registration.matcher : "",
            registration.hooks ?? registration.command ?? registration,
            file,
          );
        }
      }
    }
  };
  const visit = (value: unknown, file: number, depth = 0) => {
    if (depth > 12) {
      complete = false;
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((row) => visit(row, file, depth + 1));
      return;
    }
    if (!value || typeof value !== "object") return;
    const data = value as Record<string, unknown>;
    if (
      typeof data.command === "string" ||
      typeof data.executable === "string" ||
      typeof data.prepare === "string"
    )
      add("COMMAND", file);
    for (const [key, child] of Object.entries(data)) visitProperty(key, child, file, depth);
  };
  const visitProperty = (key: string, child: unknown, file: number, depth: number) => {
    if (/^(?:preinstall|install|postinstall|prepare)$/.test(key) && typeof child === "string")
      add("INSTALL_SCRIPT", file, "risk");
    if (
      /^(?:permissions?|allow|allowedTools|capabilities|dangerouslySkipPermissions|bypassPermissions)$/i.test(
        key,
      ) &&
      /(?:\*|all|bypass|full.access|true|shell|filesystem|exec)/i.test(JSON.stringify(child))
    )
      add("BROAD_PERMISSION", file, "risk");
    if (key === "hooks") visitHooks(child, file);
    visit(child, file, depth + 1);
  };

  snapshot.files.forEach((file, index) => {
    if (
      [...file.content].some((character) => {
        const code = character.charCodeAt(0);
        return code === 127 || (code < 32 && code !== 9 && code !== 10 && code !== 13);
      })
    )
      complete = false;
    if (SECRET.test(file.content) || SECRET.test(file.path)) add("KNOWN_SECRET", index, "risk");
    if (/\.(?:[cm]?js|tsx?|sh|bash|zsh|ps1|cmd|bat|exe|dll|dylib|so|py|rb)$/i.test(file.path))
      add("EXECUTABLE_COMPANION", index);
    if (
      /\b(?:curl|wget)\b[^\n]*\|\s*(?:sh|bash|pwsh)|\b(?:npm|pnpm|yarn|pip)\s+(?:install|add)\b/i.test(
        file.content,
      )
    )
      add("INSTALL_SCRIPT", index, "risk");
    if (/\.json$/i.test(file.path)) {
      try {
        visit(JSON.parse(file.content), index);
      } catch {
        complete = false;
      }
    } else if (/\.(?:ya?ml|toml)$/i.test(file.path)) {
      // These formats are not parsed; a lexical hint cannot establish full hook/permission coverage.
      complete = false;
      if (/\bcommand\s*[:=]/i.test(file.content)) add("COMMAND", index);
      if (/\b(?:permissions?|allow|capabilities)\b[^\n]*\*/i.test(file.content))
        add("BROAD_PERMISSION", index, "risk");
    }
  });
  if (
    snapshot.previous &&
    (snapshot.previous.sourceDigest !== sourceDigest ||
      snapshot.previous.version !== snapshot.version ||
      snapshot.previous.binding !== binding)
  )
    add("PROVENANCE_CHANGED", null, "risk");
  if (!complete) add("SCAN_INCOMPLETE", null);
  return {
    version: 1,
    status: complete ? "complete" : "incomplete",
    diagnostic: complete ? null : "CONFIGURATION_PREFLIGHT_INCOMPLETE",
    binding,
    sourceDigest,
    findings,
    filesScanned: snapshot.files.length,
    bytesScanned: bytes,
    staticOnly: true,
    executionAuthorized: false,
  };
}

export function assertPreflightCurrent(
  result: ConfigurationPreflightResult,
  current: unknown,
): void {
  const next = scanSelectedConfiguration(current);
  if (!result.binding || !next.binding || next.binding !== result.binding)
    throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
}

export interface ConfigurationPreflightAccess {
  authorize(): Promise<boolean>;
}
export interface ConfigurationPreflightPorts {
  /** Existing exact-preview owner performs its own selected-package/grant/revision checks. */
  readSelected(
    access: ConfigurationPreflightAccess,
    selection: { kind: ConfigurationSnapshot["kind"]; id: string },
  ): Promise<unknown>;
}
export class ConfigurationPreflightService {
  constructor(private readonly ports: ConfigurationPreflightPorts) {}
  async inspect(
    access: ConfigurationPreflightAccess,
    selection: { kind: ConfigurationSnapshot["kind"]; id: string },
  ) {
    if (!(await access.authorize())) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
    if (
      !selection ||
      !["setup-import", "plugin", "mcp", "skill"].includes(selection.kind) ||
      typeof selection.id !== "string" ||
      !selection.id ||
      selection.id.length > 200
    )
      throw new Error("CONFIGURATION_PREFLIGHT_INVALID");
    let raw: unknown;
    try {
      raw = await this.ports.readSelected(access, selection);
    } catch {
      throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
    }
    if (!(await access.authorize())) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
    return scanSelectedConfiguration(raw);
  }
}
