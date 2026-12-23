// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit-notifier),
// dashboard/api/watch_tools.py at 44945323934240750135a972182239446e792842.
// Modified by Amble: carried on the Watch's own session with the computer, never through a hosted relay.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { grantResult, WatchGrantRegistry } from "./grants.js";

export { WatchGrantRegistry } from "./grants.js";

// One registry per computer: every session of a computer shares its agent manager, and a grant
// is looked up by the device that holds it.
const registries = new WeakMap<object, WatchGrantRegistry>();
export function watchGrantRegistryFor(host: object): WatchGrantRegistry {
  let registry = registries.get(host);
  if (!registry) registries.set(host, (registry = new WatchGrantRegistry()));
  return registry;
}

export interface WatchCallsSessionOptions {
  registry: WatchGrantRegistry;
  /** The device this session belongs to. Grants are never visible to another device. */
  principal(): string;
  /** Read again for every request: the owner can switch the Watch off while it is connected. */
  allowed(): boolean;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

type Request = Extract<SessionInboundMessage, { type: "watch.call.request" }>;

/** `watch.call.*`: a call grant and its end. The toggle (or a full device) is the whole authority. */
export class WatchCallsSession {
  constructor(private readonly options: WatchCallsSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (msg.type !== "watch.call.request") return undefined;
    this.run(msg, source);
    return Promise.resolve();
  }

  /** The device was revoked or lost access: every grant it held ends. */
  endAll(): void {
    this.options.registry.revokeAll(this.options.principal());
  }

  private run(msg: Request, source?: object): void {
    const { options } = this;
    let grant = null;
    let revoked: boolean | null = null;
    let error: string | null = null;
    // Checked here as well as at the door: access can change between the two.
    if (!options.allowed()) error = "WATCH_CALL_DENIED";
    else if (msg.call.op === "grant") {
      const issued = options.registry.issue(options.principal(), msg.call);
      if (issued.ok) grant = grantResult(issued.grant);
      else error = issued.error;
    } else revoked = options.registry.revoke(options.principal(), msg.call.grantId);
    options.emitForSource(
      {
        type: "watch.call.response",
        payload: { requestId: msg.requestId, grant, revoked, error },
      },
      source,
    );
  }
}
