import { defineRpc } from "@amble/plugin";
import { z } from "zod";

const model = z.enum(["tiny", "base"]);
const operationId = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
export const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("status") }).strict(),
  z.object({ kind: z.literal("configure"), executable: z.string().min(1).max(4096) }).strict(),
  z.object({ kind: z.literal("enable"), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal("download"), model, operationId }).strict(),
  z.object({ kind: z.literal("cancel"), operationId }).strict(),
  z.object({ kind: z.literal("remove"), model }).strict(),
  z
    .object({
      kind: z.literal("begin"),
      model,
      operationId,
      language: z.enum(["auto", "en", "uk", "es", "fr", "de", "ja", "zh"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("chunk"),
      operationId,
      pcm: z
        .string()
        .min(4)
        .max(32_768)
        .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
    })
    .strict(),
  z.object({ kind: z.literal("transcribe"), operationId }).strict(),
]);
export const snapshotSchema = z.object({
  enabled: z.boolean(),
  runtimeConfigured: z.boolean(),
  installed: z.array(model),
  operation: z
    .object({
      id: operationId,
      kind: z.enum(["download", "upload", "transcribe"]),
      model,
      received: z.number().nonnegative(),
      total: z.number().nonnegative(),
    })
    .nullable(),
  code: z.string().max(80).nullable(),
  transcript: z.string().max(32_768).optional(),
});
export const dictationAction = defineRpc({
  name: "whisper.dictation",
  input: actionSchema,
  output: snapshotSchema,
});
export type Action = z.infer<typeof actionSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
