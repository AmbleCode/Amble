import { z } from "zod";

export const CUSTOM_SIZE_LIMIT = 50;
export const CustomSizeSchema = z.strictObject({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(80),
  width: z.number().int().min(160).max(3840),
  height: z.number().int().min(160).max(3840),
});
export type CustomSize = z.infer<typeof CustomSizeSchema>;
export const CustomSizesSchema = z.strictObject({
  sizes: z.array(CustomSizeSchema).max(CUSTOM_SIZE_LIMIT),
});

export function validateCustomSize(
  draft: { name: string; width: string; height: string },
  existing: readonly CustomSize[],
): { value: Omit<CustomSize, "id">; error?: never } | { error: string; value?: never } {
  const name = draft.name.trim();
  if (!name || name.length > 80)
    return { error: "RUNTIME_PROFILE_UNSUPPORTED · Enter a name from 1 to 80 characters." };
  if (![draft.width, draft.height].every((value) => /^\d+$/.test(value)))
    return { error: "RUNTIME_PROFILE_UNSUPPORTED · Use whole dimensions from 160 to 3840 pixels." };
  const value = { name, width: Number(draft.width), height: Number(draft.height) };
  if (!CustomSizeSchema.omit({ id: true }).safeParse(value).success)
    return { error: "RUNTIME_PROFILE_UNSUPPORTED · Use whole dimensions from 160 to 3840 pixels." };
  if (existing.some((size) => size.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
    return {
      error:
        "RUNTIME_PROFILE_UNSUPPORTED · A saved size already uses this name. Choose another name.",
    };
  if (existing.length >= CUSTOM_SIZE_LIMIT)
    return {
      error:
        "RUNTIME_PROFILE_UNSUPPORTED · Remove a saved size before adding another (50 maximum).",
    };
  return { value };
}
