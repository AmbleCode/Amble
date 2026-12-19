// Ported from Centaur (https://github.com/paradigmxyz/centaur) services/slackbotv2/src/
// stop-command.ts at commit bb3bf2c4cfb7f64a6fedd4c42c2efb48eb0e1b2e, licensed under
// Apache-2.0 OR MIT; changed for Amble. See legal/third-party-notices.txt.

const STOP_COMMAND_PATTERN = new RegExp(
  [
    String.raw`^`,
    String.raw`(?:(?:please|pls)\s+)?`,
    String.raw`(?:(?:can|could|would|will)\s+you\s+)?`,
    String.raw`(?:stop+|kill(?:ed|ing|s)?|end(?:ed|ing|s)?|cancell?(?:ed|ing|s)?)`,
    String.raw`(?:\s+(?:it|this|that|now|please|pls|the\s+(?:run|execution|request|job|thread|turn)))*`,
    String.raw`[.!?]*$`,
  ].join(""),
  "i",
);

/**
 * True only for a whole message that asks to stop the work, after Slack mentions are removed.
 * Ordinary text that merely contains "stop" is never treated as a command.
 */
export function isSlackStopCommand(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const withoutMentions = trimmed
    .replace(/<@[A-Z0-9]+(?:\|[^>]+)?>/g, " ")
    .replace(/(^|\s)@[A-Za-z0-9._-]+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return STOP_COMMAND_PATTERN.test(withoutMentions);
}

/** Only fresh message events from a person may drive, stop or steer a Bot. */
export function slackJobIsAdmissible(job: {
  source?: "message" | "reaction" | "edit";
  actorKind?: "user" | "bot" | "app";
}): boolean {
  return (job.source ?? "message") === "message" && (job.actorKind ?? "user") === "user";
}
