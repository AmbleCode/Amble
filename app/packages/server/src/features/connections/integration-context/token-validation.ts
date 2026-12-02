/** Validate the normalized single-token value before persistence or HTTP header use. */
export function integrationTokenIssue(token: string): string | undefined {
  if (!token) return "Enter a token.";
  if (token.length > 4096) return "That token is too long.";
  if (/\s/u.test(token))
    return "That token contains whitespace. Paste it again without line breaks.";
  if (
    [...token].some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159) || code > 255;
    })
  )
    return "That token contains invalid control characters or unsupported characters.";
  return undefined;
}

/**
 * Jira Cloud uses `email:api_token` for HTTP Basic. A bare scoped API token is
 * also accepted because Atlassian scoped tokens authenticate with Bearer.
 */
export function jiraCredentialIssue(value: string): string | undefined {
  const separator = value.indexOf(":");
  // A bare value is an Atlassian scoped API token, which uses Bearer. An email
  // without the colon is a paste mistake, not a token.
  if (separator === -1)
    return value.includes("@")
      ? "Jira credentials are the account email, a colon, then the API token."
      : undefined;
  const identity = value.slice(0, separator);
  const secret = value.slice(separator + 1);
  if (!secret || !/^[^:@\s]{1,320}@[^:@\s]{1,255}\.[^:@\s]{2,64}$/u.test(identity))
    return "Jira credentials are the account email, a colon, then the API token.";
  return undefined;
}

/** Trello needs the API key and the user token together, so the saved value is `key:token`. */
export function trelloCredentialIssue(value: string): string | undefined {
  const separator = value.indexOf(":");
  if (separator === -1) return "Trello credentials are the API key, a colon, then the user token.";
  const key = value.slice(0, separator);
  const token = value.slice(separator + 1);
  if (!/^[0-9a-f]{32}$/iu.test(key) || !/^[A-Za-z0-9!_-]{16,256}$/u.test(token))
    return "Trello credentials are the API key, a colon, then the user token.";
  return undefined;
}
