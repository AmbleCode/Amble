// The list of artifacts a chat has produced, kept by the host that runs the chat (Amble-owned).
// messages.ts imports these and adds them to its unions. Gated by features.chatArtifacts.
import { z } from "zod";

/** How long an archived chat keeps its artifacts unless the host is set otherwise. */
export const CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS = 5;
/** `retentionDays` value that keeps artifacts until they or their chat are deleted. */
export const CHAT_ARTIFACTS_KEEP_FOREVER = 0;
export const CHAT_ARTIFACTS_MAX_PER_CHAT = 2000;

export const ChatArtifactSchema = z.object({
  id: z.string().min(1),
  /** Made by the agent, or shared into the chat by a person. */
  source: z.enum(["agent", "upload", "image"]),
  /** Result or working material. Only agent artifacts have working files. */
  tier: z.enum(["deliverable", "working"]),
  label: z.string(),
  /** Absolute path of the original on the host. Empty for an image sent inline. */
  path: z.string(),
  mimeType: z.string(),
  size: z.number().nullable(),
  capturedAt: z.number(),
  /** What the host can still open: the original, its own copy, or neither. */
  availability: z.enum(["original", "copy", "missing"]),
  /** Where the host's copy can be read, set when availability is "copy". */
  copyPath: z.string().optional(),
});

export type ChatArtifact = z.infer<typeof ChatArtifactSchema>;

export const ChatArtifactsListRequestSchema = z.object({
  type: z.literal("agent.artifacts.list.request"),
  requestId: z.string(),
  agentId: z.string().min(1),
});

export const ChatArtifactsDeleteRequestSchema = z.object({
  type: z.literal("agent.artifacts.delete.request"),
  requestId: z.string(),
  agentId: z.string().min(1),
  /** Absent deletes the chat's whole list. */
  artifactId: z.string().min(1).optional(),
});

const ChatArtifactsPayloadSchema = z.object({
  requestId: z.string(),
  agentId: z.string(),
  artifacts: z.array(ChatArtifactSchema),
  /** Workspace the chat's paths are relative to. */
  cwd: z.string().nullable(),
  error: z.string().nullable(),
});

export const ChatArtifactsListResponseSchema = z.object({
  type: z.literal("agent.artifacts.list.response"),
  payload: ChatArtifactsPayloadSchema,
});

export const ChatArtifactsDeleteResponseSchema = z.object({
  type: z.literal("agent.artifacts.delete.response"),
  payload: ChatArtifactsPayloadSchema,
});
