// The list of visited pages. Adapted from Hermes Agent (MIT, Copyright (c) 2025
// Nous Research): apps/desktop/src/store/browser-recents.ts and
// apps/desktop/src/lib/recent-page-url.ts.

export interface RecentPage {
  at: number;
  title: string;
  url: string;
  visits: number;
}

const MAX_PAGES = 100;
const MAX_TITLE = 200;
const MAX_URL = 2_048;
const DAY_MS = 86_400_000;

const SECRET_NAME =
  /token|signature|session|sessid|secret|passw|credential|auth(?!or(?!i))|jwt|saml|assertion|api_?key|^(?:.*[_.-])?(?:sig|sid|pwd|otp|pin|ticket|nonce|state|hmac)$|(?:code|key|keyid)$/i;
/** A signed token, or a long run no person would type. */
const SECRET_VALUE = /\beyJ[\w-]{8,}|(?=[\w~-]*\d)(?=[\w~-]*[a-z])[\w~-]{32,}/i;
const SIGN_IN_RESULT = /^(?:access_token|id_token|oauth_token|oauth_verifier|samlresponse)$/i;
const SIGN_IN_PATH = /\/(?:[\w.-]*callback|acs|signin-oidc)\/?$/i;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Every parameter name in the text, also those of an address nested in a value. */
const names = (text: string) =>
  [...text.matchAll(/(?:^|[?&#;])([^=?&#;]+)=/g)].map((match) => match[1] ?? "");

function looksSecret(part: string): boolean {
  const text = decoded(decoded(part));
  return names(text).some((name) => SECRET_NAME.test(name)) || SECRET_VALUE.test(text);
}

function isSignInReturn(url: URL): boolean {
  const given = [...names(url.search), ...names(url.hash)].map((name) => name.toLowerCase());
  return (
    SIGN_IN_PATH.test(url.pathname) ||
    given.some((name) => SIGN_IN_RESULT.test(name)) ||
    (given.includes("state") && (given.includes("code") || given.includes("error")))
  );
}

/**
 * The form of an address that may be kept, or null when the page must not be.
 * Sign-in returns are never kept; user info never is; a query or fragment goes
 * when any part of it looks secret.
 */
export function recentPageUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || isSignInReturn(url)) return null;
  url.username = "";
  url.password = "";
  if (looksSecret(url.search)) url.search = "";
  // `#section` is a place on the page; `#/route` is a page of its own.
  if (!/^#[/!]/.test(url.hash) || looksSecret(url.hash)) url.hash = "";
  return url.href.length > MAX_URL ? null : url.href;
}

/** Recent and often-visited first. */
function byUse(now: number) {
  const score = ({ at, visits }: RecentPage) => visits / (1 + Math.max(0, now - at) / DAY_MS);
  return (a: RecentPage, b: RecentPage) => score(b) - score(a) || b.at - a.at;
}

export function withVisit(pages: readonly RecentPage[], url: string, now: number): RecentPage[] {
  const seen = pages.find((page) => page.url === url);
  const page = { at: now, title: seen?.title ?? "", url, visits: (seen?.visits ?? 0) + 1 };
  const others = pages.filter((item) => item !== seen).sort(byUse(now));
  // The page just opened always stays, however busy the others are.
  return [page, ...others.slice(0, MAX_PAGES - 1)];
}

export function withTitle(pages: readonly RecentPage[], url: string, title: string): RecentPage[] {
  const next = title.trim().slice(0, MAX_TITLE);
  if (!next) return [...pages];
  return pages.map((page) => (page.url === url ? { ...page, title: next } : page));
}

/** The origin `host` was last opened with, so a bare word can mean that host again. */
export function openedOrigin(pages: readonly RecentPage[], host: string): string | null {
  const page = [...pages]
    .sort((a, b) => b.at - a.at)
    .find((item) => new URL(item.url).host === host);
  return page ? new URL(page.url).origin : null;
}

/** Pages whose title or address holds every typed word. */
export function matchRecentPages(
  pages: readonly RecentPage[],
  typed: string,
  limit: number,
  now: number,
): RecentPage[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return pages
    .filter((page) => {
      const text = `${page.title} ${page.url}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort(byUse(now))
    .slice(0, limit);
}
