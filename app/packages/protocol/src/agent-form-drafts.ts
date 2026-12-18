import { z } from "zod";

// COMPAT(agentFormDrafts): added in Amble 0.2.7. What a person has typed into a Bot's form and not
// sent yet, kept by the host for a day so another of their devices can carry on. A host without the
// flag receives no request and the draft stays on the device. Remove the gate once the supported
// host floor includes it.

export const AgentFormDraftValuesSchema = z
  .record(z.string().min(1).max(48), z.string().max(4096))
  .refine((values) => Object.keys(values).length <= 8);
export type AgentFormDraftValues = z.infer<typeof AgentFormDraftValuesSchema>;

const target = {
  requestId: z.string(),
  agentId: z.string().min(1),
  /** Identifies the form within the chat. */
  key: z.string().min(1).max(128),
};

export const AgentFormDraftGetRequestSchema = z.object({
  type: z.literal("agent.form_draft.get.request"),
  ...target,
});

export const AgentFormDraftSetRequestSchema = z.object({
  type: z.literal("agent.form_draft.set.request"),
  ...target,
  /** Null removes the draft. */
  values: AgentFormDraftValuesSchema.nullable(),
});

// Named schema types keep the host's outbound message union within what the compiler can
// serialize (TS7056).
type Message<Type extends string, Payload extends z.ZodType> = z.ZodObject<
  { type: z.ZodLiteral<Type>; payload: Payload },
  z.core.$strip
>;

const responsePayload = z.object({
  requestId: z.string(),
  values: z.record(z.string(), z.string()).nullable(),
  /** How long ago the host saved it. An age, so the devices' clocks need not agree. */
  ageMs: z.number().nonnegative().nullable(),
  error: z.string().nullable(),
});

export interface AgentFormDraftGetResponseSchemaType extends Message<
  "agent.form_draft.get.response",
  typeof responsePayload
> {}
export const AgentFormDraftGetResponseSchema: AgentFormDraftGetResponseSchemaType = z.object({
  type: z.literal("agent.form_draft.get.response"),
  payload: responsePayload,
});

export interface AgentFormDraftSetResponseSchemaType extends Message<
  "agent.form_draft.set.response",
  typeof responsePayload
> {}
export const AgentFormDraftSetResponseSchema: AgentFormDraftSetResponseSchemaType = z.object({
  type: z.literal("agent.form_draft.set.response"),
  payload: responsePayload,
});
