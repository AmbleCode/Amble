/** Existing v1 project Memory data contract, shared by authorized host and app readers. */
import { PROJECT_BRIEF_OWNERS, PROJECT_BRIEF_OWNER_EMIT } from "./amble-wire-names.js";
import { z } from "zod";

export const BRIEF_PATH = ".amble/project-brief.json";
export const BRIEF_MAX_BYTES = 128 * 1024;
export const DecisionSchema = z.strictObject({
  id: z.string().min(1).max(100),
  kind: z.enum(["decision", "convention", "question"]),
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(4000),
  recall: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  origin: z.strictObject({
    conversationId: z.string().max(200).nullable(),
    provider: z.string().max(80).nullable(),
    method: z.literal("explicit-save"),
  }),
});
export type Decision = z.infer<typeof DecisionSchema>;

/** Input hygiene only; the existing host gateway owns filesystem authorization. */
export function isKnowledgePath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= 500 &&
    !/[\\:]/.test(path) &&
    !Array.from(path).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    path
      .split("/")
      .every(
        (part) =>
          !!part &&
          part !== "." &&
          part !== ".." &&
          !part.startsWith(".") &&
          !["node_modules", "dist", "build", "coverage"].includes(part.toLowerCase()) &&
          !/(?:secret|credential|password|private[-_.]?key)/i.test(part),
      ) &&
    /\.(?:md|mdx|txt|json|yaml|yml|toml)$/i.test(path)
  );
}

export const BriefSchema = z
  .strictObject({
    owner: z.enum(PROJECT_BRIEF_OWNERS),
    version: z.literal(1),
    recall: z.boolean(),
    blockedConversations: z.array(z.string().min(1).max(200)).max(100),
    decisions: z.array(DecisionSchema).max(40),
    documents: z.array(z.string().refine(isKnowledgePath)).max(12),
  })
  .superRefine((brief, context) => {
    if (
      new Set(brief.decisions.map((d) => d.id)).size !== brief.decisions.length ||
      new Set(brief.documents).size !== brief.documents.length
    )
      context.addIssue({ code: "custom", message: "Duplicate entries" });
  });
export type ProjectBrief = z.infer<typeof BriefSchema>;
export const emptyBrief = (): ProjectBrief => ({
  owner: PROJECT_BRIEF_OWNER_EMIT,
  version: 1,
  recall: true,
  blockedConversations: [],
  decisions: [],
  documents: [],
});
