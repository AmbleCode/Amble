import { randomUUID } from "node:crypto";
import type {
  CrossHostAgentDiscoveryHost,
  CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";

/** A listing must not hang on a desktop app that does not answer. */
const LISTING_TIMEOUT_MS = 20_000;
/** The desktop app answers four computers at a time. */
const MAX_PAGES = 4;

export interface BotsElsewhere {
  computers: CrossHostAgentDiscoveryHost[];
  /** Set when some or all other computers could not be listed; never means they have no Bots. */
  unavailable?: string;
}

type Discover = (request: {
  requestId: string;
  operation: "discover";
  bots: true;
  hostOffset?: number;
}) => Promise<CrossHostAgentResult>;

/** Drops the workspace and agent catalog; a Bot listing carries neither. */
function botsOnly(host: CrossHostAgentDiscoveryHost): CrossHostAgentDiscoveryHost {
  const listed: CrossHostAgentDiscoveryHost = {
    serverId: host.serverId,
    label: host.label,
    status: host.status,
    workspaces: [],
    agents: [],
    workspaceCursor: null,
    agentCursor: null,
  };
  // A desktop app from before Bot listing answers with agents and no Bot list.
  if (host.status === "ok" && !host.bots) listed.code = "CROSS_HOST_BOT_LISTING_UNSUPPORTED";
  else if (host.code) listed.code = host.code;
  if (host.bots) listed.bots = host.bots;
  return listed;
}

/** Bots on the owner's other computers, read through the existing cross-computer bridge. */
export async function listBotsElsewhere(input: {
  discover: Discover;
  /** This computer, whose Bots the host lists from its own records. */
  ownServerId: string;
  timeoutMs?: number;
}): Promise<BotsElsewhere> {
  const computers: CrossHostAgentDiscoveryHost[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), input.timeoutMs ?? LISTING_TIMEOUT_MS);
  });
  try {
    let hostOffset = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await Promise.race([
        input.discover({
          requestId: randomUUID(),
          operation: "discover",
          bots: true,
          ...(hostOffset ? { hostOffset } : {}),
        }),
        expired,
      ]);
      if (!result) return { computers, unavailable: "CROSS_HOST_TIMEOUT" };
      if (result.status !== "ok" || !result.hosts)
        return { computers, unavailable: result.code ?? "CROSS_HOST_DISCOVERY_UNAVAILABLE" };
      computers.push(
        ...result.hosts.filter((host) => host.serverId !== input.ownServerId).map(botsOnly),
      );
      if (result.nextHostOffset === undefined) return { computers };
      hostOffset = result.nextHostOffset;
    }
    return { computers, unavailable: "CROSS_HOST_DISCOVERY_PARTIAL" };
  } catch {
    return { computers, unavailable: "CROSS_HOST_DISCOVERY_UNAVAILABLE" };
  } finally {
    clearTimeout(timer);
  }
}
