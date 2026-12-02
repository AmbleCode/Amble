import { z } from "zod";

/** Public preview identity; never a process port, credential or filesystem path. */
export const PreviewTargetSchema = z
  .object({
    workspaceId: z.string().min(1).max(200),
    scriptName: z.string().min(1).max(200),
  })
  .strict();
export type PreviewTarget = z.infer<typeof PreviewTargetSchema>;
