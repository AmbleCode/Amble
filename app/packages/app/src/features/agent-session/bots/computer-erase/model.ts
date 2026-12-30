// What one press of "Erase computer" does: confirm by the Bot's name, then ask the host.
import type { BotComputerEraseResult } from "@getpaseo/protocol/bot-computer";
import type { ConfirmDialogInput } from "@/utils/confirm-dialog";

export interface EraseBotComputerPorts {
  confirm(input: ConfirmDialogInput): Promise<boolean>;
  erase(serverId: string, dotId: string): Promise<BotComputerEraseResult>;
  t(key: string, values?: Record<string, string | number>): string;
}

export interface EraseBotComputerTarget {
  serverId: string;
  dotId: string;
  bot: string;
  computer: string;
}

/** The sentence to show afterwards, or null when the person cancelled. */
export async function eraseBotComputer(
  target: EraseBotComputerTarget,
  ports: EraseBotComputerPorts,
  started: () => void = () => {},
): Promise<string | null> {
  const names = { bot: target.bot, computer: target.computer };
  const confirmed = await ports.confirm({
    title: ports.t("botsEraseComputer.confirmTitle", names),
    message: ports.t("botsEraseComputer.confirmMessage", names),
    confirmLabel: ports.t("botsEraseComputer.confirm"),
    cancelLabel: ports.t("botsEraseComputer.cancel"),
    destructive: true,
  });
  if (!confirmed) return null;
  started();
  try {
    const result = await ports.erase(target.serverId, target.dotId);
    if (result.remaining > 0)
      return ports.t("botsEraseComputer.partly", { ...names, remaining: result.remaining });
    return ports.t(result.removed ? "botsEraseComputer.done" : "botsEraseComputer.empty", names);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "BOT_COMPUTER_ERASE_BUSY") return ports.t("botsEraseComputer.busy", names);
    return ports.t("botsEraseComputer.failed", {
      ...names,
      code: /^BOT_[A-Z_]+$/.test(code) ? code : "BOT_COMPUTER_UNAVAILABLE",
    });
  }
}
