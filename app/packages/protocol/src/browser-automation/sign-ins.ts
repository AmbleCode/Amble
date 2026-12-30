/** Which sites a browser is signed in to, worked out from cookie names and flags only. */
export interface SignInCookie {
  domain?: string | undefined;
  name: string;
  httpOnly?: boolean | undefined;
}

export const MAX_SIGN_IN_SITES = 500;
/** A site keeps a sign-in in a cookie a page script cannot read, or one named like a session. */
const SESSION_NAME = /(?:sess|auth|token|sid$|^sid|login|logged|jwt|user)/i;

export function cookieHost(domain: string | undefined): string {
  return (domain ?? "").replace(/^\./, "").toLowerCase();
}

/** True when `host` is the site itself or one of its subdomains. */
export function belongsToSite(host: string, site: string): boolean {
  return host === site || host.endsWith(`.${site}`);
}

/** Sites with a likely sign-in. A subdomain is listed under its parent when the parent is listed. */
export function signedInSites(cookies: readonly SignInCookie[]): string[] {
  const hosts = new Set<string>();
  for (const cookie of cookies) {
    const host = cookieHost(cookie.domain);
    if (host && (cookie.httpOnly || SESSION_NAME.test(cookie.name))) hosts.add(host);
  }
  const sites = [...hosts].filter(
    (host) => ![...hosts].some((other) => other !== host && host.endsWith(`.${other}`)),
  );
  return sites.sort().slice(0, MAX_SIGN_IN_SITES);
}
