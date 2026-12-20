import {
  BOT_IMPORT_MAX_BYTES,
  BotImportPackageSchema,
  type BotImportDraft,
  type BotImportResult,
} from "@getpaseo/protocol/bot-import";

export type BotImportErrorCode =
  | "BOT_IMPORT_DENIED"
  | "BOT_IMPORT_INVALID"
  | "BOT_IMPORT_LIMIT"
  | "BOT_IMPORT_UNAVAILABLE";

export class BotImportError extends Error {
  constructor(readonly code: BotImportErrorCode) {
    super(code);
    this.name = "BotImportError";
  }
}

/**
 * Best effort, by filename only. The package is inert text and preview writes nothing, so this
 * names the obvious credential files instead of claiming a content scan.
 */
const CREDENTIAL_NAME =
  /(^|[\\/._-])(?:\.?env(?:\.[^\\/]*)?|id_(?:rsa|dsa|ecdsa|ed25519)|credentials?|secrets?|passwords?|passwd|tokens?|api[-_]?keys?|private[-_]?keys?|auth)([\\/._-]|$)/iu;
const CREDENTIAL_EXTENSION = /\.(?:pem|key|p12|pfx|jks|keystore|kdbx|asc|ppk)$/iu;
// Directories and files that profile distributions also exclude. Matched as path segments so
// `notes.md` and `environment.md` are not caught by accident.
const CREDENTIAL_SEGMENT =
  /(^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.azure|mcp-tokens|vault|proxy|browser-profiles)([\\/]|$)/iu;
const CREDENTIAL_BASENAME =
  /(^|[\\/])(?:auth\.json|\.npmrc|\.op\.env|\.envrc|honcho\.json|mem0\.json|teams_pipeline_store\.json)([\\/]|$)/iu;

export function looksLikeCredentialFile(name: string): boolean {
  return (
    CREDENTIAL_NAME.test(name) ||
    CREDENTIAL_EXTENSION.test(name) ||
    CREDENTIAL_SEGMENT.test(name) ||
    CREDENTIAL_BASENAME.test(name)
  );
}

type BotImportPackage = ReturnType<typeof BotImportPackageSchema.parse>;

function draftConnections(pkg: BotImportPackage) {
  const rows =
    pkg.schema === "amble.bot-package/2" ? pkg.toolSettings?.connections : pkg.connections;
  return (rows ?? []).map((connection) => ({
    provider: connection.provider,
    name: connection.name ?? null,
  }));
}

function draftShareFields(pkg: BotImportPackage) {
  if (pkg.schema !== "amble.bot-package/2") return {};
  return {
    ...(pkg.team ? { team: pkg.team } : {}),
    ...(pkg.memory ? { memory: pkg.memory } : {}),
    ...(pkg.toolSettings ? { toolSettings: pkg.toolSettings } : {}),
    ...(pkg.bot.look ? { look: pkg.bot.look } : {}),
  };
}

/**
 * ADR-0319 preview. Parses bounded JSON text into a draft that is paused, with every schedule
 * disabled, every skill pending review and credential-looking filenames excluded. It creates no
 * Bot, schedule, skill or connection; each of those stays with its existing owner.
 */
export class BotsImportService {
  preview(json: string): BotImportResult {
    if (Buffer.byteLength(json, "utf8") > BOT_IMPORT_MAX_BYTES)
      throw new BotImportError("BOT_IMPORT_LIMIT");
    let raw: unknown;
    try {
      raw = JSON.parse(json);
    } catch {
      throw new BotImportError("BOT_IMPORT_INVALID");
    }
    const parsed = BotImportPackageSchema.safeParse(raw);
    if (!parsed.success) throw new BotImportError("BOT_IMPORT_INVALID");
    const pkg = parsed.data;
    const v1 = pkg.schema === "amble.bot-package/1" ? pkg : null;
    const schedules =
      pkg.schema === "amble.bot-package/2" ? (pkg.schedules ?? []) : (v1?.schedules ?? []);
    const draft: BotImportDraft = {
      name: pkg.bot.name,
      instructions: pkg.bot.instructions ?? "",
      schedules: schedules.map((schedule) => ({
        name: schedule.name,
        cron: schedule.cron,
        timezone: schedule.timezone ?? null,
        enabled: false,
      })),
      skills: (pkg.skills ?? [])
        .filter((skill) => !looksLikeCredentialFile(skill.name))
        .map((skill) => ({ name: skill.name, status: "pending_review" })),
      connections: draftConnections(pkg),
      files: [],
      excluded: [],
      ...(pkg.bot.look ? { look: pkg.bot.look } : {}),
      ...draftShareFields(pkg),
    };
    for (const skill of pkg.skills ?? [])
      if (looksLikeCredentialFile(skill.name))
        draft.excluded.push({ name: skill.name, reason: "credential_looking_filename" });
    for (const file of v1?.files ?? []) {
      if (looksLikeCredentialFile(file.path))
        draft.excluded.push({ name: file.path, reason: "credential_looking_filename" });
      else draft.files.push(file.path);
    }
    return { type: "draft", draft };
  }
}
