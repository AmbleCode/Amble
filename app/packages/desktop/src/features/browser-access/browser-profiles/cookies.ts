// Cookie import policy and transaction. Portions
// Copyright (c) 2026 Lovecast Inc. MIT; full notice in legal/licenses/orca-6ed5a93-MIT.txt.
import { profileError, type CookieOmission } from "./contracts.js";

export const MAX_COOKIE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_COOKIES = 5000;

export interface ProfileCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  hostOnly?: boolean;
  sameSite?: "unspecified" | "no_restriction" | "lax" | "strict";
  expirationDate?: number;
  session?: boolean;
  partitionKey?: unknown;
}

export interface CookieStore {
  get(filter: Record<string, never>): Promise<ProfileCookie[]>;
  set(cookie: Omit<ProfileCookie, "domain"> & { url: string; domain?: string }): Promise<void>;
  remove(cookie: ProfileCookie): Promise<void>;
  flushStore(): Promise<void>;
  withTransaction<T>(operation: (store: CookieStore) => Promise<T>): Promise<T>;
}

export interface CookiePlan {
  cookies: ProfileCookie[];
  omissions: CookieOmission[];
}

export function normalizeCookieDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const host = value.replace(/^\./, "").toLowerCase();
  if (!host || host.length > 253 || /[^a-z0-9.:[\]-]/.test(host)) return null;
  try {
    const url = new URL(`https://${host}/`);
    return url.hostname === host && !url.port && !host.endsWith(".") && !host.includes("..")
      ? host
      : null;
  } catch {
    return null;
  }
}

export function cookieUrl(cookie: ProfileCookie): string {
  const host = normalizeCookieDomain(cookie.domain);
  if (!host)
    return profileError("BROWSER_PROFILE_COOKIE_INVALID", "A cookie has an invalid domain.");
  const url = new URL(`${cookie.secure ? "https" : "http"}://${host}/`);
  url.pathname = cookie.path;
  return url.toString();
}

function cookieKey(cookie: ProfileCookie): string {
  return JSON.stringify([cookie.domain, cookie.path, cookie.name]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reject the same ASCII controls in names, values, paths and profile labels. */
export function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

interface CookieFileRow extends Record<string, unknown> {
  domain: string;
  name: string;
  value: string;
}

const SAME_SITES: Record<string, ProfileCookie["sameSite"]> = {
  None: "no_restriction",
  Lax: "lax",
  Strict: "strict",
  unspecified: "unspecified",
  no_restriction: "no_restriction",
  lax: "lax",
  strict: "strict",
};

function readCookieRow(value: unknown): { row: CookieFileRow; host: string } {
  const host = isRecord(value) ? normalizeCookieDomain(value.domain) : null;
  if (
    !isRecord(value) ||
    !host ||
    typeof value.name !== "string" ||
    !value.name ||
    hasControlCharacters(value.name) ||
    /[ ;=]/.test(value.name) ||
    typeof value.value !== "string" ||
    hasControlCharacters(value.value) ||
    value.name.length + value.value.length > 4096
  ) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_INVALID",
      "The cookie file contains a malformed cookie. No cookies were changed.",
    );
  }
  return { row: value as CookieFileRow, host };
}

function readCookieAttributes(row: CookieFileRow): { path: string; expires: number | undefined } {
  const path = row.path ?? "/";
  const expires = row.expirationDate ?? row.expires;
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    hasControlCharacters(path) ||
    /[?#]/.test(path) ||
    path.length > 4096 ||
    (expires !== undefined && (typeof expires !== "number" || !Number.isFinite(expires))) ||
    ["secure", "httpOnly", "hostOnly", "session"].some(
      (key) => row[key] !== undefined && typeof row[key] !== "boolean",
    )
  ) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_INVALID",
      "The cookie file contains invalid attributes. No cookies were changed.",
    );
  }
  return { path, expires: expires as number | undefined };
}

