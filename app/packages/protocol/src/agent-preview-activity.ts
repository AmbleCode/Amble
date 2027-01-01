import { z } from "zod";

// COMPAT(agentPreviewActivity): added in Amble 0.2.10. The app or web preview an agent is driving,
// for the card above its chat. Hosts advertise features.agentPreviewActivity; an older host receives
// no request. Retain the gate until the supported host floor includes it.
export const AgentPreviewActivityRequestSchema = z.object({
  type: z.literal("agent.preview_activity.request"),
  requestId: z.string(),
  agentId: z.string(),
  /** The picture the caller already holds, so an unchanged one is not sent again. */
  seenFrameId: z.string().max(64).nullable().optional(),
});

const AgentPreviewActivitySchema = z.object({
  kind: z.enum(["native", "web"]),
  /** Native: the preview id. Web: the browser tab id. */
  id: z.string(),
  /** Null until the host has learned it. A string so later platforms still parse. */
  platform: z.string().nullable(),
  /** The device or web app being controlled. Null until the host has learned it. */
  device: z.string().nullable(),
});

const payload = z.object({
  requestId: z.string(),
  agentId: z.string(),
  preview: AgentPreviewActivitySchema.nullable(),
  /** Changes with the picture. Null when there is none. */
  frameId: z.string().nullable(),
  /** Absent picture with a frameId means the caller's picture is still the current one. */
  frame: z
    .object({
      dataBase64: z.string(),
      mimeType: z.string(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .nullable(),
  /** Why there is no picture: "secret". A string so later reasons still parse. */
  paused: z.string().nullable(),
});

export const AgentPreviewActivityResponseSchema = z.object({
  type: z.literal("agent.preview_activity.response"),
  payload,
});

export type AgentPreviewActivity = z.infer<typeof AgentPreviewActivitySchema>;
export type AgentPreviewActivityResult = z.infer<typeof payload>;
