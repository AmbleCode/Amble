// "Get to know me first" on New Bot. It adds a short, visible paragraph to the Bot's instructions so
// its first chat is a few questions about the job, instead of a blank page. The person sees and can
// edit the text before Create; it changes no permission and needs no new tool or service.
// Idea from ComposioHQ/botstack (MIT), written for Amble Bots.

export const GUIDED_START_INSTRUCTIONS =
  "In your first chat, get to know your owner before doing any work. Ask one question at a time: " +
  "what you should help with, how you should talk, and their name and time zone. Ask only for what " +
  "is still missing. Save what you learn with your memory tool. When you know all three, say in a " +
  "few words what you will do for them, then carry on normally.";

/** The instructions as sent: the person's own text, then the guided-start paragraph when it is on. */
export function withGuidedStart(instructions: string, guided: boolean): string {
  const own = instructions.trim();
  if (!guided) return own;
  return own ? `${own}\n\n${GUIDED_START_INSTRUCTIONS}` : GUIDED_START_INSTRUCTIONS;
}
