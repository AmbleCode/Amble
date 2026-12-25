// A chat that runs only pre-approved actions, from the command line (ADR-0452). Based on Hermes Agent
// `/approvals preapproved` (MIT, Copyright (c) 2025 Nous Research).
import type { Command } from "commander";
import type {
  PreapprovedChatResponse,
  PreapprovedOperation,
} from "@getpaseo/protocol/preapproved-chats";
import { connectToDaemon } from "../../utils/client.js";
import type { CommandError, CommandOptions, ListResult, OutputSchema } from "../../output/index.js";

export interface PreapprovedClient {
  preapprovedChats: {
    run(operation: PreapprovedOperation): Promise<PreapprovedChatResponse["payload"]>;
  };
  close(): Promise<void>;
}
export type PreapprovedConnector = (
  options: Parameters<typeof connectToDaemon>[0],
) => Promise<PreapprovedClient>;

export interface PreapprovedOptions extends CommandOptions {
  host?: string;
}

export interface PreapprovedRow {
  state: string;
  kind: string;
  target: string;
}

const schema: OutputSchema<PreapprovedRow> = {
  idField: "target",
  columns: [
    { header: "STATE", field: "state", width: 22 },
    { header: "SKIPPED", field: "kind", width: 14 },
    { header: "TARGET", field: "target", width: 70 },
  ],
};

const REFUSALS = {
  mode_too_open:
    "This chat's permission mode never asks, so there is nothing to refuse. Switch it to a mode that asks first, then try again.",
  unknown_chat: "That chat does not exist on this computer.",
} as const;

export function createPreapprovedCommand(connect: PreapprovedConnector = connectToDaemon as never) {
  return async function runPreapprovedCommand(
    agentId: string,
    action: string | undefined,
    options: PreapprovedOptions,
    _command: Command,
  ): Promise<ListResult<PreapprovedRow>> {
    const wanted = action ?? "status";
    if (wanted !== "on" && wanted !== "off" && wanted !== "status") {
      const error: CommandError = {
        code: "INVALID_ACTION",
        message: `${wanted} is not one of on, off, status`,
      };
      throw error;
    }
    const client = await connect({ target: options.daemonTarget });
    try {
      const payload = await client.preapprovedChats.run(
        wanted === "status"
          ? { op: "get", agentId }
          : { op: "set", agentId, enabled: wanted === "on" },
      );
      if (payload.refused) {
        const error: CommandError = {
          code: "PREAPPROVED_REFUSED",
          message: REFUSALS[payload.refused],
        };
        throw error;
      }
      const { report } = payload;
      const state = report.enabled ? "pre-approved only" : "asks as usual";
      const rows: PreapprovedRow[] = report.items.map((item) => ({
        state,
        kind: item.kind,
        target: item.target,
      }));
      const hidden = report.total - report.items.length;
      if (rows.length === 0) rows.push({ state, kind: "-", target: "nothing skipped" });
      if (hidden > 0) {
        rows.push({ state, kind: "-", target: `and ${hidden} earlier item(s) not kept` });
      }
      return { type: "list", data: rows, schema };
    } finally {
      await client.close().catch(() => {});
    }
  };
}

export const runPreapprovedCommand = createPreapprovedCommand();