function cookieOmission(row: CookieFileRow, host: string): string | null {
  if (
    row.partitionKey !== undefined ||
    row.partitionKeyOpaque === true ||
    row.partitioned === true ||
    row.firstPartyDomain
  )
    return "Partitioned cookies and their domains are preserved; sign in directly.";
  if (row.sameParty === true)
    return "SameParty cookies and their domains are preserved; sign in directly.";
  if (host === "google.com" || host.endsWith(".google.com"))
    return "Google cookies are device-bound; sign in directly.";
  if (
    row.sameSite !== undefined &&
    (typeof row.sameSite !== "string" || !Object.hasOwn(SAME_SITES, row.sameSite))
  )
    return "Cookies with unsupported SameSite values and their domains are preserved.";
  return null;
}

function isExpiredCookie(row: CookieFileRow, expires: number | undefined, now: number): boolean {
  return (
    typeof expires === "number" && expires > 0 && expires <= now / 1000 && row.session !== true
  );
}

function cookieCandidate(
  row: CookieFileRow,
  host: string,
  path: string,
  expires: number | undefined,
): ProfileCookie {
  const secure = row.secure === true;
  const hostOnly = row.hostOnly === true || (row.hostOnly !== false && !row.domain.startsWith("."));
  if (
    (row.name.startsWith("__Secure-") && !secure) ||
    (row.name.startsWith("__Host-") && (!secure || !hostOnly || path !== "/")) ||
    (SAME_SITES[String(row.sameSite)] === "no_restriction" && !secure)
  ) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_INVALID",
      "A cookie has invalid security attributes. No cookies were changed.",
    );
  }
  return {
    name: row.name,
    value: row.value,
    domain: hostOnly ? host : `.${host}`,
    path,
    secure,
    httpOnly: row.httpOnly === true,
    hostOnly,
    sameSite: row.sameSite === undefined ? "unspecified" : SAME_SITES[String(row.sameSite)],
    ...(typeof expires === "number" && expires > 0 && row.session !== true
      ? { expirationDate: expires }
      : {}),
  };
}

function parseNetscape(text: string): unknown[] {
  const rows: unknown[] = [];
  for (let line of text.split(/\r?\n/)) {
    const httpOnly = line.startsWith("#HttpOnly_");
    if (httpOnly) line = line.slice(10);
    if (!line.trim() || line.startsWith("#")) continue;
    const fields = line.split("\t");
    if (
      fields.length !== 7 ||
      !["TRUE", "FALSE"].includes(fields[1]) ||
      !["TRUE", "FALSE"].includes(fields[3])
    ) {
      profileError(
        "BROWSER_PROFILE_COOKIE_INVALID",
        "Use a JSON cookie export or a Netscape cookie file.",
      );
    }
    rows.push({
      domain: fields[0],
      hostOnly: fields[1] === "FALSE",
      path: fields[2],
      secure: fields[3] === "TRUE",
      expirationDate: Number(fields[4]),
      name: fields[5],
      value: fields[6],
      httpOnly,
    });
  }
  return rows;
}

/** Values remain main-local. Review exposes domains and counts only. */
export function parseCookieFile(text: string, now: number): CookiePlan {
  if (Buffer.byteLength(text, "utf8") > MAX_COOKIE_FILE_BYTES) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_TOO_LARGE",
      "Cookie files must be 2 MB or smaller.",
    );
  }
  let rows: unknown;
  try {
    const trimmed = text.trim().replace(/^\uFEFF/, "");
    const json =
      trimmed.startsWith("[") || trimmed.startsWith("{")
        ? JSON.parse(trimmed)
        : parseNetscape(trimmed);
    rows = isRecord(json) ? json.cookies : json;
  } catch {
    return profileError(
      "BROWSER_PROFILE_COOKIE_INVALID",
      "Use a JSON cookie export or a Netscape cookie file.",
    );
  }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_COOKIES) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_INVALID",
      "Choose a cookie export containing 1–5,000 cookies.",
    );
  }
  const candidates: ProfileCookie[] = [];
  const blockedDomains = new Set<string>();
  const omissions = new Map<string, number>();
  const omit = (reason: string) => omissions.set(reason, (omissions.get(reason) ?? 0) + 1);
  for (const value of rows) {
    const { row, host } = readCookieRow(value);
    const { path, expires } = readCookieAttributes(row);
    const omission = cookieOmission(row, host);
    if (omission) {
      blockedDomains.add(host);
      omit(omission);
      continue;
    }
    // Validate security prefixes before the expired-cookie omission, as before.
    const candidate = cookieCandidate(row, host, path, expires);
    if (isExpiredCookie(row, expires, now)) {
      blockedDomains.add(host);
      omit("Expired cookies and their domains are preserved.");
      continue;
    }
    candidates.push(candidate);
  }
  const cookies = new Map<string, ProfileCookie>();
  for (const cookie of candidates) {
    if (blockedDomains.has(normalizeCookieDomain(cookie.domain)!)) {
      omit("Other cookies on an omitted domain are preserved.");
    } else if (cookies.has(cookieKey(cookie))) {
      return profileError(
        "BROWSER_PROFILE_COOKIE_INVALID",
        "The cookie file contains duplicate cookies. No cookies were changed.",
      );
    } else cookies.set(cookieKey(cookie), cookie);
  }
  return {
    cookies: [...cookies.values()],
    omissions: [...omissions].map(([reason, count]) => ({ reason, count })),
  };
}

