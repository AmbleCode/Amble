const ACCOUNT_CALLBACK_FALLBACK = "/settings/account";
const ACCOUNT_STATE = /^[A-Za-z0-9_-]{16,256}$/;
const ACCOUNT_CODE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * Route an account OAuth callback to the matched `/account/callback` route,
 * preserving only a validated `state` and `code` and dropping every other query
 * key and any fragment. Malformed input falls back to the plain settings route.
 * The route hands these to `submitOAuthCallback`, which still requires the state
 * to match the pending attempt.
 */
function accountCallbackRoute(path: string): string {
  if (path.length > 8192) return ACCOUNT_CALLBACK_FALLBACK;
  for (let index = 0; index < path.length; index++) {
    const code = path.charCodeAt(index);
    if (code <= 32 || code === 127) return ACCOUNT_CALLBACK_FALLBACK;
  }
  const query =
    /^(?:lyre|amble)(?:-foundation)?:\/\/account\/callback\/?\?([^#]*)(?:#[^#]*)?$/i.exec(path);
  if (!query) return ACCOUNT_CALLBACK_FALLBACK;
  let state: string | undefined;
  let authorizationCode: string | undefined;
  for (const pair of query[1]!.split("&")) {
    if (!pair) return ACCOUNT_CALLBACK_FALLBACK;
    const split = pair.indexOf("=");
    if (split <= 0) return ACCOUNT_CALLBACK_FALLBACK;
    const key = pair.slice(0, split);
    let value: string;
    try {
      value = decodeURIComponent(pair.slice(split + 1));
    } catch {
      return ACCOUNT_CALLBACK_FALLBACK;
    }
    if (key === "state") {
      if (state !== undefined || !ACCOUNT_STATE.test(value)) return ACCOUNT_CALLBACK_FALLBACK;
      state = value;
    } else if (key === "code") {
      if (authorizationCode !== undefined || !ACCOUNT_CODE.test(value))
        return ACCOUNT_CALLBACK_FALLBACK;
      authorizationCode = value;
    }
  }
  if (state === undefined || authorizationCode === undefined) return ACCOUNT_CALLBACK_FALLBACK;
  return `/account/callback?state=${state}&code=${authorizationCode}`;
}

/** Public native-entry hook. Keep this module free of React and native bridge imports. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (/^(?:lyre|amble)(?:-foundation)?:\/\/account\/callback\/?(?:[?#]|$)/i.test(path))
    return accountCallbackRoute(path);
  // A pairing link is handled by the root link listener. The router drops the fragment of a
  // custom scheme and has no `pair` screen, so without this it shows "Page not found".
  if (/^(?:lyre|amble)(?:-foundation)?:\/\/pair\/?(?:[?#]|$)/i.test(path)) return "/";
  // The local QR, opened by the phone camera, is handled by the same listener.
  if (/^(?:lyre|amble):\/\/owner-lan\/?#/i.test(path)) return "/";
  // A team invite opens the invitation page. The router drops a custom scheme's fragment, so
  // hand it over as a relative path.
  if (/^(?:lyre|amble)(?:-foundation)?:\/\/team#member=[A-Za-z0-9_-]{1,8000}$/i.test(path))
    return `/join${path.slice(path.indexOf("#"))}`;
  if (!/^(?:lyre|amble)(?:-foundation)?:\/\/preview(?:[/?#]|$)/i.test(path)) return path;
  try {
    if (path.length > 8192) return "/preview";
    for (let index = 0; index < path.length; index++) {
      const code = path.charCodeAt(index);
      if (code <= 32 || code === 127) return "/preview";
    }
    const url = new URL(path);
    if (
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      !["", "/"].includes(url.pathname) ||
      !url.hash.startsWith("#invite=")
    ) {
      return "/preview";
    }
    // The locked router drops hashes from custom schemes. Its relative-path
    // branch preserves the fragment, which becomes the screen's '#' parameter.
    // Do not decode, enroll, or log the invitation at this pre-provider boundary.
    return `/preview${path.slice(path.indexOf("#"))}`;
  } catch {
    return "/preview";
  }
}
