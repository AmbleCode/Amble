// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { nativeWebSocketFactory } from "@getpaseo/client/internal/daemon-client-websocket-transport";
import type { WebSocketFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import { createRelayQuotaReasonWebSocketFactory } from "./websocket-quota-reason";

export function createAppWebSocketFactory(): WebSocketFactory {
  return createRelayQuotaReasonWebSocketFactory(nativeWebSocketFactory);
}
