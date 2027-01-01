import type { Href } from "expo-router";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { isTeamInviteExpired } from "@getpaseo/protocol/team-access";
import { decodeTeamInvite } from "@getpaseo/protocol/team-member";
import { parseClientPreviewInvitation } from "@/features/mobile-viewer/client-preview/invitation";
import { parseTeamInvitation } from "@/features/mobile-viewer/client-preview/team-invitation";

/**
 * Relay links are the shareable, clickable form of an invitation. The host
 * offer, invitation code and (for teams) expiry all live in the URL fragment so
 * the value never reaches the landing host in a request. The custom scheme
 * (`lyre://`) is retained for QR codes and native deep links.
 *
 * The landing route ships in the web app, which is deployed at
 * `app.amblecode.com` (`deploy/browser/wrangler.toml`). Override the origin
 * with `EXPO_PUBLIC_RELAY_LINK_ORIGIN` when deploying elsewhere.
 */
const configuredOrigin = process.env.EXPO_PUBLIC_RELAY_LINK_ORIGIN?.trim();
export const RELAY_LINK_ORIGIN = configuredOrigin || "https://app.amblecode.com";
export const RELAY_LINK_PATH = "/join";
export const RELAY_LINK_URL = `${RELAY_LINK_ORIGIN}${RELAY_LINK_PATH}`;
export function relayDesktopDownloadUrl(version: string): string {
  const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!stableVersion || stableVersion[0] !== version) {
    throw new Error("DESKTOP_DOWNLOAD_VERSION_INVALID");
  }
  return `https://github.com/AmbleCode/amble-releases/releases/download/v${version}/Amble-Foundation-Setup-${version}-x64.exe`;
}

/**
 * The direct Windows installer for the person who just scanned a pairing QR.
 *
 * `Amble-Setup.exe` is the stable public filename, documented in
 * `docs/releases/permanent-download-links.md`. Release staging checks the
 * versioned producer artifact, then publishes those exact bytes once under this
 * name. Existing clients retain this URL through the naming transition.
 *
 * The alias is a property of the *published release*, not of this file. The
 * producer that must emit it is `stageDesktopUpdateRelease` in
 * `scripts/foundation-desktop-updates.mjs`, published by
 * `.github/workflows/foundation-desktop-release.yml`. A release published by any
 * other path (0.1.4 was) will not carry the alias and this URL will 404 — that is
 * a missing asset to publish, not a URL to re-point. Do not "fix" a 404 here by
 * substituting the versioned asset name: that silently pins the link to one
 * release and is wrong from the next one onward. `RELAY_RELEASES_URL` is the
 * version-agnostic route that always resolves.
 */
export const RELAY_DESKTOP_DOWNLOAD_URL =
  "https://github.com/AmbleCode/amble-releases/releases/latest/download/Amble-Setup.exe";
export const RELAY_RELEASES_URL = "https://github.com/AmbleCode/amble-releases/releases";

const FRAGMENT_KEYS = ["offer", "invite", "teaminvite", "member"] as const;
type RelayFragmentKey = (typeof FRAGMENT_KEYS)[number];

const MAX_LINK_LENGTH = 8192;
const HTTPS_SCHEME = /^https:\/\//i;

export type RelayInvitationKind = "owner" | "viewer" | "team" | "member";

export interface RelayInvitationLink {
  kind: RelayInvitationKind;
  /** The value after `#`, e.g. `offer=...`. */
  fragment: string;
  /** The `lyre://` link the desktop and mobile clients handle. */
  deepLink: string;
  /** The https link a person can click. */
  webLink: string;
}

export type ParsedRelayLink =
  | { status: "valid"; invitation: RelayInvitationLink }
  | { status: "expired"; invitation: RelayInvitationLink }
  | { status: "invalid" };

function fragmentKeyOf(fragment: string): RelayFragmentKey | null {
  for (const key of FRAGMENT_KEYS) if (fragment.startsWith(`${key}=`)) return key;
  return null;
}

function authorityFor(key: RelayFragmentKey): "pair" | "preview" | "team" {
  if (key === "member") return "team";
  return key === "invite" || key === "teaminvite" ? "preview" : "pair";
}

function kindFor(key: RelayFragmentKey): RelayInvitationKind {
  if (key === "offer") return "owner";
  if (key === "teaminvite") return "team";
  if (key === "member") return "member";
  return "viewer";
}

function buildInvitation(key: RelayFragmentKey, fragment: string): RelayInvitationLink {
  return {
    kind: kindFor(key),
    fragment,
    deepLink: `lyre://${authorityFor(key)}#${fragment}`,
    webLink: `${RELAY_LINK_ORIGIN}${RELAY_LINK_PATH}#${fragment}`,
  };
}

/**
 * Validate a fragment against the same parser the enrollment path uses. Owner
 * offers must be `amble-owner-v1` connection offers, viewer links must be app
 * invitations, and team links must be team envelopes. Nothing else is linkable.
 */
function validateFragment(key: RelayFragmentKey, input: string, now: number): "valid" | "expired" {
  if (key === "offer") {
    parseOwnerInvitation(input);
    return "valid";
  }
  if (key === "member") {
    // Only the account service knows whether the code is still good.
    decodeTeamInvite(input.slice(input.indexOf("member=") + "member=".length));
    return "valid";
  }
  if (key === "invite") {
    parseClientPreviewInvitation(input);
    return "valid";
  }
  const team = parseTeamInvitation(input);
  return isTeamInviteExpired(team.expiresAt, now) ? "expired" : "valid";
}

