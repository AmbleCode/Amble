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

// COMPAT(computerDesktopPreview): added in Amble 0.2.6. One still of the screen while this agent
// controls an application, for the person watching its chat. A host without the flag receives no
// request. Retain the gate until the supported host floor includes it.
export const ComputerControlPreviewRequestSchema = z.object({
  type: z.literal("computer.control.preview.request"),
  requestId,
  agentId,
});

const previewPayload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  /** The application the agent is controlling, or null when there is nothing to watch. */
  app: z.string().nullable(),
  /** The screen in the picture, so Remote Desktop opens the same one. */
  screenId: z.string().nullable(),
  frame: z
    .object({
      dataBase64: z.string(),
      mimeType: z.string(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .nullable(),
  /** Why there is no picture: "locked" or "unavailable". A string so later reasons still parse. */
  paused: z.string().nullable(),
  error: z.string().nullable(),
});

export interface ComputerControlPreviewResponseSchemaType extends Message<
  "computer.control.preview.response",
  typeof previewPayload
> {}
export const ComputerControlPreviewResponseSchema: ComputerControlPreviewResponseSchemaType =
  z.object({
    type: z.literal("computer.control.preview.response"),
    payload: previewPayload,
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
  | z.infer<typeof ComputerControlStopRequestSchema>
  | z.infer<typeof ComputerControlPreviewRequestSchema>;
