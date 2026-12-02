// Cookie clearing. Portions:
// Copyright (c) 2026 Lovecast Inc. MIT; full notice in legal/licenses/orca-6ed5a93-MIT.txt.
import { normalizeCookieDomain, type CookieStore, type ProfileCookie } from "./cookies.js";
import { profileError } from "./contracts.js";
import type { ProfileSession } from "./manager.js";

export interface CookieInspector {
  sendCommand(method: string, params?: Record<string, unknown>): Promise<unknown>;
  dispose(): void;
}

export interface ElectronProfileSession {
  cookies: {
    set(cookie: Parameters<CookieStore["set"]>[0]): Promise<void>;
    flushStore(): Promise<void>;
  };
  clearStorageData(): Promise<void>;
  clearCache(): Promise<void>;
  clearAuthCache(): Promise<void>;
}

interface CdpCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  session: boolean;
  sameSite?: string;
  expires?: number;
  partitionKey?: unknown;
  partitionKeyOpaque?: unknown;
}

function invalidSnapshot(): never {
  return profileError(
    "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
    "The browser could not inspect cookie identities safely. No cookies were changed.",
  );
}

function readCdpCookie(value: unknown): CdpCookie {
  if (typeof value !== "object" || value === null) return invalidSnapshot();
  const cookie = value as Record<string, unknown>;
  if (
    !normalizeCookieDomain(cookie.domain) ||
    ["name", "value", "path"].some((key) => typeof cookie[key] !== "string") ||
    ["secure", "httpOnly", "session"].some((key) => typeof cookie[key] !== "boolean")
  )
    return invalidSnapshot();
  if (
    cookie.sameSite !== undefined &&
    (typeof cookie.sameSite !== "string" || !["Strict", "Lax", "None"].includes(cookie.sameSite))
  )
    return invalidSnapshot();
  if (!cookie.session && (typeof cookie.expires !== "number" || !Number.isFinite(cookie.expires)))
    return invalidSnapshot();
  return cookie as unknown as CdpCookie;
}

const CDP_SAME_SITES: Record<string, ProfileCookie["sameSite"]> = {
  Strict: "strict",
  Lax: "lax",
  None: "no_restriction",
};

function decodeCdpCookie(value: unknown): ProfileCookie {
  const cookie = readCdpCookie(value);
  const partitioned =
    cookie.partitionKey !== undefined ||
    (cookie.partitionKeyOpaque !== undefined && cookie.partitionKeyOpaque !== false);
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    session: cookie.session,
    hostOnly: !cookie.domain.startsWith("."),
    sameSite: CDP_SAME_SITES[cookie.sameSite ?? ""] ?? "unspecified",
    ...(!cookie.session ? { expirationDate: cookie.expires! } : {}),
    ...(partitioned ? { partitionKey: cookie.partitionKey ?? { opaque: true } } : {}),
  };
}

/** Open an OWNED, hidden sandboxed window in this exact session; always dispose it. */
export function createBrowserProfileSessionAdapter(
  session: ElectronProfileSession,
  openInspector: () => Promise<CookieInspector>,
): ProfileSession {
  function cookieStore(leased?: CookieInspector): CookieStore {
    async function inspect<T>(operation: (inspector: CookieInspector) => Promise<T>): Promise<T> {
      const inspector = leased ?? (await openInspector());
      try {
        return await operation(inspector);
      } finally {
        if (!leased) inspector.dispose();
      }
    }
    return {
      set: (cookie) => session.cookies.set(cookie),
      remove: (cookie) =>
        inspect(async (inspector) => {
          if (cookie.partitionKey !== undefined)
            return profileError(
              "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
              "Partitioned cookies are preserved. Sign in directly.",
            );
          // URL/name deletion can also match a parent-domain cookie. CDP identifies
          // the exact domain/path and cannot clear a neighboring sign-in.
          await inspector.sendCommand("Network.deleteCookies", {
            name: cookie.name,
            domain: cookie.domain,
            path: cookie.path,
          });
        }),
      flushStore: () => session.cookies.flushStore(),
      withTransaction: (operation) => inspect((inspector) => operation(cookieStore(inspector))),
      get: () =>
        inspect(async (inspector) => {
          const value = await inspector.sendCommand("Network.getAllCookies");
          if (
            typeof value !== "object" ||
            value === null ||
            !("cookies" in value) ||
            !Array.isArray(value.cookies)
          )
            return profileError(
              "BROWSER_PROFILE_COOKIE_UNSUPPORTED",
              "The browser could not inspect cookie identities safely. No cookies were changed.",
            );
          // Array.from visits missing entries too; malformed snapshots fail closed.
          return Array.from(value.cookies, decodeCdpCookie);
        }),
    };
  }
  return {
    clearStorageData: () => session.clearStorageData(),
    clearCache: () => session.clearCache(),
    clearAuthCache: () => session.clearAuthCache(),
    cookies: cookieStore(),
  };
}
