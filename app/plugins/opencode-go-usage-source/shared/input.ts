// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
/** `credentials` is OpenCode 2's own login listing with auth.json behind it; `file` is auth.json only. */
/** What discovery returns. It never carries an API key. */
export const inputSchema = z
  .object({
    store: z.enum(["file", "credentials"]),
    dataHome: z.string().min(1).optional(),
    database: z.string().min(1).optional(),
  })
  .strict();
/** An API key saved in Amble. It is read by itself and never touches the OpenCode CLI's logins. */
const keyInputSchema = z.object({ apiKey: z.string().min(1) }).strict();
/** Everything the source accepts: a discovered login, or a saved key to identify and read. */
export const sourceInputSchema = z.union([inputSchema, keyInputSchema]);
export type Input = z.infer<typeof inputSchema>;
export type KeyInput = z.infer<typeof keyInputSchema>;
