// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";

export const SPACE_AVAILABILITY_MAX_SPACES = 256;
export const SPACE_AVAILABILITY_MAX_ID_LENGTH = 200;

export const SpaceAvailabilitySchema = z
  .strictObject({
    allSpaces: z.boolean(),
    spaceIds: z
      .array(z.string().min(1).max(SPACE_AVAILABILITY_MAX_ID_LENGTH))
      .max(SPACE_AVAILABILITY_MAX_SPACES),
  })
  .refine((value) => value.allSpaces || value.spaceIds.length > 0, {
    message: "Choose at least one Space or make the item available everywhere.",
    path: ["spaceIds"],
  });
export type SpaceAvailability = z.infer<typeof SpaceAvailabilitySchema>;

/**
 * One account default with optional per-Space exceptions. A missing override follows the account
 * default; a present override replaces it only for that Space.
 */
export interface ScopedDefault<T> {
  accountDefault: T;
  overrides: Readonly<Record<string, T>>;
}

export interface SpaceOverride<T> {
  value: T;
  inherited: boolean;
}
