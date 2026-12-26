// Stand-ins for shared modules whose job Amble does elsewhere: hosted sign-in renewal, leaving an
// organization, the shared query client and live socket, and the organization context. Each keeps
// its shape so shared screens need no edit, and does nothing Amble does not do.
import { queryClient } from "@/data/query-client";

export { queryClient };
import type { QueryKey } from "@tanstack/react-query";
import type { DirectoryAppEntry } from "../upstream/base/mobile/src/api/generated/model";
import { router } from "../kit/compat/expo-router";
import { notAvailable } from "./errors";
import { currentSeamHost } from "./host";
import { principal } from "./principal";
import { roomConversationId } from "./room-id";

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

// Company sign-in: nobody is held out of a computer they own, and there is no company to link.
export const HELD_OUT = "";
export function heldOut(_signIn?: { required: boolean; met: boolean }): boolean {
  return false;
}
export function linkButtons(
  _providers: readonly unknown[],
): { providerId: string; title: string }[] {
  return [];
}
export async function companySignInTicket(_providerId?: string): Promise<never> {
  throw notAvailable("Signing in through a company");
}
export async function linkCompanyAccount(..._args: unknown[]): Promise<never> {
  throw notAvailable("Linking a company account");
}
export const onCompanyLinked: (listener: Listener) => () => void = none;

/** Which Home the person sees: signed in is a connected computer, and nothing holds them out. */
export type HomeView = "signed-out" | "in-no-organization" | "held-out" | "working";
export function homeView(
  signedIn: boolean,
  _organizationsError?: string,
  _companySignIn?: { required: boolean; met: boolean },
): HomeView {
  return signedIn ? "working" : "signed-out";
}

/** The frame shows the chat itself, so no conversation is on screen here. */
export function shownConversation(): string | null {
  return null;
}

/**
 * Opening a conversation. One Bot opens that Bot's chat in the frame. A group of Bots is a project
 * with its Coordinator in Amble: the frame makes the project and its team chat is opened.
 */
export async function openConversationWith(
  bot: string | string[],
  fromSheet = false,
): Promise<void> {
  const ids = typeof bot === "string" ? [bot] : bot;
  const [only] = ids;
  if (only && ids.length === 1) {
    // New chat asks for an empty chat with that Bot; opening a Bot's page keeps its newest chat.
    router.push({
      pathname: "/bot",
      params: fromSheet ? { botId: only, fresh: "1" } : { botId: only },
    });
    return;
  }
  const startGroup = only ? currentSeamHost()?.startGroup : undefined;
  if (!startGroup) throw notAvailable("Starting a group chat from here");
  const projectId = startGroup(ids);
  readAgain(["conversations"]);
  router.push({
    pathname: "/conversation",
    params: { channelId: roomConversationId(projectId) },
  });
}
/** The frame draws one conversation at a time itself: no pane of the list's own. */
export function openInPane(_show: (channelId: string) => void): () => void {
  return () => undefined;
}

/** The list never lays out two panes: the frame's columns are its own. */
export const WIDE = Number.POSITIVE_INFINITY;
export const READING = 640;
export function sideRoom(width: number, least = 0): number {
  return Math.max(least, Math.floor((width - READING) / 2));
}
export function useTopRoom(): number {
  return 0;
}

/** The full conversation screen is never drawn (see `WIDE`). */
export function Conversation(_props: { channelId?: string; inPane?: boolean }): null {
  return null;
}
