// What the text in the address field means: an address to open, or words to
// search for. Adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research):
// apps/desktop/src/app/chat/right-rail/preview-address.ts.

export const SEARCH_ENGINES = {
  duckduckgo: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  google: { label: "Google", url: "https://www.google.com/search?q=" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=" },
  brave: { label: "Brave Search", url: "https://search.brave.com/search?q=" },
} as const;

export type SearchEngine = keyof typeof SEARCH_ENGINES;

export const DEFAULT_SEARCH_ENGINE: SearchEngine = "duckduckgo";

export interface TypedAddress {
  search: boolean;
  url: string;
}

/** The origin a bare host was opened with before, or null: `devbox` → `http://devbox`. */
export type OpenedOrigin = (host: string) => string | null;

// `about:blank`, not `about: the film`.
const KNOWN_SCHEME =
  /^(?:about|blob|chrome|data|devtools|file|ftp|https?|javascript|view-source):(?=\S)/i;

// Script-bearing schemes run inside the page being looked at; no address bar honors them.
const REFUSED = /^(?:view-source:)*(?:data|javascript):/i;

// Typed names of files, not hosts. None of these is a top-level domain.
const FILE_NAME =
  /\.(?:css|csv|exe|gif|html?|jpe?g|jsx?|json|log|pdf|png|svg|toml|tsx?|txt|ya?ml)$/i;

interface HostParts {
  host: string;
  port: string;
  rest: string;
}

/** URL parsing ignores tabs, line breaks and leading control characters, so a refusal must too. */
const refused = (text: string) =>
  // eslint-disable-next-line no-control-regex
  REFUSED.test(text.replace(/[\u0000-\u001f\u007f]|^[\u0000-\u0020]+/g, ""));

function parsed(url: string): string | null {
  try {
    void new URL(url);
    return url;
  } catch {
    return null;
  }
}

function hostParts(text: string): HostParts | null {
  const [, authority = "", rest = ""] = /^([^/?#]*)(.*)$/s.exec(text) ?? [];
  const [, host = "", port = ""] =
    /^(\[[\da-f:.]+\]|[^:[\]]+)(?::(\d{1,5}))?$/i.exec(authority.replace(/^.*@/, "")) ?? [];
  return host ? { host: host.toLowerCase(), port, rest } : null;
}

function ipv4(host: string): number[] | null {
  const parts = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ? host.split(".").map(Number) : [];
  return parts.length && parts.every((part) => part < 256) ? parts : null;
}

/** A host only a private network can answer, so without a typed scheme it opens as `http`. */
function isPrivateHost(host: string): boolean {
  const ip = ipv4(host);
  if (ip) {
    const [a, b] = ip as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168)
    );
  }
  if (host.startsWith("[")) {
    return /^\[(?:::1\]|f[cd][\da-f]{2}:|fe[89ab][\da-f]:)/.test(host);
  }
  return !host.includes(".") || /\.(?:local|localhost)\.?$/.test(host);
}

const isLabel = (label: string) =>
  /^[\p{L}\p{N}_](?:[\p{L}\p{N}\p{M}_-]*[\p{L}\p{N}\p{M}_])?$/u.test(label);

function isPlausibleHost(host: string): boolean {
  if (host.startsWith("[") || ipv4(host)) return true;
  const labels = host.replace(/\.$/, "").split(".");
  const last = labels[labels.length - 1] ?? "";
  // `16:9` is a ratio and `3.14` a number; a top-level domain is letters.
  return (
    labels.every(isLabel) && (labels.length > 1 ? /^(?:\p{L}{2,}|xn--.+)$/u : /\p{L}/u).test(last)
  );
}

/** No scheme was typed. Does the text name a place anyway? */
function looksLikeAddress(text: string, parts: HostParts): boolean {
  const { host, port, rest } = parts;
  if (/\s|\?$/.test(text) || !isPlausibleHost(host)) return false;
  // `me@example.com` is a mail address. `name:password@host` is a sign-in and
  // must reach its host, never a search site.
  if (/^[^/?#]*@/.test(text)) return /^(?!mailto:)[^/?#@]+:[^/?#]*@/i.test(text);
  if (port || rest.startsWith("/") || host.startsWith("[") || ipv4(host)) return true;
  if (/^(?:.+\.)?localhost$/.test(host)) return true;
  return host.includes(".") && !FILE_NAME.test(host);
}

function withGuessedScheme(
  text: string,
  parts: HostParts,
  openedOrigin?: OpenedOrigin,
): string | null {
  const known = parts.host.includes(".") || parts.port ? null : openedOrigin?.(parts.host);
  let scheme = isPrivateHost(parts.host) ? "http:" : "https:";
  if (known) scheme = new URL(known).protocol;
  return parsed(`${scheme}//${text}`);
}

/** What the person typed as something a page can load, or `null` if it isn't an address. */
export function normalizeTypedAddress(value: string, openedOrigin?: OpenedOrigin): string | null {
  const text = value.trim();
  if (!text || refused(text)) return null;
  if (KNOWN_SCHEME.test(text)) return parsed(text);
  const parts = hostParts(text);
  if (!parts) return null;
  const openedBefore = !parts.port && !parts.rest && Boolean(openedOrigin?.(parts.host));
  return openedBefore || looksLikeAddress(text, parts)
    ? withGuessedScheme(text, parts, openedOrigin)
    : null;
}

/** What pressing Enter on `value` opens; null when there is nothing to open. */
export function resolveTypedAddress(
  value: string,
  engine: SearchEngine,
  openedOrigin?: OpenedOrigin,
): TypedAddress | null {
  const text = value.trim();
  const address = normalizeTypedAddress(text, openedOrigin);
  if (address) return { search: false, url: address };
  // A half-typed `http://` is neither an address nor words.
  if (!text || refused(text) || (KNOWN_SCHEME.test(text) && !/\s/.test(text))) return null;
  return { search: true, url: SEARCH_ENGINES[engine].url + encodeURIComponent(text) };
}
