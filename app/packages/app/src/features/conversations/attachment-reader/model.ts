import type { TFunction } from "i18next";
import type { AgentAttachment } from "@getpaseo/protocol/messages";

export interface ReadableSection {
  heading?: string;
  text: string;
  /** Code-like text keeps its spacing. */
  preformatted?: boolean;
}

export interface KeyedSection extends ReadableSection {
  key: string;
}

export interface ReadableAttachment {
  sections: KeyedSection[];
  /** True when only metadata can be shown, as for an upload that cannot be read here. */
  cannotPreview: boolean;
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function present(...parts: (string | null | undefined)[]): ReadableSection[] {
  return parts.filter((part): part is string => Boolean(part?.trim())).map((text) => ({ text }));
}

/** Every attachment kind a sent message can carry, as text a person can read. */
export function toReadableAttachment(
  attachment: AgentAttachment,
  t: TFunction,
): ReadableAttachment {
  const built = buildReadableAttachment(attachment, t);
  const seen = new Map<string, number>();
  const sections = built.sections.map((section) => {
    const base = `${section.heading ?? ""}\u0000${section.text}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { ...section, key: `${base}\u0000${count}` };
  });
  return { ...built, sections };
}

function buildReadableAttachment(
  attachment: AgentAttachment,
  t: TFunction,
): { sections: ReadableSection[]; cannotPreview: boolean } {
  switch (attachment.type) {
    case "text":
      return { cannotPreview: false, sections: [{ text: attachment.text, preformatted: true }] };
    case "review":
      return {
        cannotPreview: false,
        sections: [
          ...present(
            `${t("attachmentReader.location")}: ${attachment.cwd}`,
            attachment.baseRef ? `${t("attachmentReader.baseRef")}: ${attachment.baseRef}` : null,
          ),
          ...attachment.comments.map((comment) => ({
            heading: t("attachmentReader.commentLine", {
              file: comment.filePath,
              line: comment.lineNumber,
            }),
            text: [
              comment.body,
              comment.context.hunkHeader,
              ...comment.context.lines.map(
                (line) =>
                  `${line.type === "add" ? "+" : line.type === "remove" ? "-" : " "}${line.content}`,
              ),
            ].join("\n"),
            preformatted: true,
          })),
        ],
      };
    case "forge_change_request":
    case "github_pr":
      return {
        cannotPreview: false,
        sections: [
          ...present(
            `${t("attachmentReader.link")}: ${attachment.url}`,
            attachment.headRefName
              ? `${t("attachmentReader.branches")}: ${attachment.headRefName} → ${attachment.baseRefName ?? ""}`
              : null,
          ),
          ...present(attachment.body),
        ],
      };
    case "forge_issue":
    case "github_issue":
      return {
        cannotPreview: false,
        sections: [
          ...present(`${t("attachmentReader.link")}: ${attachment.url}`),
          ...present(attachment.body),
        ],
      };
    case "uploaded_file":
      return {
        cannotPreview: true,
        sections: present(
          t("attachmentReader.size", { size: formatSize(attachment.size) }),
          t("attachmentReader.type", { type: attachment.mimeType }),
        ),
      };
  }
}
