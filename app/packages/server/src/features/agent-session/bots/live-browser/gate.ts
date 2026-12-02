import type {
  BrowserToolsBroker,
  BrowserToolsExecuteInput,
} from "../../../../server/browser-tools/broker.js";
import { browserToolsFailure } from "../../../../server/browser-tools/errors.js";
import { LiveBrowserError } from "./contracts.js";
import type { LiveBrowserControl } from "./control.js";

const PASS_THROUGH = new Set(["list_view_targets", "list_workflow_targets", "list_tabs", "logs"]);
const OBSERVE = new Set(["snapshot", "screenshot"]);
// Never after fill/type/keypress: those may put a secret on screen.
const RECORD_AFTER = new Set(["navigate", "click", "scroll", "snapshot", "screenshot"]);

/**
 * Wraps the browser facade so a bot's browser actions are refused (never queued) while a person
 * holds control, and input is refused until the bot has taken a fresh snapshot after hand-back.
 * `botIdFor` returns null for agents that are not Chords bots, which pass through untouched.
 */
export function createLiveBrowserControlGate(
  broker: Pick<BrowserToolsBroker, "execute">,
  control: Pick<LiveBrowserControl, "assertBotMayAct" | "noteFreshSnapshot" | "epoch">,
  botIdFor: (agentId: string) => Promise<string | null>,
  recordFrame?: (botId: string) => Promise<void>,
): Pick<BrowserToolsBroker, "execute"> {
  return {
    async execute(input: BrowserToolsExecuteInput) {
      const name = input.command.command;
      if (!input.agentId || PASS_THROUGH.has(name)) return broker.execute(input);
      // `focus_view` joins the browser command set with the view-focus contract; until then the
      // name is compared as a string so a host that has it keeps this exemption.
      const focusArgs = (input.command as { args?: { url?: unknown; ref?: unknown } }).args;
      if ((name as string) === "focus_view" && !focusArgs?.url && !focusArgs?.ref)
        return broker.execute(input);
      let botId: string | null;
      try {
        botId = await botIdFor(input.agentId);
      } catch {
        // Unknown membership must not become a bypass for an agent a person may be driving.
        return refuse(input, "Current Bots browser control could not be checked.");
      }
      if (!botId) return broker.execute(input);
      try {
        control.assertBotMayAct(botId, OBSERVE.has(name) ? "observe" : "input");
      } catch (error) {
        return refuse(input, describe(error));
      }
      // The epoch moves on every take, hand-back and interrupt. An action that spans a move was
      // admitted before the person acted and may have landed on a page they now hold.
      const epoch = control.epoch(botId);
      const result = await broker.execute(input);
      if (control.epoch(botId) !== epoch) {
        // A capture is voided like an input: a take-over, or a take-over and hand-back that
        // already finished, may have put what the person typed into the frame. The result is
        // dropped before it reaches the model, the stored frame or the fresh-snapshot check.
        return refuse(
          input,
          OBSERVE.has(name)
            ? "A person took control while this capture was running, so it was discarded. Take a fresh snapshot."
            : "A person took control while this action was running. Its effect is unknown: take a fresh snapshot before acting.",
        );
      }
      if (OBSERVE.has(name) && result.ok) control.noteFreshSnapshot(botId, epoch);
      if (result.ok && RECORD_AFTER.has(name)) void recordFrame?.(botId);
      return result;
    },
  };
}

function describe(error: unknown): string {
  const code = error instanceof LiveBrowserError ? error.code : "";
  if (code === "SONG_LIVE_HUMAN_HAS_CONTROL")
    return "A person is controlling this browser. Wait for them to hand it back; do not retry.";
  if (code === "SONG_LIVE_RECOVERY_REQUIRED")
    return "A person must check this browser before the bot continues.";
  if (code === "SONG_LIVE_SNAPSHOT_REQUIRED")
    return "A person changed the page. Take a fresh snapshot before acting.";
  return "Browser control is unavailable.";
}

function refuse(input: BrowserToolsExecuteInput, message: string) {
  return browserToolsFailure({
    requestId: input.requestId ?? "song-live-browser-denied",
    code: "browser_denied",
    message,
  });
}
