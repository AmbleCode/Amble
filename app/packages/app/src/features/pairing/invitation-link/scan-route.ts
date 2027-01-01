import { isLocalPairingLink } from "./local-link";
import { parseRelayInvitationLink, relayWebFragment } from "./relay-link";

const MAX_SCAN_LENGTH = 8192;
const DEEP_LINK = /^(?:amble|lyre)(?:-foundation)?:\/\/(pair|preview|team)#/i;

/**
 * What the in-app QR scanner should do with one decoded payload.
 *
 * - `owner`: the existing owner-pairing path (`#offer=`, `#connect=`, `relay://`).
 *   Kept byte-for-byte as the scanner accepted it before invitations were added.
 *   The local QR (`amble://owner-lan#invite=`) is an owner link too.
 * - `preview`: a `amble://preview#invite=`/`#teaminvite=` link. It opens the
 *   existing `/preview` accept screen, as the native deep-link entry does.
 * - `landing`: a shared `https` invitation link. It opens its review/accept route
 *   and never enrolls on sight.
 * - `unrecognized`: anything else, including a malformed invitation fragment.
 *
 * The payload is never echoed; callers show a fixed message for `unrecognized`.
 */
export type ScanRoute =
  | { kind: "ignore" }
  | { kind: "owner"; url: string }
  | { kind: "preview"; fragment: string }
  | { kind: "landing"; fragment: string }
  | { kind: "unrecognized" };

export function classifyScan(data: unknown): ScanRoute {
  const raw = typeof data === "string" ? data.trim() : "";
  if (!raw) return { kind: "ignore" };
  if (raw.length > MAX_SCAN_LENGTH) return { kind: "unrecognized" };

  if (isLocalPairingLink(raw)) return { kind: "owner", url: raw };
  if (raw.includes("#offer=") || raw.includes("#connect=") || raw.startsWith("relay://"))
    return { kind: "owner", url: raw };

  const webFragment = relayWebFragment(raw);
  if (webFragment) {
    return parseRelayInvitationLink(raw).status === "invalid"
      ? { kind: "unrecognized" }
      : { kind: "landing", fragment: webFragment };
  }

  const deepLink = DEEP_LINK.exec(raw);
  if (!deepLink) return { kind: "unrecognized" };
  const parsed = parseRelayInvitationLink(raw);
  if (parsed.status === "invalid") return { kind: "unrecognized" };
  const fragment = raw.slice(raw.indexOf("#") + 1);
  if (fragment.startsWith("invite=") || fragment.startsWith("teaminvite="))
    return { kind: "preview", fragment };
  // A team invite is only ever reviewed first, on the invitation page.
  if (fragment.startsWith("member=")) return { kind: "landing", fragment };
  return { kind: "unrecognized" };
}

/** Frames of one unrecognized code arrive continuously; notify at most this often. */
export const UNRECOGNIZED_SCAN_COOLDOWN_MS = 3000;

/** True when an unrecognized scan should be reported now rather than skipped as a repeat. */
export function shouldReportUnrecognized(lastReportedAt: number | null, now: number): boolean {
  return lastReportedAt === null || now - lastReportedAt >= UNRECOGNIZED_SCAN_COOLDOWN_MS;
}
