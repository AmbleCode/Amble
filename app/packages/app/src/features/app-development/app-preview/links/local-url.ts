import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "localhost." ||
    hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(hostname)
  );
}

/** Classification only: a localhost link never grants access to a host port. */
export function parseLocalWebUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (
      !isLoopback(url.hostname) &&
      !url.hostname.endsWith(".localhost") &&
      url.hostname !== "0.0.0.0" &&
      url.hostname !== "[::]"
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

export function localWebUrlForHost(url: URL): string {
  const result = new URL(url.href);
  if (result.hostname === "0.0.0.0" || result.hostname === "[::]") result.hostname = "localhost";
  return result.href;
}

/** Match only the selected workspace's services, including its named localhost proxy. */
export function resolveLocalWebService(
  url: URL,
  scripts: readonly WorkspaceScriptPayload[],
): WorkspaceScriptPayload | null {
  if (url.username || url.password) return null;
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  const directHost =
    isLoopback(url.hostname) || url.hostname === "0.0.0.0" || url.hostname === "[::]";
  const matches = scripts.filter((script) => {
    if (script.type !== "service") return false;
    const proxyMatch = [script.localProxyUrl, script.proxyUrl].some((raw) => {
      const proxy = raw ? parseLocalWebUrl(raw) : null;
      return proxy && proxy.origin === url.origin;
    });
    return proxyMatch || (directHost && script.port === port);
  });
  return matches.length === 1 ? matches[0]! : null;
}
