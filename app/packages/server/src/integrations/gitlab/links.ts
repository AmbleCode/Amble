export interface GitLabDiscussionLink {
  projectPath: string;
  kind: "issues" | "merge_requests";
  iid: number;
}

const SEGMENT_PATTERN = /^[A-Za-z0-9_.-]{1,255}$/u;

/** Only gitlab.com issue and merge request permalinks, never an arbitrary API origin. */
export function parseGitLabDiscussionLink(value: string): GitLabDiscussionLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "gitlab.com" ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const match = /^(.*)\/-\/(issues|merge_requests)\/([1-9]\d{0,8})(?:\/.*)?$/u.exec(
      url.pathname.replace(/\/+$/u, ""),
    );
    if (!match) return null;
    const segments = match[1]!.replace(/^\/+/u, "").split("/");
    if (
      segments.length === 0 ||
      segments.length > 20 ||
      segments.some(
        (segment) => segment === "." || segment === ".." || !SEGMENT_PATTERN.test(segment),
      )
    )
      return null;
    return {
      projectPath: segments.join("/"),
      kind: match[2] as GitLabDiscussionLink["kind"],
      iid: Number(match[3]),
    };
  } catch {
    return null;
  }
}
