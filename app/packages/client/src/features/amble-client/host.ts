import { type OwnedSubscription, type SubscriptionObserver } from "../../connection/index.js";
import { type ServerInfoStatusPayload } from "@getpaseo/protocol/messages";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { type DaemonTransport } from "../../daemon-client-transport.js";
import { createSingleFlight } from "../../single-flight.js";
import type {
  CorrelatedResponsePayload,
  CorrelatedResponseType,
  ConnectionState,
} from "../../daemon-client.js";

export interface DesktopBitrateJob {
  maxBitrateKbps: number | null;
  resolve(value: CorrelatedResponsePayload<"stream.desktop.bitrate.response">): void;
  reject(reason: unknown): void;
}

export interface DesktopBitrateUpdate {
  queued?: DesktopBitrateJob;
}

/** Request path and connection state that DaemonClient implements; the Amble RPC layers below call only these. */
export abstract class AmbleClientHost {
  protected abstract transport: DaemonTransport | null;
  protected abstract connectionState: ConnectionState;
  protected abstract lastServerInfoMessage: ServerInfoStatusPayload | null;
  abstract subscribeRawMessages(handler: (message: SessionOutboundMessage) => void): () => void;
  protected abstract sendSessionMessage(message: SessionInboundMessage): void;
  protected abstract sendRequest<T>(params: {
    requestId: string;
    message: SessionInboundMessage;
    timeout?: number;
    select: (msg: SessionOutboundMessage) => T | null;
    options?: { skipQueue?: boolean };
    /** Sends the request in another form, such as a binary frame; defaults to `message`. */
    transmit?: () => Promise<void>;
  }): Promise<T>;
  protected abstract sendCorrelatedSessionRequest<
    TResponseType extends CorrelatedResponseType,
    TResult = CorrelatedResponsePayload<TResponseType>,
  >(params: {
    requestId?: string;
    message: { type: SessionInboundMessage["type"] } & Record<string, unknown>;
    responseType: TResponseType;
    timeout?: number;
    selectPayload?: (payload: CorrelatedResponsePayload<TResponseType>) => TResult | null;
  }): Promise<TResult>;
  protected abstract sendNamespacedCorrelatedSessionRequest<
    TResponseType extends CorrelatedResponseType,
    TResult = CorrelatedResponsePayload<TResponseType>,
  >(params: {
    requestId?: string;
    message: { type: Extract<SessionInboundMessage["type"], `${string}.request`> } & Record<
      string,
      unknown
    >;
    timeout?: number;
    selectPayload?: (payload: CorrelatedResponsePayload<TResponseType>) => TResult | null;
  }): Promise<TResult>;
  protected abstract sendSessionMessageStrict(message: SessionInboundMessage): Promise<void>;
  protected abstract observe<T extends CorrelatedResponseType>(
    responseType: T,
    message: { type: SessionInboundMessage["type"] } & Record<string, unknown>,
    options?: {
      requestId?: string;
      timeout?: number;
      signal?: AbortSignal;
      validateSnapshot?: (payload: CorrelatedResponsePayload<T>) => void;
      /** Throws before any request is sent when this host cannot serve the observation. */
      admit?: () => void;
    },
    initialObserver?: SubscriptionObserver<
      CorrelatedResponsePayload<T> & { subscriptionId: string }
    >,
  ): OwnedSubscription<CorrelatedResponsePayload<T>>;
  protected abstract createRequestId(requestId?: string): string;
  abstract getLastServerInfoMessage(): ServerInfoStatusPayload | null;
  /** Feature flags to reject a call on; throws the transport error without a connected host. */
  abstract hostFeatures(): ServerInfoStatusPayload["features"];

  protected readonly remoteModelSelectionsFlight = createSingleFlight();
  protected readonly desktopBitrateSessions = new Map<string, DaemonTransport>();
  protected readonly desktopBitrateUpdates = new Map<string, DesktopBitrateUpdate>();
}

// COMPAT(usageAgentScope): added with ADR-0058, remove after 2027-04-30. The
// protocol beta is assigned at integration; beta.107 is claimed by a branch
// still in flight. Without it a host ignores agentId and answers with every report,
// so a client must keep resolving the report id itself. See ADR-0058.
export function supportsUsageAgentScope(features: ServerInfoStatusPayload["features"]): boolean {
  return features?.usageAgentScope === true;
}
