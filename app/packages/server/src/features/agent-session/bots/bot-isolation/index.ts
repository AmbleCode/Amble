export { createBotPlacementService } from "./service.js";
export type { PlacementControlResult, BotPlacementPorts, BotPlacementService } from "./service.js";
export { createCloudBackend } from "./cloud-backend.js";
export type { BotComputeRuntimePort, CloudBotGatePorts } from "./cloud-backend.js";
export { createContainerBackend } from "./container-backend.js";
export type { ContainerProbePort } from "./container-backend.js";
export { createHostBackend } from "./host-backend.js";
export type { HostBotWorkspacePort } from "./host-backend.js";
export { sanitizeBotEnv } from "./env.js";
export { DEFAULT_EGRESS_POLICY } from "./types.js";
export type {
  BackendAvailability,
  BackendEnsureInput,
  BackendEnsureResult,
  BackendInstance,
  BotPlacement,
  EgressPolicy,
  IsolatedBackendKind,
  PlacementBackendKind,
  PlacementFallback,
  PlacementFallbackReason,
  PlacementRequest,
  PlacementResult,
  BotPlacementBackend,
} from "./types.js";

/** Proposed `server_info.features` key (optional, additive). */
export const SONG_BOT_ISOLATION_FEATURE = "songBotIsolation";
/** Proposed host setting key; default true. */
export const ISOLATE_CHORDS_BOTS_SETTING = "chordsBotsOnOwnComputer";
export { BOT_CLOUD_DESKTOP_FEATURE } from "./desktop-session.js";
export type {
  BotDesktopFrame,
  BotDesktopEnsureResult,
  BotDesktopOpenResult,
  BotDesktopSessionPort,
  BotDesktopStatus,
  BotDesktopUnavailableReason,
} from "./desktop-session.js";
export { createFakeDesktop } from "./fake-desktop.js";
export type { FakeDesktop } from "./fake-desktop.js";
export { createBotDesktopService, BotDesktopDeniedError } from "./desktop-service.js";
export { chooseBotDesktopSession } from "./desktop-broker-client.js";