/** The deep link equivalent of a bare fragment, or `null` when unrecognized. */
export function relayDeepLinkFromFragment(fragment: string): string | null {
  const key = fragmentKeyOf(fragment);
  if (!key) return null;
  return `lyre://${authorityFor(key)}#${fragment}`;
}

/**
 * Parse a complete link (custom scheme or https) or a bare fragment. The
 * fragment is bounded and the payload is schema-validated; no other part of the
 * input is trusted.
 */
export function parseRelayInvitationLink(input: string, now: number = Date.now()): ParsedRelayLink {
  const value = input.trim();
  if (!value || value.length > MAX_LINK_LENGTH) return { status: "invalid" };
  const hashIndex = value.indexOf("#");
  const fragment = hashIndex === -1 ? value : value.slice(hashIndex + 1);
  const key = fragmentKeyOf(fragment);
  if (!key) return { status: "invalid" };

  const scheme = /^((?:lyre|amble)(?:-foundation)?):\/\/(pair|preview|team)#/.exec(value);
  if (scheme && scheme[2] !== authorityFor(key)) return { status: "invalid" };

  try {
    const status = validateFragment(key, input, now);
    const invitation = buildInvitation(key, fragment);
    return status === "expired"
      ? { status: "expired", invitation }
      : { status: "valid", invitation };
  } catch {
    return { status: "invalid" };
  }
}

/** Parse the `#` parameter Expo Router hands the landing route. */
export function parseRelayLinkParam(
  param: string | string[] | undefined,
  now: number = Date.now(),
): ParsedRelayLink | { status: "missing" } {
  if (param === undefined || param === "") return { status: "missing" };
  if (typeof param !== "string") return { status: "invalid" };
  const deepLink = relayDeepLinkFromFragment(param);
  if (!deepLink) return { status: "invalid" };
  return parseRelayInvitationLink(deepLink, now);
}

/**
 * The fragment a mounted route should read, whether the router exposed it as
 * the `#` parameter or it is only in `location.hash`. Every route that can be
 * the first one a shared link reaches — the landing route, the startup route
 * and the unmatched route — resolves it here, so none of them can quietly lose
 * an invitation.
 */
export function readRelayFragment(
  param: string | string[] | undefined,
  locationHash?: string,
): string | string[] | undefined {
  if (typeof param === "string" && param) return param;
  if (locationHash) return locationHash.replace(/^#/, "");
  return param;
}

/**
 * The invitation fragment of an `https` relay link, whatever path carries it.
 *
 * `/join` is the canonical shareable path, but it is not the only one that
 * exists: the daemon and CLI pairing QR put the offer at the origin root
 * (`encodeOfferToFragmentUrl`), and links printed by earlier releases stay
 * valid. Recognizing the fragment on any `https` link keeps those working
 * instead of dropping the person on a dead route. Only the fragment is
 * returned, and only after the bounded key check, so no path, query or
 * credential word is trusted.
 */
export function relayWebFragment(url: string | null | undefined): string | null {
  if (!url) return null;
  const value = url.trim();
  if (!HTTPS_SCHEME.test(value) || value.length > MAX_LINK_LENGTH) return null;
  const hashIndex = value.indexOf("#");
  if (hashIndex === -1) return null;
  const fragment = value.slice(hashIndex + 1);
  return fragmentKeyOf(fragment) ? fragment : null;
}

/**
 * The in-app route that resolves a fragment. Every owner of a relay link — the
 * landing route, the startup route, the URL dispatcher and the unmatched route —
 * builds the destination here, so they cannot disagree about where an
 * invitation is resolved.
 *
 * The fragment is appended to the path rather than passed as a router param:
 * the router percent-encodes a param value, which turns `offer=<code>` into an
 * unreadable invitation. The fragment charset is base64url plus `=`, so it
 * needs no escaping.
 */
export function relayLandingHref(fragment: string): Href {
  return `${RELAY_LINK_PATH}#${fragment}` as Href;
}

/** Every path that resolves an invitation fragment rather than enrolling on sight. */
export const RELAY_ACCEPT_PATHS = [RELAY_LINK_PATH] as const;

/** The https form of a deep link, or `null` when the deep link is not an invitation. */
export function relayWebLinkFromDeepLink(deepLink: string): string | null {
  const parsed = parseRelayInvitationLink(deepLink);
  return parsed.status === "invalid" ? null : parsed.invitation.webLink;
}

/**
 * True for a phone/tablet browser. The QR now encodes the https landing link,
 * so a scan lands here; mobile must still be offered the `lyre://` deep link
 * (which the mobile app handles) instead of the desktop installer.
 */
export function isMobileBrowser(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

/**
 * A link worth copying. Recognized invitations become https links; local-only
 * links (LAN pin/verification) are returned unchanged so no scheme-agnostic
 * behaviour is lost.
 */
export function shareableInvitationLink(deepLink: string): string {
  return relayWebLinkFromDeepLink(deepLink) ?? deepLink;
}
