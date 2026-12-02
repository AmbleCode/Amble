/** Host-private accounting provenance. Never parse this from a client message. */
export type AttestedViewingRoute =
  | "local-ipc"
  | "local-loopback"
  | "lan"
  | "overlay"
  | "relay"
  | "direct-wan"
  | "unknown";

/** Permission/plan eligibility is deliberately independent from time exemption. */
export function isUnmeteredViewingRoute(route: unknown): boolean {
  return route === "local-ipc" || route === "local-loopback" || route === "lan";
}

/**
 * Whether time on this route counts against the plan's monthly viewing hours. Only traffic Amble
 * carries (the relay) or cannot classify is counted: a user's own overlay network or a direct
 * connection costs Amble nothing, and Free keeps those. This is separate from
 * `isUnmeteredViewingRoute`, which also decides relay eligibility and RTC scope.
 */
export function isTimeMeteredViewingRoute(route: unknown): boolean {
  return !(isUnmeteredViewingRoute(route) || route === "overlay" || route === "direct-wan");
}

/** Only PrivatePreviewHost's trusted ingress labels may call this adapter. */
export function privatePreviewViewingRoute(transport?: string): AttestedViewingRoute {
  if (transport === "local") return "local-ipc";
  if (transport === "direct") return "lan";
  if (transport === "relay") return "relay";
  return "unknown";
}

/** The physical socket owns this fact; hello/ICE/credential fields cannot set it. */
export function resolveAttestedViewingRoute(input: {
  peer: "local_ipc" | "loopback" | "external";
  external: boolean;
  transport?: "relay" | "hub";
  attestedRoute?: AttestedViewingRoute;
}): AttestedViewingRoute {
  if (input.transport === "relay") return "relay";
  if (input.transport === "hub") return "unknown";
  if (!input.external) {
    if (input.peer === "local_ipc") return "local-ipc";
    if (input.peer === "loopback") return "local-loopback";
    return "unknown";
  }
  const route = input.attestedRoute;
  // Virtual channels inherit this fact only after the physical ingress checks.
  if (route === "local-ipc") return input.peer === "local_ipc" ? route : "unknown";
  if (route === "local-loopback") return input.peer === "loopback" ? route : "unknown";
  return route === "lan" || route === "overlay" || route === "relay" || route === "direct-wan"
    ? route
    : "unknown";
}
