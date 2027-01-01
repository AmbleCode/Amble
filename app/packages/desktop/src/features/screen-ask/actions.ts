import { z } from "zod";
import { SCREEN_ASK_MAX_QUESTION, SCREEN_ASK_MAX_TEXT } from "@getpaseo/protocol/screen-ask";

const finite = z.number().finite();
const id = z.string().min(1).max(200);
const rect = z.strictObject({ x: finite, y: finite, width: finite, height: finite });

/** Everything the overlay and the chat window can request. Anything else is ignored. */
export const ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("use-text") }),
  z.strictObject({ type: z.literal("region"), rect }),
  z.strictObject({ type: z.literal("window"), id: z.number().int().nonnegative() }),
  z.strictObject({ type: z.literal("black-out"), rect }),
  z.strictObject({ type: z.literal("remove") }),
  z.strictObject({ type: z.literal("attach") }),
  z.strictObject({
    type: z.literal("send"),
    question: z.string().max(SCREEN_ASK_MAX_QUESTION),
    text: z.string().max(SCREEN_ASK_MAX_TEXT).optional(),
  }),
  /** Opens Amble's model picker under the button that asked, in overlay units. */
  z.strictObject({ type: z.literal("pick-model"), anchor: rect }),
  z.strictObject({
    type: z.literal("follow-up"),
    question: z.string().max(SCREEN_ASK_MAX_QUESTION),
  }),
  z.strictObject({ type: z.literal("copy"), turn: z.number().int().nonnegative().optional() }),
  z.strictObject({
    type: z.literal("open-permission"),
    permission: z.enum(["screen", "accessibility"]),
  }),
  z.strictObject({ type: z.literal("close") }),
]);
export type Action = z.infer<typeof ActionSchema>;

/** Everything the model picker window can request. */
export const PickerActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("choose"),
    provider: id,
    model: id,
    thinkingOptionId: id.nullable(),
  }),
  z.strictObject({ type: z.literal("done") }),
]);