export async function writeCookie(store: CookieStore, cookie: ProfileCookie): Promise<void> {
  const { domain, hostOnly, partitionKey: _partitionKey, session: _session, ...fields } = cookie;
  await store.set({ ...fields, url: cookieUrl(cookie), ...(hostOnly === true ? {} : { domain }) });
}

/** Caller holds a profile mutation lock and blocks new attachments until completion. */
export async function replaceCookieDomains(
  store: CookieStore,
  plan: CookiePlan,
  domains: string[],
  authorize: () => void = () => {},
): Promise<number> {
  authorize();
  return store.withTransaction((transaction) =>
    replaceWithinTransaction(transaction, plan, domains, authorize),
  );
}

async function replaceWithinTransaction(
  store: CookieStore,
  plan: CookiePlan,
  domains: string[],
  authorize: () => void,
): Promise<number> {
  const selected = new Set(domains);
  const writes = plan.cookies.filter((cookie) =>
    selected.has(normalizeCookieDomain(cookie.domain)!),
  );
  if (
    !selected.size ||
    selected.size !== domains.length ||
    [...selected].some(
      (domain) => !writes.some((cookie) => normalizeCookieDomain(cookie.domain) === domain),
    )
  ) {
    return profileError(
      "BROWSER_PROFILE_REVIEW_STALE",
      "Review and select the cookie domains again.",
    );
  }
  const before = (await store.get({})).filter((cookie) =>
    selected.has(normalizeCookieDomain(cookie.domain)!),
  );
  if (before.some((cookie) => cookie.partitionKey !== undefined)) {
    return profileError(
      "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
      "An existing domain uses partitioned cookies. Its cookies were preserved; sign in directly.",
    );
  }
  // Inspector creation and snapshot reads can await native work. Recheck before
  // the first destructive call, then after every awaited mutation.
  authorize();
  try {
    for (const cookie of before) {
      authorize();
      await store.remove(cookie);
    }
    for (const cookie of writes) {
      authorize();
      await writeCookie(store, cookie);
    }
    authorize();
    await store.flushStore();
    authorize();
    return writes.length;
  } catch {
    try {
      // Rollback restores the caller's already-authorized transaction even if
      // its admission was withdrawn. It never imports additional source data.
      const current = (await store.get({})).filter((cookie) =>
        selected.has(normalizeCookieDomain(cookie.domain)!),
      );
      for (const cookie of current) await store.remove(cookie);
      for (const cookie of before) await writeCookie(store, cookie);
      await store.flushStore();
    } catch {
      return profileError(
        "BROWSER_PROFILE_IMPORT_RECOVERY",
        "Import failed and cookies could not be fully restored. Sign in again for the selected domains.",
      );
    }
    return profileError(
      "BROWSER_PROFILE_IMPORT_FAILED",
      "Import failed. Previous cookies were restored; review the file before retrying.",
    );
  }
}
