// Stand-ins for shared modules whose job Amble does elsewhere: hosted sign-in renewal, leaving an
// organization, the shared query client and live socket, and the organization context. Each keeps
// its shape so shared screens need no edit, and does nothing Amble does not do.
import { queryClient } from "@/data/query-client";

export { queryClient };
import type { QueryKey } from "@tanstack/react-query";
import type { DirectoryAppEntry } from "../upstream/base/mobile/src/api/generated/model";
import { notAvailable } from "./errors";
import { principal } from "./principal";

type Listener = () => void;
const none = () => () => undefined;

// Hosted sign-in renewal: never needed.
export const onRenewalNeedsClick: (listener: (signIn: string) => void) => () => void = none;
export const onRenewed: (listener: Listener) => () => void = none;
export function renewOnce(renew: () => Promise<void>): Promise<void> {
  return renew();
}

// Organizations: there are none to lose.
export const onOrganizationGone: (listener: Listener) => () => void = none;

// The shared query client is the app's own.
export function readAgain(...prefixes: QueryKey[]): void {
  for (const queryKey of prefixes) void queryClient.invalidateQueries({ queryKey });
}
export function readAllAgain(_options?: { except?: QueryKey[] }): void {
  void queryClient.invalidateQueries();
}

/** Live updates come from the host's pushes and bounded polling (`live.ts`), not a socket. */
export function startLiveUpdates(): () => void {
  return () => undefined;
}

export interface BotContext {
  personal: boolean;
  admin: boolean;
  offers?: { isolatedBots: boolean; hostedSignIn?: boolean };
  organizationName?: string;
}

/** One person, the Owner: personal, and an admin exactly when the host lets them manage Bots. */
export function useBotContext(_enabled: boolean): BotContext {
  return {
    personal: true,
    admin: principal().canManage,
    offers: { isolatedBots: false, hostedSignIn: false },
  };
}

export async function loadPublished(_botId: string): Promise<null> {
  return null;
}
export async function everyTeam(): Promise<never[]> {
  return [];
}
export async function loadDestinations(_botId: string): Promise<never[]> {
  return [];
}

// The app directory: Amble connects apps as host connections, so there is no directory to browse.
export async function searchDirectory(_term: string): Promise<DirectoryAppEntry[]> {
  return [];
}
export async function directoryPage(_search: string, _cursor?: string) {
  return { entries: [] as DirectoryAppEntry[], nextCursor: null, total: 0 };
}
/** Nothing in the directory can be pressed: there is none, and apps are added in Amble's settings. */
export async function pressDirectory(
  _entry: DirectoryAppEntry,
  _mode: "connect" | "request",
  _returnTo?: string,
): Promise<never> {
  throw notAvailable("Adding an app from a directory");
}
export async function requestedApps(): Promise<Set<string>> {
  return new Set();
}
