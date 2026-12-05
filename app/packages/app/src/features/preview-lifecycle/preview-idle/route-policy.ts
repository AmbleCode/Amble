import { previewIdleTimeoutMs, type PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";

export interface PreviewInactivityPolicy {
  /** Identity belongs to the retained viewer/tab/runtime, not a saved connection. */
  ownerIdentity: string;
  confirmedRoute: "local" | "relay" | null;
  timeoutMs: number | null;
}

/**
 * Compose only established route observations from the existing admitted owner.
 * null means unresolved, not Local. The caller fences retired/late observations
 * before this pure function; no socket, registry, authority or timer is created.
 */
export function resolvePreviewInactivityPolicy(
  observation: {
    ownerIdentity: string;
    establishedRoute: "local" | "relay" | null;
    idleSettings?: PreviewIdleSettings;
  },
  previous?: PreviewInactivityPolicy,
): PreviewInactivityPolicy {
  const confirmedRoute =
    observation.establishedRoute ??
    (previous?.ownerIdentity === observation.ownerIdentity ? previous.confirmedRoute : null);
  return {
    ownerIdentity: observation.ownerIdentity,
    confirmedRoute,
    timeoutMs: previewIdleTimeoutMs(confirmedRoute, observation.idleSettings),
  };
}
