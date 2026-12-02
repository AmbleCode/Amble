export interface SentryIssueLink {
  issueId: string;
}

const ISSUE_PATTERN = /^\d{1,20}$/u;
const ORG_HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.sentry\.io$/iu;

/** Sentry issue permalinks: `sentry.io/organizations/<org>/issues/<id>` and `<org>.sentry.io/issues/<id>`. */
export function parseSentryIssueLink(value: string): SentryIssueLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !(url.hostname === "sentry.io" || ORG_HOST_PATTERN.test(url.hostname))
    )
      return null;
    const path = url.pathname.replace(/\/+$/u, "");
    const match =
      /^\/organizations\/[^/]+\/issues\/(\d{1,20})$/u.exec(path) ??
      /^\/(?:issues|share\/issue)\/(\d{1,20})$/u.exec(path);
    if (!match || !ISSUE_PATTERN.test(match[1]!)) return null;
    return { issueId: match[1]! };
  } catch {
    return null;
  }
}
