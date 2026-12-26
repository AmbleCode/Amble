import type { IdentityColorName } from "@/styles/identity-colors";

/** Desktop-local contract. Never exposed through the remote host protocol. */
export type BrowserProfileColor = IdentityColorName;

export interface BrowserIdentity {
  id: string;
  name: string;
  /** Named profiles carry an identity colour; Default and older hosts omit it. */
  color?: BrowserProfileColor | null;
  partition: string;
  activeTabs: number;
}

export interface CookieOmission {
  reason: string;
  count: number;
}

export interface CookieImportReview {
  token: string;
  profileId: string;
  domains: { domain: string; count: number }[];
  omissions: CookieOmission[];
  expiresAt: number;
}

export type BrowserProfilesRequest =
  | { action: "list" }
  | { action: "resolve"; profileId: string }
  | { action: "create"; name: string; color?: BrowserProfileColor }
  | { action: "rename"; profileId: string; name: string; color?: BrowserProfileColor }
  | { action: "clone"; profileId: string; name: string; confirmCookiesOnly: true }
  | { action: "delete"; profileId: string; confirm: true }
  | { action: "clear-data"; profileId: string; confirm: true }
  | { action: "review-import"; profileId: string }
  | { action: "apply-import"; token: string; domains: string[]; confirmReplace: true };

export type BrowserProfilesData =
  | { kind: "profiles"; profiles: BrowserIdentity[] }
  | { kind: "profile"; profile: BrowserIdentity; omissions?: CookieOmission[] }
  | { kind: "deleted"; profileId: string }
  | { kind: "cleared"; profileId: string }
  | { kind: "review"; review: CookieImportReview }
  | { kind: "imported"; count: number; domains: string[] }
  | { kind: "cancelled" };

export type BrowserProfilesResponse =
  | { ok: true; data: BrowserProfilesData }
  | { ok: false; code: string; message: string };

export interface BrowserProfilesBridge {
  request(input: BrowserProfilesRequest): Promise<BrowserProfilesResponse>;
}

export type BrowserProfileGuestSwitchRequest =
  | {
      action: "prepare";
      token: string;
      browserId: string;
      serverId: string;
      workspaceId: string;
      webContentsId: number;
      previousWebContentsId: number | null;
    }
  | { action: "commit" | "cancel" | "finish"; token: string };

export class BrowserProfilesError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function profileError(code: string, message: string): never {
  throw new BrowserProfilesError(code, message);
}
