/** Entities keep literal brackets out of both Markdown link and math syntax. */
export function escapeMarkdownImageAlt(value: string): string {
  return value.replace(/[\\[\]]/g, (character) => {
    if (character === "\\") return "\\\\";
    if (character === "[") return "&#91;";
    return "&#93;";
  });
}
