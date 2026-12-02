import { createHash, randomBytes } from "node:crypto";

/** Crockford base32: no I, L, O or U, so a code survives being read aloud or retyped. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 16;
export const HOSTED_CODE_LENGTH = 24;
const CODE_PREFIX = "CHAT";
const DIGEST_DOMAIN = "lyre.chat-share.v1\0";

export const CHAT_SHARE_TTL_MINUTES = [15, 60, 240] as const;
export const CHAT_SHARE_DEFAULT_TTL_MINUTES = 60;
export const CHAT_SHARE_MAX_READS = 25;
export const CHAT_SHARE_ALPHABET = ALPHABET;
export const CHAT_SHARE_MAX_LIVE = 32;
export const CHAT_SHARE_MAX_PER_CHAT = 5;
const FAILURE_WINDOW_MS = 60_000;
const READER_FAILURE_LIMIT = 5;
const GLOBAL_FAILURE_LIMIT = 30;

export type ChatShareFailure =
  | "CHAT_SHARE_UNAVAILABLE"
  | "CHAT_SHARE_RATE_LIMITED"
  | "CHAT_SHARE_LIMIT"
  | "CHAT_SHARE_INVALID";

export interface ChatShareSummary {
  id: string;
  agentId: string;
  createdAt: number;
  expiresAt: number;
  reads: number;
  maxReads: number;
  lastReadAt: number | null;
  /** True for an encrypted copy held by the hosted exchange rather than this host. */
  hosted?: boolean;
}

interface Grant extends ChatShareSummary {
  createdBy: string | null;
}

export interface ChatShareStoreOptions {
  now?: () => number;
  random?: (size: number) => Uint8Array;
}

export type ChatShareCreateResult =
  | { ok: true; share: ChatShareSummary; code: string }
  | { ok: false; code: ChatShareFailure };

export type ChatShareRedeemResult =
  | { ok: true; share: ChatShareSummary; createdBy: string | null }
  | { ok: false; code: ChatShareFailure };

/**
 * Canonical form of a code typed by a person: any case, with or without the
 * `CHAT-` prefix, dashes or spaces. Returns the bare body only when it is exactly the
 * length of a host-only code (16) or a hosted code (24) over the alphabet, so malformed
 * guesses never reach a digest lookup or the network.
 */
export function canonicalChatShareBody(input: string): string | null {
  if (typeof input !== "string" || input.length > 64) return null;
  let value = input.toUpperCase().replace(/[\s-]+/gu, "");
  if (
    value.startsWith(CODE_PREFIX) &&
    [CODE_LENGTH, HOSTED_CODE_LENGTH].includes(value.length - CODE_PREFIX.length)
  )
    value = value.slice(CODE_PREFIX.length);
  value = value.replace(/O/gu, "0").replace(/[IL]/gu, "1");
  if (value.length !== CODE_LENGTH && value.length !== HOSTED_CODE_LENGTH) return null;
  for (const character of value) if (!ALPHABET.includes(character)) return null;
  return value;
}

/** A host-only code body, or null (a hosted code is handled by the hosted exchange). */
export function normalizeChatShareCode(input: string): string | null {
  const body = canonicalChatShareBody(input);
  return body?.length === CODE_LENGTH ? body : null;
}

export function formatChatShareCode(value: string): string {
  const groups = value.match(/.{4}/gu) ?? [];
  return [CODE_PREFIX, ...groups].join("-");
}

function digestFor(normalized: string): string {
  return createHash("sha256").update(`${DIGEST_DOMAIN}${normalized}`).digest("hex");
}

function summarize(grant: Grant): ChatShareSummary {
  const { createdBy: _createdBy, ...summary } = grant;
  return { ...summary };
}

/**
 * In-memory grants for the chat-share feature. Codes are 80 random bits, kept only as a
 * domain-separated digest, and are never persisted: a daemon restart ends every share.
 * Lookup failures are indistinguishable (unknown, expired, revoked, exhausted) and are
 * rate limited per reader and overall, so the code is a bearer capability for one chat
 * and nothing else. There are no timers; expiry is enforced and swept on every call.
 */
