import { z } from "zod";
import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";
import type { WorkspaceFileComposerAttachment } from "@/attachments/types";

export type DesignReferenceKind = "note" | "link" | "file";
export const DesignReferenceSchema = z
  .strictObject({
    id: z.string().min(1).max(100),
    title: z.string().trim().min(1).max(120),
    kind: z.enum(["note", "link", "file"]),
    value: z.string().trim().min(1).max(4000),
    approved: z.literal(true),
  })
  .superRefine((reference, context) => {
    if (validateReferenceValue(reference.kind, reference.value) !== null)
      context.addIssue({ code: "custom", path: ["value"], message: "Invalid design reference" });
  });
export const DesignReferencesSchema = z
  .array(DesignReferenceSchema)
  .max(40)
  .superRefine((references, context) => {
    if (new Set(references.map((reference) => reference.id)).size !== references.length)
      context.addIssue({ code: "custom", message: "Duplicate design reference IDs" });
  });
export type DesignReference = z.infer<typeof DesignReferenceSchema>;
export type DesignReferenceIssue =
  | "titleRequired"
  | "valueRequired"
  | "invalidLink"
  | "invalidPath"
  | "tooLong"
  | "approvalRequired"
  | "limitReached";
export interface DesignReferenceDraft {
  id: string | null;
  title: string;
  kind: DesignReferenceKind;
  value: string;
  approved: boolean;
}
export interface DesignContextSelection {
  text: string;
  files: WorkspaceFileComposerAttachment[];
}

export function designContextScope(serverId: string, projectId: string): string {
  return `amble-design-context-v1:${encodeURIComponent(serverId)}:${encodeURIComponent(projectId)}`;
}

/** Relative paths are resolved by the existing workspace filesystem/agent owner. */
export function validateReferenceValue(
  kind: DesignReferenceKind,
  value: string,
): DesignReferenceIssue | null {
  if (!value.trim()) return "valueRequired";
  if (value.length > 4000) return "tooLong";
  if (kind === "note") return null;
  if (kind === "link") {
    try {
      const url = new URL(value.trim());
      return url.protocol === "https:" && !url.username && !url.password ? null : "invalidLink";
    } catch {
      return "invalidLink";
    }
  }
  const path = value.trim().replace(/\\/g, "/");
  const parts = path.split("/");
  return path.length <= 500 &&
    !/^[a-zA-Z]:/.test(path) &&
    !path.startsWith("/") &&
    !path.includes(":") &&
    !Array.from(path).some((character) => character.charCodeAt(0) < 32) &&
    parts.every((part) => part.length > 0 && part !== ".." && part !== ".")
    ? null
    : "invalidPath";
}

export function validateDesignDraft(draft: DesignReferenceDraft): DesignReferenceIssue | null {
  if (!draft.title.trim()) return "titleRequired";
  if (draft.title.trim().length > 120) return "tooLong";
  const issue = validateReferenceValue(draft.kind, draft.value);
  if (issue) return issue;
  return draft.approved ? null : "approvalRequired";
}

/** An explicit, reviewed insertion into a draft; never a system instruction or send. */
export function buildDesignContextSelection(
  references: readonly DesignReference[],
): DesignContextSelection {
  const files = references
    .filter((reference) => reference.kind === "file")
    .map((reference) =>
      createWorkspaceFileAttachment({ path: reference.value.replace(/\\/g, "/") }),
    );
  const text = references.length
    ? [
        "Project design references selected for this request:",
        ...references.map(
          (reference) => `\n${reference.title} (${reference.kind}):\n${reference.value}`,
        ),
      ].join("\n")
    : "";
  return { text, files };
}
