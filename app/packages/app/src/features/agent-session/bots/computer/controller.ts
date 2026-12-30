import type { BotsComputerBinding, BotsComputerSource } from "../model";

export interface BotsComputerTarget {
  dotId: string;
  binding: BotsComputerBinding;
}
export interface BotsComputerWorkspace {
  id: string;
  name: string;
  projectName: string;
}
export interface BotsComputerSourceChoice {
  source: BotsComputerSource;
  label: string;
  available: boolean;
}
export interface BotsComputerTerminal {
  id: string;
  name: string;
  workspaceId?: string;
}
export interface BotsComputerClient {
  workspaces(
    cursor?: string,
  ): Promise<{ items: BotsComputerWorkspace[]; nextCursor: string | null }>;
  sources(): Promise<{ items: BotsComputerSourceChoice[]; notes: string[] }>;
  terminals(workspaceId: string): Promise<BotsComputerTerminal[]>;
}
export interface BotsComputerPorts {
  current(target: BotsComputerTarget): boolean;
  client(serverId: string): BotsComputerClient | null;
  online(serverId: string): boolean;
  save(): Promise<void>;
  browsers(target: BotsComputerTarget): BotsComputerSourceChoice[];
  openSource(target: BotsComputerTarget, source: BotsComputerSource): void;
  /** True when this computer can show the Bot's screen to a device that does not have its tab. */
  liveView?(serverId: string): boolean;
  /** Opens the companion beside the Bot chat; never navigates to the Workspaces section. */
  openCompanion(
    target: BotsComputerTarget,
    destination: { kind: "files" } | { kind: "terminal"; terminalId: string },
  ): void;
}
export const sameBotsComputerBinding = (
  a: BotsComputerBinding | null | undefined,
  b: BotsComputerBinding | null | undefined,
) =>
  a?.serverId === b?.serverId &&
  a?.workspaceId === b?.workspaceId &&
  JSON.stringify(a?.source ?? null) === JSON.stringify(b?.source ?? null);

/** Exact saved destinations; selection never starts a provider, terminal, browser or stream. */
export function createBotsComputerActions(ports: BotsComputerPorts) {
  const check = (target: BotsComputerTarget, expected?: BotsComputerClient): BotsComputerClient => {
    if (!ports.current(target)) throw new Error("BOT_COMPUTER_TARGET_CHANGED");
    const client = ports.client(target.binding.serverId);
    if (!ports.online(target.binding.serverId) || !client) throw new Error("BOT_COMPUTER_OFFLINE");
    if (expected && client !== expected) throw new Error("BOT_COMPUTER_TARGET_CHANGED");
    return client;
  };
  const workspace = async (target: BotsComputerTarget, client: BotsComputerClient) => {
    if (!target.binding.workspaceId) throw new Error("BOT_COMPUTER_WORKSPACE_REQUIRED");
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 32; page++) {
      const result = await client.workspaces(cursor);
      check(target, client);
      const selected = result.items.find((item) => item.id === target.binding.workspaceId);
      if (selected) return selected;
      if (!result.nextCursor) throw new Error("BOT_COMPUTER_WORKSPACE_UNAVAILABLE");
      if (seen.has(result.nextCursor)) throw new Error("BOT_COMPUTER_DIRECTORY_CHANGED");
      seen.add(result.nextCursor);
      cursor = result.nextCursor;
    }
    throw new Error("BOT_COMPUTER_DIRECTORY_LIMIT");
  };
  const saved = async (target: BotsComputerTarget) => {
    const client = check(target);
    await ports.save();
    return check(target, client);
  };
  const listTerminals = async (target: BotsComputerTarget, expected?: BotsComputerClient) => {
    const client = check(target, expected);
    await workspace(target, client);
    const terminals = await client.terminals(target.binding.workspaceId!);
    check(target, client);
    if (terminals.some((item) => item.workspaceId === undefined))
      throw new Error("BOT_COMPUTER_TERMINAL_SCOPE_UNAVAILABLE");
    return terminals.filter((item) => item.workspaceId === target.binding.workspaceId);
  };
  return {
    async choices(target: BotsComputerTarget, cursor?: string) {
      const client = check(target);
      const result = await client.workspaces(cursor);
      check(target, client);
      return result;
    },
    async sources(target: BotsComputerTarget) {
      check(target);
      return { items: ports.browsers(target), notes: [] as string[] };
    },
    listTerminals,
    async openSource(target: BotsComputerTarget) {
      // Own an immutable snapshot through save, freshness reads and navigation.
      target = structuredClone(target);
      const source = target.binding.source;
      if (!source) throw new Error("BOT_COMPUTER_SOURCE_REQUIRED");
      // COMPAT(botHostBrowser): a daemon-owned headless browser has no native tab to focus; it
      // is viewed through the live browser view once granted.
      if (source.kind === "host-browser") throw new Error("BOT_COMPUTER_SOURCE_NOT_OPENABLE");
      if (source.kind !== "device-browser") throw new Error("BOT_COMPUTER_SOURCE_UNAVAILABLE");
      const client = await saved(target);
      await workspace(target, client);
      const here = ports
        .browsers(target)
        .some(
          (choice) => choice.available && JSON.stringify(choice.source) === JSON.stringify(source),
        );
      // A tab of another device is reached through the live view, which the computer gates itself.
      if (!here && !ports.liveView?.(target.binding.serverId))
        throw new Error("BOT_COMPUTER_SOURCE_UNAVAILABLE");
      check(target, client);
      ports.openSource(target, source);
    },
    async openFiles(target: BotsComputerTarget) {
      target = structuredClone(target);
      const client = await saved(target);
      await workspace(target, client);
      check(target, client);
      ports.openCompanion(target, { kind: "files" });
    },
    async openTerminal(target: BotsComputerTarget, terminalId: string) {
      target = structuredClone(target);
      const client = await saved(target);
      const terminals = await listTerminals(target, client);
      if (!terminals.some((terminal) => terminal.id === terminalId))
        throw new Error("BOT_COMPUTER_TERMINAL_UNAVAILABLE");
      check(target, client);
      ports.openCompanion(target, { kind: "terminal", terminalId });
    },
  };
}
