import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { isKnowledgePath } from "@/features/knowledge-and-memory/project-memory/contracts/index";

export const portableKnowledgeRecordSchema = z
  .strictObject({
    identity: z.string().regex(/^[a-f0-9]{64}$/),
    kind: z.enum(["decision", "source"]),
    sourceId: z.string().min(1).max(500),
    title: z.string().min(1).max(120),
    text: z.string().max(6000),
    revision: z.string().min(1).max(200),
    scope: z.enum(["worktree", "repository"]),
    trust: z.literal("unreviewed-reference"),
    status: z.enum(["active", "withdrawn", "superseded", "unknown"]),
    supersededBy: z.string().max(500).nullable(),
    origin: z.strictObject({
      computerId: z.string().min(1).max(200),
      projectId: z.string().min(1).max(200),
      workspaceId: z.string().min(1).max(200),
      conversationId: z.string().max(200).nullable(),
      provider: z.string().max(100).nullable(),
      savedAt: z.string().datetime(),
      sourceWorktree: z.string().max(200).nullable(),
    }),
    path: z.string().refine(isKnowledgePath).nullable(),
    line: z.number().int().positive().nullable(),
  })
  .superRefine((value, context) => {
    if (
      (value.kind === "source") !== (value.path !== null) ||
      (value.status === "superseded" && !value.supersededBy)
    )
      context.addIssue({ code: "custom", message: "Invalid portable source identity" });
  });
export type PortableKnowledgeRecord = z.infer<typeof portableKnowledgeRecordSchema>;
export const portableKnowledgeSchema = z
  .strictObject({
    records: z.array(portableKnowledgeRecordSchema).min(1).max(40),
    omissions: z.array(z.string().max(500)).max(40),
  })
  .superRefine((value, context) => {
    if (new Set(value.records.map((item) => item.identity)).size !== value.records.length)
      context.addIssue({ code: "custom", message: "Duplicate portable records" });
  });
export type PortableKnowledge = z.infer<typeof portableKnowledgeSchema>;
function compareKeys([left]: [string, unknown], [right]: [string, unknown]) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(compareKeys)
        .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
/** Integrity checksum, not authentication. Imported content always stays unreviewed. */
export function sealKnowledgeRecord(
  value: Omit<PortableKnowledgeRecord, "identity">,
): PortableKnowledgeRecord {
  const hash = sha256(new TextEncoder().encode(canonical(value)));
  return {
    ...value,
    identity: Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join(""),
  };
}
export function validKnowledgeIdentity(record: PortableKnowledgeRecord) {
  const { identity, ...value } = record;
  return identity === sealKnowledgeRecord(value).identity;
}
