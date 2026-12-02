import { FORGE_DEFINITIONS, getForgeDefinitionOrNeutral } from "@getpaseo/protocol/forge-manifest";
import { normalizeHost, parseGitRemoteLocation } from "@getpaseo/protocol/git-remote";
import type { ForgeReferencePath } from "@/git/client-forge-module";
import { forgeFromRemoteUrl } from "@/git/forge";
import { parseForgeRef, type ForgeRef } from "@/git/forge-refs";
import { CLIENT_FORGE_LOGIC_MODULES, getClientForgeLogicModule } from "@/git/forges";
import type {
  AgentIntakeReference,
  AgentIntakeReferenceKind,
  AgentIntakeSourceParse,
  AgentIntakeUnavailable,
} from "./types";

const WEB_URL_PATTERN = /https?:\/\/[^\s<>"'`)\]]+/giu;
const TRAILING_SENTENCE_PUNCTUATION = /[.,;:!]+$/u;

export interface AgentIntakeParseInput {
  /** Pasted text or team message body. */
  text: string;
  /** The workspace origin remote, used to anchor references to its repository. */
  remoteUrl?: string | null;
  /** Label of the message's originating device/teammate, when known. */
  label?: string | null;
  /** An explicit linked reference from a surface that already parsed one. */
  reference?: { kind: AgentIntakeReferenceKind; number: number } | null;
  /** Explicit forge id for an explicit reference on a self-hosted host. */
  forge?: string | null;
}

/**
 * Resolve intake input into a forge reference or a plain message source.
 *
 * Route syntax comes entirely from the app forge registry
 * (`CLIENT_FORGE_LOGIC_MODULES`), so adding a forge's `urlGrammar.referencePaths`
 * makes intake work without a central forge switch. Unsupported providers and
 * links belonging to another repository are reported explicitly instead of
 * silently producing a wrong reference.
 */
export function parseAgentIntakeSource(input: AgentIntakeParseInput): AgentIntakeSourceParse {
  const text = (input.text ?? "").trim();
  const remoteUrl = input.remoteUrl ?? null;
  const remote = remoteUrl ? parseGitRemoteLocation(remoteUrl) : null;
  const label = input.label?.trim() ? input.label.trim() : null;

  if (input.reference) {
    return parseExplicitReference(input.reference, {
      text,
      remoteUrl,
      remote,
      forge: input.forge ?? null,
    });
  }

  if (!text) {
    return unavailable("invalid_source", "Add a link or message to create a task from.");
  }

  for (const rawUrl of extractWebUrls(text)) {
    const ref = parseForgeRef(rawUrl, remoteUrl);
    if (!ref) {
      continue;
    }
    const reference = buildReference(rawUrl, ref, remoteUrl, remote?.path);
    if (reference) {
      return { status: "ok", source: { kind: "forge", reference, text } };
    }
  }

  const unmatched = classifyUnmatchedReference(text, remoteUrl, remote);
  if (unmatched) {
    return unmatched;
  }

  return { status: "ok", source: { kind: "message", text, label } };
}

function parseExplicitReference(
  reference: { kind: AgentIntakeReferenceKind; number: number },
  context: {
    text: string;
    remoteUrl: string | null;
    remote: ReturnType<typeof parseGitRemoteLocation>;
    forge: string | null;
  },
): AgentIntakeSourceParse {
  const { text, remoteUrl, remote, forge } = context;
  if (!remote) {
    return unavailable(
      "no_remote",
      "Choose a workspace with a git remote before linking a reference.",
    );
  }
  const resolvedForge = forge ?? forgeFromRemoteUrl(remoteUrl);
  if (!resolvedForge || !getClientForgeLogicModule(resolvedForge)) {
    return unavailable(
      "unsupported_provider",
      `${remote.host} is not a forge this app can resolve references from.`,
      remote.host,
    );
  }
  const url = buildReferenceUrl(
    resolvedForge,
    remote.host,
    remote.path,
    reference.kind,
    reference.number,
  );
  if (!url) {
    return unavailable(
      "unsupported_provider",
      `${getForgeDefinitionOrNeutral(resolvedForge).displayName} does not support this reference kind.`,
      remote.host,
    );
  }
  return {
    status: "ok",
    source: {
      kind: "forge",
      reference: {
        kind: reference.kind,
        forge: resolvedForge,
        host: remote.host,
        projectPath: remote.path,
        number: reference.number,
        url,
      },
      text,
    },
  };
}

function buildReference(
  rawUrl: string,
  ref: ForgeRef,
  remoteUrl: string | null,
  repoPath: string | undefined,
): AgentIntakeReference | null {
  const host = hostnameFromUrl(rawUrl);
  const forge =
    (host ? forgeIdForCloudHost(host) : null) ??
    forgeFromRemoteUrl(remoteUrl) ??
    inferForgeForUrl(rawUrl, repoPath);
  if (!forge || !getClientForgeLogicModule(forge)) {
    return null;
  }
  return {
    kind: ref.kind,
    forge,
    host: host ?? "",
    projectPath: repoPath ?? "",
    number: ref.number,
    url: rawUrl,
  };
}

/**
 * A pasted reference that did not match the current repository. Known forge
 * hosts are foreign repositories; reference-shaped links on an unknown host are
 * an unsupported provider, and the caller is told which.
 */
function classifyUnmatchedReference(
  text: string,
  remoteUrl: string | null,
  remote: ReturnType<typeof parseGitRemoteLocation>,
): AgentIntakeUnavailable | null {
  for (const rawUrl of extractWebUrls(text)) {
    const parsed = parseWebUrl(rawUrl);
    if (!parsed) {
      continue;
    }
    const pathname = decodePathname(parsed.pathname);
    if (!pathname || !looksLikeReferencePath(pathname)) {
      continue;
    }
    const host = normalizeHost(parsed.hostname);
    const cloudForge = forgeIdForCloudHost(host);
    if (cloudForge && getClientForgeLogicModule(cloudForge)) {
      return unavailable(
        "foreign_repository",
        `That link is a ${getForgeDefinitionOrNeutral(cloudForge).displayName} reference for another repository. Open that repository's workspace to link it.`,
        host,
      );
    }
    return unavailable(
      "unsupported_provider",
      `${host} is not a forge this app can resolve references from.`,
      host,
    );
  }
  // A reference-shaped link against an unsupported remote is still an
  // unsupported provider even when the remote host itself is unknown.
  if (remote && forgeFromRemoteUrl(remoteUrl) === null) {
    return unavailable(
      "unsupported_provider",
      `${remote.host} is not a forge this app can resolve references from.`,
      remote.host,
    );
  }
  return null;
}

function extractWebUrls(text: string): string[] {
  return [...text.matchAll(WEB_URL_PATTERN)].map((match) => match[0]);
}

function parseWebUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.replace(TRAILING_SENTENCE_PUNCTUATION, ""));
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}

