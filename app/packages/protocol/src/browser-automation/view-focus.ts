import { z } from "zod";

/** Fractions of the captured image, independent of the viewer's size or DPI. */
export const ViewFocusRegionSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  })
  .strict()
  .refine((r) => r.x + r.width <= 1 && r.y + r.height <= 1, {
    message: "The region must fit within the captured screen.",
  });
export const ViewFocusTargetSchema = z
  .object({
    targetId: z.string().min(1).max(200),
    kind: z.enum(["preview", "desktop"]),
    title: z.string().max(1000),
    browserId: z.string().optional(),
  })
  .strict();
export const ListViewTargetsCommandSchema = z.object({
  command: z.literal("list_view_targets"),
  args: z.object({}).strict().default({}),
});
export const FocusViewArgsSchema = z
  .object({
    targetId: z.string().min(1).max(200),
    url: z
      .string()
      .url()
      .max(8192)
      .refine((value) => ["http:", "https:"].includes(new URL(value).protocol))
      .optional(),
    ref: z
      .string()
      .regex(/^@e\d+$/)
      .optional(),
    region: ViewFocusRegionSchema.optional(),
  })
  .strict()
  .refine(
    (args) => [args.url, args.ref, args.region].filter((value) => value !== undefined).length <= 1,
    {
      message:
        "Use at most one of url, ref, or region. Navigate before taking a fresh element snapshot.",
    },
  );
export const FocusViewCommandSchema = z.object({
  command: z.literal("focus_view"),
  args: FocusViewArgsSchema,
});
export const ListViewTargetsResultSchema = z.object({
  command: z.literal("list_view_targets"),
  targets: z.array(ViewFocusTargetSchema).max(1000),
});
export const FocusViewResultSchema = z.object({
  command: z.literal("focus_view"),
  targetId: z.string().min(1).max(200),
  kind: z.enum(["preview", "desktop"]),
  scale: z.number().min(1).max(4).optional(),
});
export type ViewFocusRegion = z.infer<typeof ViewFocusRegionSchema>;
export type ViewFocusTarget = z.infer<typeof ViewFocusTargetSchema>;
export type FocusViewArgs = z.infer<typeof FocusViewArgsSchema>;
