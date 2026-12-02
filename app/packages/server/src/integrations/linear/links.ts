export interface LinearIssueLink {
  workspace: string;
  identifier: string;
}

export function parseLinearIssueLink(value: string): LinearIssueLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hostname !== "linear.app"
    )
      return null;
    const match =
      /^\/([a-zA-Z0-9_-]+)\/issue\/([a-zA-Z][a-zA-Z0-9]*-[1-9][0-9]*)(?:\/[^/]*)?\/?$/u.exec(
        url.pathname,
      );
    return match ? { workspace: match[1]!, identifier: match[2]!.toUpperCase() } : null;
  } catch {
    return null;
  }
}
