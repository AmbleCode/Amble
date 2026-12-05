import { z } from "zod";

const text = z.string().min(1).max(4096);
const date = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const file = {
  id: text,
  label: z.string().max(4096),
  path: text,
  mimeType: text,
  byteSize: z.number().nonnegative().optional(),
  capturedAt: z.number().finite().optional(),
};
const reference = z.object({
  serverId: text,
  serverName: z.string().max(4096),
  agentId: text,
  agentTitle: z.string().max(4096),
  projectId: text,
  projectName: z.string().max(4096),
  workspaceId: text,
  workspaceName: z.string().max(4096),
  cwd: text,
  archived: z.boolean(),
  key: text,
  mentionedAt: z.number().finite(),
  cursor: z.object({ epoch: text, seq: z.number().int().nonnegative() }),
  artifact: z.discriminatedUnion("kind", [
    z.object({ ...file, kind: z.literal("generated"), cwd: text, tier: z.literal("deliverable") }),
    z.object({ ...file, kind: z.literal("working"), cwd: text, tier: z.literal("working") }),
    z.object({ ...file, kind: z.literal("file") }),
    z.object({ ...file, kind: z.literal("recording") }),
    z.object({
      kind: z.literal("screenshot"),
      id: text,
      label: z.string().max(4096),
      capturedAt: z.number().finite().optional(),
    }),
  ]),
});

/** A saved reference to an artifact; mirrors the Artifacts library entry that Amble kept these in. */
export type LibraryArtifact = z.infer<typeof reference>;
export { reference as artifactReferenceSchema, text as boundedText, date as isoDate };
