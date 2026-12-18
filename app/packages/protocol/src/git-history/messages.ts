import { z } from "zod";

// One request for reading history and one for changing the repository, so each gets its own
// permission. `input` and `output` are validated per operation with the schemas in ./graph.ts.
const requestFields = {
  requestId: z.string(),
  cwd: z.string(),
  op: z.string(),
  input: z.record(z.string(), z.unknown()),
};

const responsePayload = z.object({
  requestId: z.string(),
  output: z.unknown().optional(),
  error: z.string().nullable(),
});

export const GitHistoryReadRequestMessageSchema = z.object({
  type: z.literal("checkout.history.read.request"),
  ...requestFields,
});

export const GitHistoryReadResponseMessageSchema = z.object({
  type: z.literal("checkout.history.read.response"),
  payload: responsePayload,
});

export const GitHistoryWriteRequestMessageSchema = z.object({
  type: z.literal("checkout.history.write.request"),
  ...requestFields,
});

export const GitHistoryWriteResponseMessageSchema = z.object({
  type: z.literal("checkout.history.write.response"),
  payload: responsePayload,
});
