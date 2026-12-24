// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { defaultWebSocketFactory } from "@amble/client/internal/daemon-client-websocket-transport";
import type { WebSocketFactory } from "@amble/client/internal/daemon-client-transport-types";

export function createAppWebSocketFactory(): WebSocketFactory {
  return defaultWebSocketFactory;
}