export function createChatShareStore(options: ChatShareStoreOptions = {}) {
  const now = options.now ?? Date.now;
  const random = options.random ?? ((size: number) => randomBytes(size));
  const grants = new Map<string, Grant>();
  const failures = new Map<string, number[]>();
  let overall: number[] = [];

  const sweep = () => {
    const at = now();
    for (const [digest, grant] of grants) if (grant.expiresAt <= at) grants.delete(digest);
    overall = overall.filter((time) => at - time < FAILURE_WINDOW_MS);
    for (const [reader, times] of failures) {
      const live = times.filter((time) => at - time < FAILURE_WINDOW_MS);
      if (live.length === 0) failures.delete(reader);
      else failures.set(reader, live);
    }
  };
  const limited = (reader: string) =>
    overall.length >= GLOBAL_FAILURE_LIMIT ||
    (failures.get(reader)?.length ?? 0) >= READER_FAILURE_LIMIT;
  const recordFailure = (reader: string) => {
    const at = now();
    overall.push(at);
    failures.set(reader, [...(failures.get(reader) ?? []), at]);
  };
  const randomId = () => Buffer.from(random(12)).toString("hex");
  const randomCode = () => {
    let value = "";
    for (const byte of random(CODE_LENGTH)) value += ALPHABET[byte & 31];
    return value;
  };

  return {
    create(input: {
      agentId: string;
      createdBy: string | null;
      ttlMinutes?: number;
    }): ChatShareCreateResult {
      sweep();
      const ttl = input.ttlMinutes ?? CHAT_SHARE_DEFAULT_TTL_MINUTES;
      if (!input.agentId || !(CHAT_SHARE_TTL_MINUTES as readonly number[]).includes(ttl))
        return { ok: false, code: "CHAT_SHARE_INVALID" };
      const perChat = [...grants.values()].filter((grant) => grant.agentId === input.agentId);
      if (grants.size >= CHAT_SHARE_MAX_LIVE || perChat.length >= CHAT_SHARE_MAX_PER_CHAT)
        return { ok: false, code: "CHAT_SHARE_LIMIT" };
      let normalized = randomCode();
      let digest = digestFor(normalized);
      while (grants.has(digest)) {
        normalized = randomCode();
        digest = digestFor(normalized);
      }
      const createdAt = now();
      const grant: Grant = {
        id: randomId(),
        agentId: input.agentId,
        createdBy: input.createdBy,
        createdAt,
        expiresAt: createdAt + ttl * 60_000,
        reads: 0,
        maxReads: CHAT_SHARE_MAX_READS,
        lastReadAt: null,
      };
      grants.set(digest, grant);
      return { ok: true, share: summarize(grant), code: formatChatShareCode(normalized) };
    },

    /** Spends one read. A reader who has failed too often is refused before any lookup. */
    redeem(input: { code: string; readerAgentId: string }): ChatShareRedeemResult {
      sweep();
      if (limited(input.readerAgentId)) return { ok: false, code: "CHAT_SHARE_RATE_LIMITED" };
      const normalized = normalizeChatShareCode(input.code);
      const grant = normalized ? grants.get(digestFor(normalized)) : undefined;
      if (!grant || grant.agentId === input.readerAgentId || grant.reads >= grant.maxReads) {
        // Reading your own chat is not a guess, so it does not count against the reader.
        if (!grant || grant.reads >= grant.maxReads) recordFailure(input.readerAgentId);
        return { ok: false, code: "CHAT_SHARE_UNAVAILABLE" };
      }
      grant.reads += 1;
      grant.lastReadAt = now();
      return { ok: true, share: summarize(grant), createdBy: grant.createdBy };
    },

    /** Lookups that never touch the grant map (hosted codes) share the same guess limits. */
    admit(readerAgentId: string): boolean {
      sweep();
      return !limited(readerAgentId);
    },

    noteFailure(readerAgentId: string): void {
      recordFailure(readerAgentId);
    },

    list(agentId: string): ChatShareSummary[] {
      sweep();
      return [...grants.values()]
        .filter((grant) => grant.agentId === agentId)
        .map(summarize)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    /** Scoped to one chat so a request about chat A can never end a share for chat B. */
    revoke(input: { id: string; agentId: string }): boolean {
      for (const [digest, grant] of grants)
        if (grant.id === input.id && grant.agentId === input.agentId) return grants.delete(digest);
      return false;
    },

    revokeAgent(agentId: string): number {
      let count = 0;
      for (const [digest, grant] of grants)
        if (grant.agentId === agentId && grants.delete(digest)) count += 1;
      return count;
    },

    revokeCreator(createdBy: string): number {
      let count = 0;
      for (const [digest, grant] of grants)
        if (grant.createdBy === createdBy && grants.delete(digest)) count += 1;
      return count;
    },

    size(): number {
      sweep();
      return grants.size;
    },

    dispose() {
      grants.clear();
      failures.clear();
      overall = [];
    },
  };
}

export type ChatShareStore = ReturnType<typeof createChatShareStore>;
