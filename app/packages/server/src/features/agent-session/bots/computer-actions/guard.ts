import type {
  BrowserToolsBroker,
  BrowserToolsExecuteInput,
} from "../../../../server/browser-tools/broker.js";
import { browserToolsFailure } from "../../../../server/browser-tools/errors.js";

/** Trusted current Song membership, including disabled/missing grants, blocks raw-tool bypass. */
export function createBotsComputerBrowserGuard(
  broker: Pick<BrowserToolsBroker, "execute">,
  isSongAgent: (agentId: string) => Promise<boolean>,
): Pick<BrowserToolsBroker, "execute"> {
  return {
    async execute(input: BrowserToolsExecuteInput) {
      // list_view_targets/focus_view arrive with the viewers hook; compare by name until then.
      const commandName: string = input.command.command;
      const focusArgs = (input.command as { args?: { url?: unknown; ref?: unknown } }).args;
      if (commandName === "list_view_targets") return broker.execute(input);
      if (commandName === "focus_view" && !focusArgs?.url && !focusArgs?.ref)
        return broker.execute(input);
      if (input.agentId) {
        try {
          if (await isSongAgent(input.agentId))
            return browserToolsFailure({
              requestId: input.requestId ?? "song-browser-denied",
              code: "browser_denied",
              message:
                "This Bots conversation requires its explicit Bot browser grant. Use music_browser_snapshot and the computer tools; ask the owner to grant this exact tab in the Bot's computer settings.",
            });
        } catch {
          return browserToolsFailure({
            requestId: input.requestId ?? "song-browser-denied",
            code: "browser_denied",
            message: "Current Bots browser authority could not be checked.",
          });
        }
      }
      return broker.execute(input);
    },
  };
}
