import type { ConnectorAccountSummary, ConnectorRow } from "@getpaseo/protocol/connectors";
import { connectorAuthModes } from "./model";

/**
 * Apps offered after `@` in a chat composer. A mention is ordinary text: it adds no tool, grant
 * or approval, so an agent reaches an app only if it already could.
 */

/** A single letter would put apps in front of files and Bots for nearly any `@`. */
const MIN_QUERY_LENGTH = 2;
const MATCH_LIMIT = 6;

/** Lower case words separated and led by one space, so a match can only start at a word. */
function words(value: string): string {
  return ` ${value
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trimStart()}`;
}

/**
 * The catalogue's apps this computer can connect whose name has a word starting with what was
 * typed. Best first: connected, then names starting with the query, then the catalogue's order.
 */
export function matchMentionApps(rows: readonly ConnectorRow[], query: string): ConnectorRow[] {
  const typed = words(query);
  // A path is a file, never an app.
  if (typed.trim().length < MIN_QUERY_LENGTH || /[/\\]/.test(query)) return [];
  const rank = ({ definition, account }: ConnectorRow) => [
    account.state === "connected" ? 0 : 1,
    words(definition.name).startsWith(typed) ? 0 : 1,
    definition.featuredRank ?? Number.MAX_SAFE_INTEGER,
  ];
  return (
    rows
      .filter(
        ({ definition }) =>
          definition.endpoint.kind === "mcp" &&
          connectorAuthModes(definition).length > 0 &&
          words(definition.name).includes(typed),
      )
      // Hermes has no `toSorted`; filter already returns a fresh array to sort in place.
      .sort((left, right) => {
        const other = rank(right);
        const difference = rank(left)
          .map((value, index) => value - other[index]!)
          .find((value) => value !== 0);
        return difference ?? left.definition.name.localeCompare(right.definition.name);
      })
      .slice(0, MATCH_LIMIT)
  );
}

/** Copy keys for the row's Connect action; null for a connected app, which is only mentioned. */
export function mentionAppActionKey(account: ConnectorAccountSummary): string | null {
  switch (account.state) {
    case "connected":
      return null;
    case "not-connected":
      return "connect";
    case "pending":
      return "checkSignIn";
    case "needs-sign-in":
    case "failed":
      return "signInAgain";
  }
}
