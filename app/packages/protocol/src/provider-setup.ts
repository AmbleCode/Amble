import { z } from "zod";

export const ProviderSetupStateSchema = z.object({
  installed: z.boolean(),
  auth: z.enum(["authenticated", "required", "unknown"]),
  login: z.enum(["idle", "running", "failed"]),
  canLogin: z.boolean(),
  canLoginWithCode: z.boolean().optional(),
  acceptsAuthorizationCode: z.boolean().optional(),
  accountServices: z
    .array(
      z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/), label: z.string().max(100) }),
    )
    .max(100)
    .optional(),
  accountService: z
    .string()
    .regex(/^[a-z0-9][a-z0-9._-]{0,99}$/)
    .optional(),
  diagnosticCode: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{1,63}$/)
    .optional(),
  verificationUrl: z
    .string()
    .url()
    .max(2048)
    .refine((value) => {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    })
    .optional(),
  userCode: z
    .string()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,31}$/)
    .optional(),
  installUrl: z.string().url().optional(),
  instructions: z.string(),
});
export type ProviderSetupState = z.infer<typeof ProviderSetupStateSchema>;
