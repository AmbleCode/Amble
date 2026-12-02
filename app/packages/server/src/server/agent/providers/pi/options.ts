import { z } from "zod";
const DEFAULT_PI_RPC_TIMEOUT_MS = 60_000;
const DEFAULT_PI_EXTENSION_RESULT_TIMEOUT_MS = 30_000;
export const PiProviderOptionsSchema = z
  .object({
    ambleCliAccountService: z
      .string()
      .regex(/^[a-z0-9][a-z0-9._-]{0,99}$/)
      .optional(),
    sessionDir: z.string().min(1).optional(),
    rpcTimeoutMs: z.number().int().positive().default(DEFAULT_PI_RPC_TIMEOUT_MS),
    extensionTimeoutMs: z.number().int().positive().default(DEFAULT_PI_EXTENSION_RESULT_TIMEOUT_MS),
  })
  .strict();
