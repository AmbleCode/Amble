/**
 * Composition of the Tracking service from existing owners. Nothing here is new authority: the public
 * reader, the connections service, the Bot's browser (computer actions), the live-browser help request,
 * the run audit and the chat notification are all passed in by the Bots composition.
 */
import type {
  SongComputerAction,
  SongComputerActionResult,
} from "@getpaseo/protocol/song-computer";
import type {
  SongConnectionsRequest,
  SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import type { BotsRunInitiator } from "../run-audit/index.js";
import { BotsTrackingService, type TrackingPorts } from "./service.js";
import { FileTrackingStore } from "./store.js";
import { createBrowserRoute, createConnectionRoute, createSignInHandoff } from "./routes.js";

export interface BotsTrackingHostPorts<
  Resolved extends { target: { dotId: string; workspaceId: string } },
> {
  directory: string;
  authorizeBot: TrackingPorts["authorizeBot"];
  /** The host-owned public page reader (the one `read_bot_public_sources` uses; two concurrent reads). */
  readPage(
    url: string,
    options: { signal?: AbortSignal; authorize(): Promise<boolean> },
  ): Promise<{ url: string; text: string }>;
  /** The Bot's own granted browser (`computer-actions`). */
  computer: {
    resolve(agentId: string): Promise<Resolved | null>;
    action(
      resolved: Resolved,
      action: SongComputerAction,
      signal: AbortSignal,
    ): Promise<SongComputerActionResult>;
  };
  /** The Connections service with Owner access bound by the composition. */
  connections: {
    execute(request: SongConnectionsRequest, signal: AbortSignal): Promise<SongConnectionsResult>;
  };
  /** The existing live-browser help request (the Owner signs in in the Bot's browser view). */
  requestHelp(botId: string, initiator: BotsRunInitiator, reason: string): Promise<void>;
  notify: TrackingPorts["notify"];
  audit: TrackingPorts["audit"];
  log?: TrackingPorts["log"];
}

export function createBotsTrackingHost<
  Resolved extends { target: { dotId: string; workspaceId: string } },
>(ports: BotsTrackingHostPorts<Resolved>) {
  const browser = {
    resolve: ports.computer.resolve,
    action: ports.computer.action,
  };
  const service = new BotsTrackingService({
    store: new FileTrackingStore(ports.directory),
    authorizeBot: ports.authorizeBot,
    access: {
      readPublic: (botId, url, signal) =>
        ports.readPage(url, { signal, authorize: () => ports.authorizeBot(botId) }),
      readConnection: createConnectionRoute({
        execute: ports.connections.execute,
        target: async (agentId) => {
          const resolved = await ports.computer.resolve(agentId);
          return resolved
            ? {
                agentId,
                dotId: resolved.target.dotId,
                workspaceId: resolved.target.workspaceId,
              }
            : null;
        },
      }),
      readBrowser: createBrowserRoute(browser),
    },
    notify: ports.notify,
    audit: ports.audit,
    requestSignIn: createSignInHandoff({ ...browser, requestHelp: ports.requestHelp }),
    ...(ports.log ? { log: ports.log } : {}),
  });
  return { service };
}
