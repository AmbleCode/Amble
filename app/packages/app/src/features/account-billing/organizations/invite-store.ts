// What this device remembers about invitations: the one it was sent and has not accepted yet,
// the computers it was invited to, and what the owner meant to offer each invited person.
// None of it grants anything; the account service and the shared computer decide.
import { useEffect, useState } from "react";
import {
  decodeTeamComputerLink,
  decodeTeamInvite,
  encodeTeamComputerLink,
  encodeTeamInvite,
  type TeamChatLevel,
  type TeamComputerLink,
  type TeamInviteLink,
} from "@getpaseo/protocol/team-member";
import { RELAY_LINK_URL } from "@/features/pairing/invitation-link/relay-link";
import AsyncStorage from "@/storage/legacy-key-storage";

const PENDING = "amble.teamInvite";
const COMPUTERS = "amble.teamComputers";
const OFFERS = "amble.teamInviteOffers";
const MAX_OFFERS = 100;
const CODE = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export interface InviteOffer {
  serverId: string;
  level: "read" | "send";
  projectIds: string[];
}

const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

export function teamInviteLink(code: string, computer?: TeamComputerLink): string {
  return `${RELAY_LINK_URL}#member=${encodeTeamInvite({ code, computer })}`;
}

/** An invite link, or a bare code from an older app. Null when it is neither. */
export function readTeamInvite(text: string): TeamInviteLink | null {
  const value = text.trim();
  const at = value.indexOf("#member=");
  try {
    if (at >= 0) return decodeTeamInvite(value.slice(at + "#member=".length));
  } catch {
    return null;
  }
  return CODE.test(value.toLowerCase()) ? { code: value.toLowerCase() } : null;
}

async function readJson(key: string): Promise<unknown> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? "null") as unknown;
  } catch {
    return null;
  }
}

/** Keeps an opened invite until the person accepts or dismisses it. Throws when it is not one. */
export async function holdTeamInvite(fragmentValue: string): Promise<void> {
  decodeTeamInvite(fragmentValue);
  await AsyncStorage.setItem(PENDING, JSON.stringify(fragmentValue));
  changed();
}

export async function clearTeamInvite(): Promise<void> {
  await AsyncStorage.removeItem(PENDING);
  changed();
}

async function pendingInvite(): Promise<TeamInviteLink | null> {
  const value = await readJson(PENDING);
  if (typeof value !== "string") return null;
  try {
    return decodeTeamInvite(value);
  } catch {
    return null;
  }
}

export async function teamComputerLinks(): Promise<string[]> {
  const value = await readJson(COMPUTERS);
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export async function saveTeamComputerLinks(links: string[]): Promise<void> {
  await AsyncStorage.setItem(COMPUTERS, JSON.stringify(links));
  changed();
}

/** Lists a computer once, replacing an older link to the same one. */
export async function addTeamComputer(computer: TeamComputerLink): Promise<void> {
  const host = (link: TeamComputerLink) => (link.relay ?? link.lan)?.serverId;
  const kept = (await teamComputerLinks()).filter((saved) => {
    try {
      return host(decodeTeamComputerLink(saved)) !== host(computer);
    } catch {
      return false;
    }
  });
  await saveTeamComputerLinks([...kept, encodeTeamComputerLink(computer)]);
}

async function offers(): Promise<Record<string, InviteOffer>> {
  const value = await readJson(OFFERS);
  return value && typeof value === "object" ? (value as Record<string, InviteOffer>) : {};
}

export async function rememberOffer(inviteId: string, offer: InviteOffer): Promise<void> {
  const entries = Object.entries(await offers()).slice(-(MAX_OFFERS - 1));
  await AsyncStorage.setItem(
    OFFERS,
    JSON.stringify(Object.fromEntries([...entries, [inviteId, offer]])),
  );
  changed();
}

/** What was meant for the person who joined with this invitation, on this computer. */
export async function offerFor(
  inviteId: string,
  serverId: string,
): Promise<{ level: TeamChatLevel; projectIds: string[] } | null> {
  const offer = (await offers())[inviteId];
  if (!offer || offer.serverId !== serverId || !Array.isArray(offer.projectIds)) return null;
  return { level: offer.level === "send" ? "send" : "read", projectIds: offer.projectIds };
}

function useStored<T>(read: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    let active = true;
    const update = async () => {
      const next = await read();
      if (active) setValue(next);
    };
    const load = () => void update();
    listeners.add(load);
    load();
    return () => {
      active = false;
      listeners.delete(load);
    };
  }, [read]);
  return value;
}

export function usePendingTeamInvite(): TeamInviteLink | null {
  return useStored<TeamInviteLink | null>(pendingInvite, null);
}

const NO_LINKS: string[] = [];

export function useTeamComputerLinks(): string[] {
  return useStored(teamComputerLinks, NO_LINKS);
}
