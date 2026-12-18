// Which computers New Bot can put a Bot on, and why the others cannot. A Bot belongs to one
// computer: its chats, files, schedules and permissions are that computer's.

export type NewBotComputerStanding = "ready" | "connecting" | "offline" | "update" | "denied";

/** Why a computer cannot take a new Bot, as New Bot says it. */
export const COMPUTER_PROBLEMS: Record<Exclude<NewBotComputerStanding, "ready">, string> = {
  connecting: "Connecting…",
  offline: "Offline",
  update: "Update Amble on this computer to use Bots.",
  denied: "Needs Full Access to use Bots.",
};

export function newBotComputerStanding(input: {
  connection: string | undefined;
  permissions: readonly string[] | undefined;
  /** The computer's `botSync` answer: absent on a computer too old to say. */
  botSync: boolean | undefined;
}): NewBotComputerStanding {
  const { connection, permissions, botSync } = input;
  if (connection === "offline" || connection === "error") return "offline";
  if (connection !== "online") return "connecting";
  if (permissions && !permissions.includes("daemon.manage")) return "denied";
  if (botSync === true) return permissions ? "ready" : "connecting";
  return botSync === false ? "denied" : "update";
}

/**
 * The computer New Bot shows: the one picked, else the current one when it can take a Bot, else
 * the first that can. A picked computer is never swapped for another behind the person's back.
 */
export function chooseNewBotComputer(
  computers: readonly { serverId: string; standing: NewBotComputerStanding }[],
  picked: string | null,
  current: string | null,
): { serverId: string; standing: NewBotComputerStanding } | null {
  const find = (id: string | null) => computers.find((computer) => computer.serverId === id);
  const ready = (computer: { standing: NewBotComputerStanding } | undefined) =>
    computer?.standing === "ready";
  return (
    find(picked) ??
    [find(current)].find(ready) ??
    computers.find(ready) ??
    find(current) ??
    computers[0] ??
    null
  );
}
