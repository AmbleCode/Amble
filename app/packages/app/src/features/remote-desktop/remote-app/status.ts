import type { StreamEncoder } from "@getpaseo/protocol/remote-desktop";

/** Shared viewer status for the web/Electron and native `remote-app` viewers. */
export type RemoteAppStatus =
  | { phase: "connecting" }
  | { phase: "ready"; encoder: StreamEncoder; softwareFallback: boolean }
  | { phase: "reconnecting" }
  | { phase: "error"; code: string };
