/**
 * Framing for one Owner message delivered to a Bot in a shared room. The message the Bot sees
 * carries no other Bot's reply, memory, connected account or budget; each Bot answers in its own
 * conversation with its own access.
 */
export const ROOM_PROMPT_PREFIX = "Shared room message:";
const INSTRUCTION_START = "\n\nYou are one of the Bots in the shared room";

export function formatRoomPrompt(input: { roomName: string; text: string }): string {
  const name = input.roomName.trim() || "Untitled project";
  return [
    ROOM_PROMPT_PREFIX,
    input.text,
    "",
    `You are one of the Bots in the shared room "${name}" with the person and other Bots.`,
    "Answer this message yourself, using only your own access, memory and tools.",
    "You cannot see another Bot's private conversation or connected accounts.",
    "If this message is not for you or you have nothing to add, reply with exactly PASS.",
    "Do not @mention another Bot unless you are handing work to it; hand-offs keep their limits.",
  ].join("\n");
}

/** The Owner's own text from a room prompt, or null when this is not a room prompt. */
export function roomPromptText(text: string): string | null {
  if (!text.startsWith(`${ROOM_PROMPT_PREFIX}\n`)) return null;
  const body = text.slice(ROOM_PROMPT_PREFIX.length + 1);
  const end = body.indexOf(INSTRUCTION_START);
  return (end >= 0 ? body.slice(0, end) : body).trim();
}

/** A Bot's reply "PASS" (optionally with a short reason) means it chose not to answer. */
export function isPassReply(text: string): boolean {
  return /^pass(?:$|[\s.!:—-])/i.test(text.trim());
}
