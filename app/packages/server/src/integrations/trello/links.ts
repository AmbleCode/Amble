export interface TrelloCardLink {
  shortLink: string;
}

const SHORT_LINK_PATTERN = /^[A-Za-z0-9]{4,32}$/u;

/** Card links only: `/c/<shortLink>` with an optional trailing slug. */
export function parseTrelloCardLink(value: string): TrelloCardLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !(url.hostname === "trello.com" || url.hostname === "www.trello.com") ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const match = /^\/c\/([^/]+)(?:\/.*)?$/u.exec(url.pathname.replace(/\/+$/u, ""));
    if (!match || !SHORT_LINK_PATTERN.test(match[1]!)) return null;
    return { shortLink: match[1]! };
  } catch {
    return null;
  }
}

/** Trello requires the API key and the user token together; the saved value is `key:token`. */
export function trelloAuthorization(credential: string): string | undefined {
  const separator = credential.indexOf(":");
  if (separator <= 0 || separator === credential.length - 1) return undefined;
  const key = credential.slice(0, separator);
  const token = credential.slice(separator + 1);
  if (!/^[0-9a-f]{32}$/iu.test(key)) return undefined;
  return `OAuth oauth_consumer_key="${key}", oauth_token="${token}"`;
}
