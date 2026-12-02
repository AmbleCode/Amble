export interface GitHubContextLink {
  owner: string;
  repo: string;
  kind: "issues" | "pull";
  number: number;
}

/** Only GitHub.com issue/PR conversation links, never an arbitrary API origin. */
export function parseGitHubContextLink(value: string): GitHubContextLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const match =
      /^\/([a-z\d](?:[a-z\d-]{0,38}))\/([a-z\d_.-]{1,100})\/(issues|pull)\/([1-9]\d*)\/?$/iu.exec(
        url.pathname,
      );
    if (!match || match[2] === "." || match[2] === "..") return null;
    const number = Number(match[4]);
    if (!Number.isSafeInteger(number)) return null;
    return {
      owner: match[1],
      repo: match[2],
      kind: match[3].toLowerCase() as "issues" | "pull",
      number,
    };
  } catch {
    return null;
  }
}
