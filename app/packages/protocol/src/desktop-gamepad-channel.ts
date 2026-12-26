/**
 * Gamepad messages between a viewing device and the desktop host, on the SAME
 * direct input channel (`DIRECT_INPUT_CHANNEL`) that ordinary control input
 * uses. The channel is opened only for a control session, and the host checks
 * that session again for every state message (ADR-0450, tier 1).
 *
 * COMPAT(gamepadChannel): every message is one JSON object whose `type` starts
 * with `gamepad-`. A host that does not know them drops them (the input schema
 * rejects the object) and a viewer that does not know the host's messages
 * ignores them. A new viewer therefore asks first with `gamepad-probe` and
 * treats no answer as "this host has no gamepad support". A host that cannot
 * offer gamepads stays silent, so nothing about it changes.
 *
 * Wire model: the viewer sends whole-pad state snapshots, not button edges. A
 * lost or dropped message is repaired by the next one, a flood can be reduced
 * to the latest snapshot, and "release everything" is the all-zero state.
 *
 * Button bits follow the layout Microsoft documents for the Xbox 360 class
 * controller report (`XINPUT_GAMEPAD_*`), so the host can hand them to a
 * virtual Xbox 360 pad unchanged. Sources: the browser Gamepad API "standard"
 * mapping on the viewer, the XInput documentation on the host. No Moonlight,
 * Sunshine or Apollo material is used.
 */
import { z } from "zod";
import { DIRECT_INPUT_MAX_MESSAGE_LENGTH } from "./remote-desktop.js";

/** Controller slots the wire can name. Hosts open far fewer; see `GAMEPAD_HOST_SLOTS`. */
export const GAMEPAD_MAX_SLOT = 15;
/** XInput exposes four user indexes, so a host never plugs in more than four pads at once. */
export const GAMEPAD_HOST_SLOTS = 4;
/** Longest a viewer should keep a rumble going without a refresh from the host. */
export const GAMEPAD_RUMBLE_MAX_MS = 5_000;

export const GAMEPAD_BUTTON = {
  dpadUp: 0x0001,
  dpadDown: 0x0002,
  dpadLeft: 0x0004,
  dpadRight: 0x0008,
  start: 0x0010,
  back: 0x0020,
  leftStick: 0x0040,
  rightStick: 0x0080,
  leftShoulder: 0x0100,
  rightShoulder: 0x0200,
  guide: 0x0400,
  a: 0x1000,
  b: 0x2000,
  x: 0x4000,
  y: 0x8000,
} as const;

/** Every bit the wire accepts. Bit 0x0800 is unused by the report and is refused. */
export const GAMEPAD_BUTTON_MASK = Object.values(GAMEPAD_BUTTON).reduce((all, bit) => all | bit, 0);

const Slot = z.number().int().min(0).max(GAMEPAD_MAX_SLOT);
const Stick = z.number().int().min(-32768).max(32767);
const Trigger = z.number().int().min(0).max(255);
const Motor = z.number().int().min(0).max(255);

export const GamepadStateSchema = z
  .object({
    /** Raw, deadzone-free values: the host or the game decides what is noise. */
    buttons: z
      .number()
      .int()
      .min(0)
      .max(0xffff)
      .refine((bits) => (bits & ~GAMEPAD_BUTTON_MASK) === 0),
    lt: Trigger,
    rt: Trigger,
    lx: Stick,
    ly: Stick,
    rx: Stick,
    ry: Stick,
  })
  .strict();
export type GamepadState = z.infer<typeof GamepadStateSchema>;

export const NEUTRAL_GAMEPAD_STATE: GamepadState = {
  buttons: 0,
  lt: 0,
  rt: 0,
  lx: 0,
  ly: 0,
  rx: 0,
  ry: 0,
};

/** Viewer to host. */
export const GamepadViewerMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gamepad-probe") }).strict(),
  z
    .object({
      type: z.literal("gamepad-connect"),
      slot: Slot,
      /** The viewer's pad can vibrate, so the host may send `gamepad-rumble`. */
      rumble: z.literal(true).optional(),
    })
    .strict(),
  z.object({ type: z.literal("gamepad-state"), slot: Slot, state: GamepadStateSchema }).strict(),
  z.object({ type: z.literal("gamepad-disconnect"), slot: Slot }).strict(),
]);
export type GamepadViewerMessage = z.infer<typeof GamepadViewerMessageSchema>;

/** Host to viewer. */
export const GamepadHostMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("gamepad-support"),
      available: z.literal(true),
      /** How many pads the host can plug in at once. */
      slots: z.number().int().min(1).max(GAMEPAD_HOST_SLOTS),
      /** The host can report rumble back. Absent means it cannot. */
      rumble: z.literal(true).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("gamepad-rumble"),
      slot: Slot,
      /** Low-frequency (large) and high-frequency (small) motors. Zero stops it. */
      low: Motor,
      high: Motor,
    })
    .strict(),
  /** The host dropped this pad (lease lost, slot cap, session end). */
  z.object({ type: z.literal("gamepad-released"), slot: Slot }).strict(),
]);
export type GamepadHostMessage = z.infer<typeof GamepadHostMessageSchema>;

/** Cheap test used before any JSON parse, so ordinary input never pays for this. */
export const isGamepadMessageText = (data: unknown): data is string =>
  typeof data === "string" &&
  data.length <= DIRECT_INPUT_MAX_MESSAGE_LENGTH &&
  data.startsWith('{"type":"gamepad-');

function parse<T>(schema: z.ZodType<T>, data: unknown): T | null {
  if (!isGamepadMessageText(data)) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const parseGamepadViewerMessage = (data: unknown): GamepadViewerMessage | null =>
  parse(GamepadViewerMessageSchema, data);
export const parseGamepadHostMessage = (data: unknown): GamepadHostMessage | null =>
  parse(GamepadHostMessageSchema, data);

/** `type` must be the first key so `isGamepadMessageText` can recognise it. */
export function encodeGamepadMessage(message: GamepadViewerMessage | GamepadHostMessage): string {
  const { type, ...rest } = message;
  return JSON.stringify({ type, ...rest });
}
