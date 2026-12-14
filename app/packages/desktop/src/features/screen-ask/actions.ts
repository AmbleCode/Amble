import { z } from "zod";
import { SCREEN_ASK_MAX_QUESTION, SCREEN_ASK_MAX_TEXT } from "@getpaseo/protocol/screen-ask";

const finite = z.number().finite();
const id = z.string().min(1).max(200);

/** Everything the ask window can request. Anything else is ignored. */
export const ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("use-text") }),
  z.strictObject({ type: z.literal("region") }),
  z.strictObject({ type: z.literal("windows") }),
  z.strictObject({ type: z.literal("window"), id: z.number().int().nonnegative() }),
  z.strictObject({
    type: z.literal("black-out"),
    rect: z.strictObject({ x: finite, y: finite, width: finite, height: finite }),
  }),
  z.strictObject({ type: z.literal("remove") }),
  z.strictObject({
    type: z.literal("send"),
    question: z.string().max(SCREEN_ASK_MAX_QUESTION),
    text: z.string().max(SCREEN_ASK_MAX_TEXT).optional(),
    provider: id,
    model: id,
  }),
  z.strictObject({ type: z.literal("copy") }),
  z.strictObject({
    type: z.literal("open-permission"),
    permission: z.enum(["screen", "accessibility"]),
  }),
  z.strictObject({ type: z.literal("close") }),
]);
export type Action = z.infer<typeof ActionSchema>;
