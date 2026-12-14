/**
 * Why the Space-backed Bot tools refuse a conversation that looks authorized in the Bots document:
 * they read the host's page binding, which exists only for Spaces linked to this computer.
 */
export const SPACE_LINK_HINT =
  "A Space ticked in the Bot's settings reaches its conversations only after the Space is linked to this computer (Bot settings or Space settings > Link Space). list_bot_assignments shows what is ticked, not what is linked.";

/** Appended to a denial from tools that also need the owner's own choices for the Bot. */
export const SPACE_ACCESS_NEEDED = `this conversation has no Space access for this yet, or the owner has not allowed it for this Bot. ${SPACE_LINK_HINT}`;
