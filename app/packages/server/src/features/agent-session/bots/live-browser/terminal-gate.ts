import { LiveBrowserError, type LiveBrowserErrorCode } from "./contracts.js";
import type { LiveBrowserControl } from "./control.js";

/**
 * Terminal tools that put keystrokes into, or end, a shell. `capture_terminal`, `list_terminals`
 * and `create_terminal` change nothing a person is typing into, so they pass.
 */
const TERMINAL_INPUT_TOOLS = new Set(["send_terminal_keys", "kill_terminal"]);

const REFUSAL: Partial<Record<LiveBrowserErrorCode, string>> & { SONG_LIVE_UNAVAILABLE: string } = {
  SONG_LIVE_HUMAN_HAS_CONTROL:
    "A person is controlling this computer's terminal. Wait for them to hand it back; do not retry.",
  SONG_LIVE_RECOVERY_REQUIRED:
    "A person must check this computer's terminal before the bot continues.",
  SONG_LIVE_UNAVAILABLE: "Terminal control is unavailable.",
};

export type BotsTerminalInputGate = (agentId: string, toolName: string) => Promise<void>;

/**
 * Refuses (never queues) a Bot's terminal input while a person holds the computer. There is one
 * wheel for the whole computer: taking it from the Terminal tab takes the screen and the shell
 * as well. This is the same wheel, so it reuses the
 * live-browser hold, its Owner check, its audit and its recovery rule; no second state machine.
 * Non-Bot agents pass untouched, and an unknown membership is a refusal, as in `gate.ts`.
 */
export function createBotsTerminalInputGate(
  control: Pick<LiveBrowserControl, "assertBotMayAct">,
  isBotAgent: (agentId: string) => Promise<boolean>,
): BotsTerminalInputGate {
  return async (agentId, toolName) => {
    if (!TERMINAL_INPUT_TOOLS.has(toolName)) return;
    let bot: boolean;
    try {
      bot = await isBotAgent(agentId);
    } catch {
      throw new LiveBrowserError(
        "SONG_LIVE_UNAVAILABLE",
        "Terminal control could not be checked. Do not retry.",
      );
    }
    if (!bot) return;
    try {
      // A terminal has no snapshot to retake, so only the hold and recovery rules apply.
      control.assertBotMayAct(agentId, "observe");
    } catch (error) {
      const code = error instanceof LiveBrowserError ? error.code : "SONG_LIVE_UNAVAILABLE";
      throw new LiveBrowserError(code, REFUSAL[code] ?? REFUSAL.SONG_LIVE_UNAVAILABLE);
    }
  };
}
