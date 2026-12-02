export interface JiraIssueLink {
  site: string;
  key: string;
}

const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net$/iu;
const KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,49}-\d{1,9}$/u;

/**
 * Jira Cloud issue links. The site is part of the link, so the reader sends the
 * saved credential only to the Atlassian-hosted site the user pointed at.
 */
export function parseJiraIssueLink(value: string): JiraIssueLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !HOST_PATTERN.test(url.hostname)
    )
      return null;
    const path = url.pathname.replace(/\/+$/u, "");
    const match = /^\/browse\/([^/]+)$/u.exec(path) ?? /^\/jira\/.*\/issues\/([^/]+)$/u.exec(path);
    if (!match) return null;
    const key = match[1]!.toUpperCase();
    if (!KEY_PATTERN.test(key)) return null;
    return { site: `https://${url.hostname.toLowerCase()}`, key };
  } catch {
    return null;
  }
}

/** Delegate the email:api_token form to HTTP Basic; a bare scoped token uses Bearer. */
export function jiraAuthorization(credential: string): string {
  const separator = credential.indexOf(":");
  if (separator === -1) return `Bearer ${credential}`;
  return `Basic ${Buffer.from(credential).toString("base64")}`;
}
