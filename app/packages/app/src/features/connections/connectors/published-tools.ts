import type { ConnectorToolSummary } from "@getpaseo/protocol/connectors";
import data from "./published-tools.json";

/**
 * Tool names each app is known to offer, so its page can name them before anyone connects.
 * `published-tools.json` holds only names read from the vendor: from the server's own
 * `tools/list` where it answers without a sign-in (`live`), from the vendor's own open-source
 * repository in `url` (`code`, with its `licence`), otherwise from the documentation page in `url`. An app with neither has no entry; a name is never filled in by hand.
 */
export interface PublishedToolList {
  /** The day the lists were read, `YYYY-MM-DD`. */
  readOn: string;
  live: boolean;
  /** Read from the vendor's own source repository, not a documentation page. */
  code: boolean;
  /** How many the source named; `tools` holds at most 128 of them. */
  total: number;
  tools: ConnectorToolSummary[];
}

interface PublishedTools {
  readOn: string;
  apps: Record<
    string,
    { live?: boolean; code?: boolean; url?: string; total: number; tools: string[][] }
  >;
}

export function publishedTools(connectorId: string): PublishedToolList | null {
  const { apps, readOn } = data as PublishedTools;
  if (!Object.hasOwn(apps, connectorId)) return null;
  const entry = apps[connectorId];
  return {
    readOn,
    live: entry.live === true,
    code: entry.code === true,
    total: entry.total,
    tools: entry.tools.map(([name, description]) =>
      description ? { name, description } : { name },
    ),
  };
}
