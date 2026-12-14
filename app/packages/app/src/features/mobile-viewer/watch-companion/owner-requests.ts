import type {
  BotOwnerApprovalsRequest,
  BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import type { WatchOwnerApprovals } from "./requests-source";

export interface WatchOwnerHost {
  serverId: string;
  identity: string;
  computer: string;
  send(request: BotOwnerApprovalsRequest): Promise<BotOwnerApprovalsResult>;
}

const READ_TIMEOUT_MS = 8_000;

/**
 * The approvals computers hold for Bots, as last read. Nothing is kept across a connection or
 * permission change, and a computer that cannot be read contributes nothing.
 */
export function createWatchOwnerRequests(hosts: () => readonly WatchOwnerHost[]) {
  let lists = new Map<string, WatchOwnerApprovals>();

  async function list(host: WatchOwnerHost): Promise<WatchOwnerApprovals | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        host.send({ action: "list" }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), READ_TIMEOUT_MS);
        }),
      ]);
      return {
        serverId: host.serverId,
        identity: host.identity,
        computer: host.computer,
        rows: result.approvals,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    current(): WatchOwnerApprovals[] {
      const live = new Map(hosts().map((host) => [host.serverId, host.identity]));
      return Array.from(lists.values()).filter(
        (entry) => live.get(entry.serverId) === entry.identity,
      );
    },
    async refresh(): Promise<void> {
      const read = await Promise.all(hosts().map(list));
      lists = new Map(read.flatMap((entry) => (entry ? [[entry.serverId, entry] as const] : [])));
    },
    /**
     * Sends one answer after reading the request again. Allow is sent as the one-time answer the
     * computer lists for that row, never a wider one. True only when the computer confirms.
     */
    async decide(
      serverId: string,
      approvalId: string,
      decision: "allow" | "deny",
    ): Promise<boolean> {
      const host = hosts().find((entry) => entry.serverId === serverId);
      if (!host) return false;
      const row = (await list(host))?.rows.find((entry) => entry.id === approvalId);
      if (!row) return false;
      if (decision === "allow" && !row.answers?.includes("once")) return false;
      const result = await host.send({
        action: "decide",
        approvalId,
        decision: decision === "allow" ? "approve" : "decline",
      });
      lists.set(serverId, {
        serverId,
        identity: host.identity,
        computer: host.computer,
        rows: result.approvals,
      });
      return result.outcome === (decision === "allow" ? "approved" : "declined");
    },
  };
}
