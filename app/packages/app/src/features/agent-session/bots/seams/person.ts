// What only the person gives: a press on a shared Bots screen, and a yes to deleting a Bot. The Bots
// kit notes each press a person makes; an answer to an approval or a question spends one, once, so
// nothing answers from an effect, a timer or copied rule logic. Deleting a Bot needs the person's
// yes to Amble's own Delete bot question, asked through the frame.
//
// Shared sources never import this module (`upstream/base/layout.test.ts`): they get presses only
// by pressing kit controls, and answers and Delete only through `seams/bindings/`.
import { ApiError, notAvailable } from "./errors";
import { requireHost, type SeamHost } from "./host";

/** How long a press stays good for the answer it leads to. */
export const PRESS_WINDOW_MS = 10_000;

/** The code for an answer sent without a fresh press of the person's own. */
export const PERSON_PRESS_REQUIRED = "PERSON_PRESS_REQUIRED";
/** The code for a Delete the person did not say yes to. */
export const BOT_DELETE_NOT_CONFIRMED = "BOT_DELETE_NOT_CONFIRMED";

declare const PRESS: unique symbol;
declare const DELETE_YES: unique symbol;

/**
 * A press the kit noted. It answers one thing, once, within `PRESS_WINDOW_MS`, and only from the
 * press's own event handler: a press nothing spent there is gone once that handler has run.
 */
export interface PersonPress {
  readonly [PRESS]: true;
}

/** The person's yes to deleting one Bot on one computer. It deletes that Bot once. */
export interface BotDeleteConfirmation {
  readonly [DELETE_YES]: true;
}

const pressedAt = new WeakMap<object, number>();
let latest: PersonPress | null = null;

const confirmed = new WeakMap<object, { host: SeamHost; botId: string; at: number }>();

/** A press event a script made rather than a person: a web event that says it is not trusted. */
function madeByScript(event: unknown): boolean {
  if (typeof event !== "object" || event === null) return false;
  const native = (event as { nativeEvent?: unknown }).nativeEvent ?? event;
  return (native as { isTrusted?: unknown } | null)?.isTrusted === false;
}

/**
 * Notes that the person pressed a control just now. Only the Bots kit calls this, right before the
 * control's own handler, which takes the press if it answers something. A press it did not take,
 * from a pin, a menu row or a switch, ends with that event, so nothing later can borrow it.
 */
export function notePersonPress(event?: unknown): void {
  if (madeByScript(event)) return;
  const press = Object.freeze({}) as PersonPress;
  pressedAt.set(press, Date.now());
  latest = press;
  setTimeout(() => {
    if (latest === press) latest = null;
  }, 0);
}

/**
 * A kit control's press handler that notes the press before it runs. A press made by a script is
 * passed on, but not noted.
 */
export function pressedByPerson<Args extends unknown[], Result>(
  handler: ((...args: Args) => Result) | undefined,
): ((...args: Args) => Result) | undefined {
  if (!handler) return undefined;
  return (...args: Args) => {
    notePersonPress(args[0]);
    return handler(...args);
  };
}

/** The person's last press, taken so that it answers one thing only; null when there is none. */
export function takePersonPress(): PersonPress | null {
  const press = latest;
  latest = null;
  return press;
}

/** Spends a press: refused unless the kit noted it within the window and it was not spent. */
export function spendPersonPress(press: PersonPress | null | undefined): void {
  const at = press ? pressedAt.get(press) : undefined;
  if (press) pressedAt.delete(press);
  if (at === undefined || Date.now() - at > PRESS_WINDOW_MS) {
    throw new ApiError("Press the answer to send it.", 403, PERSON_PRESS_REQUIRED);
  }
}

/**
 * Asks the person, with Amble's own Delete bot question, whether to delete a Bot. The frame binds
 * the question (`SeamHost.removeBot.confirm`); without it no Bot is deleted from a shared screen.
 * Null when the person says no.
 */
export async function askToDeleteBot(bot: {
  id: string;
  name: string;
}): Promise<BotDeleteConfirmation | null> {
  const host = requireHost();
  if (!host.removeBot) throw notAvailable("Deleting a Bot from this screen");
  if (!(await host.removeBot.confirm({ id: bot.id, name: bot.name }))) return null;
  const yes = Object.freeze({}) as BotDeleteConfirmation;
  confirmed.set(yes, { host, botId: bot.id, at: Date.now() });
  return yes;
}

/** Spends the person's yes: refused unless it was given for this Bot, on this host, just now. */
export function spendBotDeleteConfirmation(
  confirmation: BotDeleteConfirmation | null | undefined,
  host: SeamHost,
  botId: string,
): void {
  const given = confirmation ? confirmed.get(confirmation) : undefined;
  if (confirmation) confirmed.delete(confirmation);
  if (
    !given ||
    given.host !== host ||
    given.botId !== botId ||
    Date.now() - given.at > PRESS_WINDOW_MS
  ) {
    throw new ApiError("Confirm deleting this Bot first.", 403, BOT_DELETE_NOT_CONFIRMED);
  }
}