function hostnameFromUrl(raw: string): string | null {
  return parseWebUrl(raw)?.hostname ?? null;
}

function decodePathname(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

/**
 * A conservative "this looks like a repository reference" check: at least three
 * path segments whose last is a positive number (e.g. `owner/repo/pull/1`,
 * `group/subgroup/repo/-/merge_requests/2`). Plain documentation links do not
 * qualify, so they stay ordinary message text.
 */
function looksLikeReferencePath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 3) {
    return false;
  }
  return /^\d+$/u.test(segments[segments.length - 1] ?? "");
}

function forgeIdForCloudHost(host: string): string | null {
  const normalized = normalizeHost(host);
  for (const definition of FORGE_DEFINITIONS) {
    if (definition.cloudHosts?.some((cloudHost) => normalizeHost(cloudHost) === normalized)) {
      return definition.id;
    }
  }
  return null;
}

/** Best-effort forge id for a self-hosted reference URL, from registered route infixes. */
function inferForgeForUrl(rawUrl: string, repoPath: string | undefined): string | null {
  if (!repoPath) {
    return null;
  }
  const parsed = parseWebUrl(rawUrl);
  const pathname = parsed ? decodePathname(parsed.pathname) : null;
  if (!pathname) {
    return null;
  }
  const lowered = pathname.toLowerCase();
  const repo = repoPath.toLowerCase();
  for (const module of CLIENT_FORGE_LOGIC_MODULES) {
    for (const referencePath of module.urlGrammar?.referencePaths ?? []) {
      if (lowered.includes(`/${repo}${referencePath.infix}`)) {
        return module.id;
      }
    }
  }
  return null;
}

function buildReferenceUrl(
  forge: string,
  host: string,
  projectPath: string,
  kind: AgentIntakeReferenceKind,
  number: number,
): string | null {
  const referencePath = findReferencePath(forge, kind);
  if (!referencePath) {
    return null;
  }
  return `https://${host}/${projectPath}${referencePath.infix}${number}`;
}

function findReferencePath(
  forge: string,
  kind: AgentIntakeReferenceKind,
): ForgeReferencePath | null {
  const paths = getClientForgeLogicModule(forge)?.urlGrammar?.referencePaths ?? [];
  return paths.find((path) => path.kind === kind) ?? null;
}

function unavailable(
  code: AgentIntakeUnavailable["code"],
  message: string,
  host?: string,
): AgentIntakeUnavailable {
  return { status: "unavailable", code, message, ...(host ? { host } : {}) };
}
