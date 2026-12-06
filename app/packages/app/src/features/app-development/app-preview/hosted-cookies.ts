/**
 * Per-viewer cookie state for worker-served app responses. Browsers do not
 * install Set-Cookie from synthetic service-worker responses, so the Amble page
 * keeps this jar; HttpOnly values never enter the app-visible mirror.
 */
interface Cookie {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  expiresAt: number | null;
  created: number;
}

const MAX_COOKIES = 180;
const MAX_COOKIE_BYTES = 4096;
const TOKEN = /^[!#$%&'*+.^_`|~0-9a-zA-Z-]+$/;

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

function defaultPath(pathname: string): string {
  const slash = pathname.lastIndexOf("/");
  return slash <= 0 ? "/" : pathname.slice(0, slash);
}

function pathMatches(pathname: string, path: string): boolean {
  return (
    pathname === path ||
    (pathname.startsWith(path) && (path.endsWith("/") || pathname[path.length] === "/"))
  );
}

function domainMatches(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function createHostedCookieJar(viewerOrigin: string, now: () => number = Date.now) {
  const origin = new URL(viewerOrigin);
  if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.search || origin.hash)
    throw new Error("PREVIEW_ACCESS_DENIED");
  const hostname = origin.hostname.toLowerCase();
  const cookies: Cookie[] = [];
  let sequence = 0;

  function purge() {
    const time = now();
    for (let index = cookies.length - 1; index >= 0; index--)
      if (cookies[index]!.expiresAt !== null && cookies[index]!.expiresAt! <= time)
        cookies.splice(index, 1);
  }

  function sameViewer(url: string): URL {
    const parsed = new URL(url);
    if (parsed.origin !== origin.origin) throw new Error("PREVIEW_ACCESS_DENIED");
    return parsed;
  }

  function store(raw: string, requestUrl: string, fromDocument: boolean): boolean {
    const url = sameViewer(requestUrl);
    if (
      raw.length > MAX_COOKIE_BYTES ||
      raw.includes("\r") ||
      raw.includes("\n") ||
      raw.includes("\0")
    )
      return false;
    const [pair, ...rawAttributes] = raw.split(";");
    const equal = pair?.indexOf("=") ?? -1;
    if (equal <= 0) return false;
    const name = pair!.slice(0, equal).trim();
    const value = pair!.slice(equal + 1).trim();
    if (!TOKEN.test(name) || hasControlCharacter(value) || value.includes(";")) return false;
    const attributes = new Map<string, string>();
    for (const part of rawAttributes) {
      const separator = part.indexOf("=");
      const key = (separator < 0 ? part : part.slice(0, separator)).trim().toLowerCase();
      if (key) attributes.set(key, separator < 0 ? "" : part.slice(separator + 1).trim());
    }
    if (fromDocument && attributes.has("httponly")) return false;
    let domain = hostname;
    let hostOnly = true;
    if (attributes.has("domain")) {
      const requested = attributes.get("domain")!.toLowerCase().replace(/^\./, "");
      // The host service sees localhost, while the viewer has a random HTTPS
      // origin. Translate that exact development-cookie host only inside this jar.
      if (
        requested !== "localhost" &&
        (!requested.includes(".") || !domainMatches(hostname, requested))
      )
        return false;
      domain = requested === "localhost" ? hostname : requested;
      hostOnly = false;
    }
    const rawPath = attributes.get("path");
    const path = rawPath?.startsWith("/") ? rawPath : defaultPath(url.pathname);
    const secure = attributes.has("secure");
    const httpOnly = !fromDocument && attributes.has("httponly");
    if (name.startsWith("__Secure-") && !secure) return false;
    if (name.startsWith("__Host-") && (!secure || !hostOnly || path !== "/")) return false;
    let expiresAt: number | null = null;
    if (attributes.has("expires")) {
      const parsed = Date.parse(attributes.get("expires")!);
      if (Number.isFinite(parsed)) expiresAt = parsed;
    }
    if (attributes.has("max-age")) {
      const age = attributes.get("max-age")!;
      if (/^-?\d+$/.test(age)) {
        const seconds = Number(age);
        expiresAt = seconds <= 0 ? now() : now() + Math.min(seconds, 400 * 24 * 60 * 60) * 1000;
      }
    }
    purge();
    const existing = cookies.findIndex(
      (item) => item.name === name && item.domain === domain && item.path === path,
    );
    if (fromDocument && existing >= 0 && cookies[existing]!.httpOnly) return false;
    const created = existing >= 0 ? cookies[existing]!.created : sequence++;
    if (existing >= 0) cookies.splice(existing, 1);
    if (expiresAt !== null && expiresAt <= now()) return true;
    cookies.push({ name, value, domain, hostOnly, path, secure, httpOnly, expiresAt, created });
    if (cookies.length > MAX_COOKIES) {
      cookies.sort((a, b) => a.created - b.created);
      cookies.splice(0, cookies.length - MAX_COOKIES);
    }
    return true;
  }

  function selected(requestUrl: string, visible: boolean): Cookie[] {
    const url = sameViewer(requestUrl);
    purge();
    return cookies
      .filter(
        (item) =>
          (!visible || !item.httpOnly) &&
          (!item.secure || url.protocol === "https:") &&
          (item.hostOnly
            ? url.hostname === item.domain
            : domainMatches(url.hostname, item.domain)) &&
          pathMatches(url.pathname, item.path),
      )
      .sort((a, b) => b.path.length - a.path.length || a.created - b.created);
  }

  return {
    setFromResponse(raw: string, requestUrl: string) {
      return store(raw, requestUrl, false);
    },
    setFromDocument(raw: string, requestUrl: string) {
      return store(raw, requestUrl, true);
    },
    requestHeader(requestUrl: string) {
      return selected(requestUrl, false)
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    },
    documentValue(requestUrl: string) {
      return selected(requestUrl, true)
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    },
    visibleEntries(requestUrl: string) {
      sameViewer(requestUrl);
      purge();
      return cookies
        .filter((item) => !item.httpOnly)
        .map(({ name, value, path, domain, hostOnly, secure, expiresAt }) => ({
          name,
          value,
          path,
          domain,
          hostOnly,
          secure,
          expiresAt,
        }));
    },
    clear() {
      cookies.length = 0;
    },
  };
}
