/** Non-secret presentation protocol. Host transports have their own admitted channel. */
export const STUDIO_CHANNEL = "amble.studio" as const;
export const STUDIO_VERSION = 1 as const;
export type StudioTheme = "light" | "dark" | "high-contrast" | "high-contrast-light";
export interface StudioEnvelope {
  channel: typeof STUDIO_CHANNEL;
  version: typeof STUDIO_VERSION;
  sessionId: string;
}
export interface StudioBootTransportIdentity {
  sessionId: string;
  channelId: string;
  generation: number;
}
export type StudioHostMessage = StudioEnvelope &
  (
    | {
        kind: "initialize";
        route: string;
        visible: boolean;
        theme: StudioTheme;
        transport?: StudioBootTransportIdentity;
      }
    | { kind: "visibility"; visible: boolean }
    | { kind: "theme"; theme: StudioTheme }
    | { kind: "navigate"; route: string }
    | { kind: "connection"; transport: StudioBootTransportIdentity | null }
    | { kind: "dispose" }
  );
export type StudioClientMessage = StudioEnvelope &
  ({ kind: "ready" } | { kind: "route"; route: string } | { kind: "connect" });

export function parseStudioTransportIdentity(
  raw: unknown,
  sessionId: string,
): StudioBootTransportIdentity | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as StudioBootTransportIdentity;
  return value.sessionId === sessionId &&
    typeof value.channelId === "string" &&
    /^[A-Za-z0-9_-]{1,128}$/u.test(value.channelId) &&
    Number.isSafeInteger(value.generation) &&
    value.generation >= 0
    ? { sessionId, channelId: value.channelId, generation: value.generation }
    : null;
}

export function isStudioRoute(value: unknown): value is string {
  // Expo internal paths only. Invitations/account callbacks use their existing owner,
  // never a route carrying a credential, fragment or external URL. Remote desktop
  // has one bounded public host selector; it cannot request capture or carry auth.
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/")) return false;
  if (/^\/remote-desktop\?serverId=[A-Za-z0-9_-]{1,256}$/u.test(value)) return true;
  if (
    /[%?#\\\s]/u.test(value) ||
    Array.from(value).some((character) => character.charCodeAt(0) < 32) ||
    value.includes("//")
  )
    return false;
  if (value.split("/").some((segment) => segment === "." || segment === "..")) return false;
  return /^\/[A-Za-z0-9_./~-]*$/u.test(value);
}

export function isStudioTheme(value: unknown): value is StudioTheme {
  return (
    value === "light" ||
    value === "dark" ||
    value === "high-contrast" ||
    value === "high-contrast-light"
  );
}

function envelope(value: unknown, sessionId: string): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as StudioEnvelope).channel === STUDIO_CHANNEL &&
    (value as StudioEnvelope).version === STUDIO_VERSION &&
    (value as StudioEnvelope).sessionId === sessionId
  );
}

export function parseStudioHostMessage(
  value: unknown,
  sessionId: string,
): StudioHostMessage | null {
  if (!envelope(value, sessionId)) return null;
  switch (value.kind) {
    case "initialize": {
      const transport = parseStudioTransportIdentity(value.transport, sessionId);
      if (value.transport !== undefined && !transport) return null;
      return isStudioRoute(value.route) &&
        typeof value.visible === "boolean" &&
        isStudioTheme(value.theme)
        ? {
            channel: STUDIO_CHANNEL,
            version: STUDIO_VERSION,
            sessionId,
            kind: value.kind,
            route: value.route,
            visible: value.visible,
            theme: value.theme,
            ...(transport ? { transport } : {}),
          }
        : null;
    }
    case "visibility":
      return typeof value.visible === "boolean"
        ? {
            channel: STUDIO_CHANNEL,
            version: STUDIO_VERSION,
            sessionId,
            kind: value.kind,
            visible: value.visible,
          }
        : null;
    case "theme":
      return isStudioTheme(value.theme)
        ? {
            channel: STUDIO_CHANNEL,
            version: STUDIO_VERSION,
            sessionId,
            kind: value.kind,
            theme: value.theme,
          }
        : null;
    case "navigate":
      return isStudioRoute(value.route)
        ? {
            channel: STUDIO_CHANNEL,
            version: STUDIO_VERSION,
            sessionId,
            kind: value.kind,
            route: value.route,
          }
        : null;
    case "connection": {
      const transport = parseStudioTransportIdentity(value.transport, sessionId);
      return transport || value.transport === null
        ? {
            channel: STUDIO_CHANNEL,
            version: STUDIO_VERSION,
            sessionId,
            kind: "connection",
            transport,
          }
        : null;
    }
    case "dispose":
      return { channel: STUDIO_CHANNEL, version: STUDIO_VERSION, sessionId, kind: value.kind };
    default:
      return null;
  }
}

export function parseStudioClientMessage(
  value: unknown,
  sessionId: string,
): StudioClientMessage | null {
  if (!envelope(value, sessionId)) return null;
  if (value.kind === "ready")
    return { channel: STUDIO_CHANNEL, version: STUDIO_VERSION, sessionId, kind: "ready" };
  if (value.kind === "connect")
    return { channel: STUDIO_CHANNEL, version: STUDIO_VERSION, sessionId, kind: "connect" };
  return value.kind === "route" && isStudioRoute(value.route)
    ? {
        channel: STUDIO_CHANNEL,
        version: STUDIO_VERSION,
        sessionId,
        kind: "route",
        route: value.route,
      }
    : null;
}
