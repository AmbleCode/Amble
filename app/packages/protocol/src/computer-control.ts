import { z } from "zod";

// COMPAT(computerControlStop, ADR-0401): added in Amble 0.2.3. A host without the flag advertises
// nothing and receives no request; a client without it never sends one. Retain the gate until the
// supported host floor includes it.
//
// "Which application is this agent controlling on the host, and stop it." Reading needs project
// read access. Stopping only narrows what the agent may do, so project write access is enough;
// allowing it to continue stays an Owner answer on the permission stream.

const requestId = z.string();
const agentId = z.string().min(1);

export const ComputerControlGetRequestSchema = z.object({
  type: z.literal("computer.control.get.request"),
  requestId,
  agentId,
});

export const ComputerControlStopRequestSchema = z.object({
  type: z.literal("computer.control.stop.request"),
  requestId,
  agentId,
});

// Named schema types keep the host's outbound message union within what the compiler can
// serialize (TS7056).
type Message<Type extends string, Payload extends z.ZodType> = z.ZodObject<
  { type: z.ZodLiteral<Type>; payload: Payload },
  z.core.$strip
>;

const getPayload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  /** The application the agent acted in during the last minute, or null. */
  app: z.string().nullable(),
  error: z.string().nullable(),
});

const stopPayload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  stopped: z.boolean(),
  error: z.string().nullable(),
});

export interface ComputerControlGetResponseSchemaType extends Message<
  "computer.control.get.response",
  typeof getPayload
> {}
export const ComputerControlGetResponseSchema: ComputerControlGetResponseSchemaType = z.object({
  type: z.literal("computer.control.get.response"),
  payload: getPayload,
});

export interface ComputerControlStopResponseSchemaType extends Message<
  "computer.control.stop.response",
  typeof stopPayload
> {}
export const ComputerControlStopResponseSchema: ComputerControlStopResponseSchemaType = z.object({
  type: z.literal("computer.control.stop.response"),
  payload: stopPayload,
});

export type ComputerControlRequest =
  | z.infer<typeof ComputerControlGetRequestSchema>
  | z.infer<typeof ComputerControlStopRequestSchema>;
