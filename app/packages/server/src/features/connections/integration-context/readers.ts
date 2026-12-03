import {
  fetchDiscordContext,
  parseDiscordMessageLink,
} from "../../../integrations/discord/index.js";
import { fetchLinearContext, parseLinearIssueLink } from "../../../integrations/linear/index.js";
import { fetchGitHubContext, parseGitHubContextLink } from "../../../integrations/github/index.js";
import { fetchNotionContext, parseNotionPageLink } from "../../../integrations/notion/index.js";
import {
  fetchGitLabContext,
  parseGitLabDiscussionLink,
} from "../../../integrations/gitlab/index.js";
import { fetchJiraContext, parseJiraIssueLink } from "../../../integrations/jira/index.js";
import { fetchAsanaContext, parseAsanaTaskLink } from "../../../integrations/asana/index.js";
import { fetchTrelloContext, parseTrelloCardLink } from "../../../integrations/trello/index.js";
import {
  fetchAirtableContext,
  parseAirtableRecordLink,
} from "../../../integrations/airtable/index.js";
import { fetchSentryContext, parseSentryIssueLink } from "../../../integrations/sentry/index.js";
import { fetchFigmaContext, parseFigmaFileLink } from "../../../integrations/figma/index.js";
import type { ReadContext } from "../../../integrations/context-reader/index.js";
import type { LinkedContextProviderId } from "./credentials.js";

interface ContextReader {
  provider: LinkedContextProviderId;
  label: string;
  credentialDescription: string;
  read(credential: string, signal?: AbortSignal): Promise<ReadContext>;
}

/** Link parsing selects a fixed API adapter; pasted URLs never become fetch destinations. */
export function matchContextReader(url: string, fetchImpl?: typeof fetch): ContextReader | null {
  const discord = parseDiscordMessageLink(url);
  if (discord)
    return {
      provider: "discord",
      label: "Discord",
      credentialDescription: "a Discord bot token",
      read: (token, signal) => fetchDiscordContext({ token, link: discord, fetchImpl, signal }),
    };
  const linear = parseLinearIssueLink(url);
  if (linear)
    return {
      provider: "linear",
      label: "Linear",
      credentialDescription: "a Linear personal API key with read access",
      read: (apiKey, signal) => fetchLinearContext({ apiKey, link: linear, fetchImpl, signal }),
    };
  const github = parseGitHubContextLink(url);
  if (github)
    return {
      provider: "github",
      label: "GitHub",
      credentialDescription: "a GitHub personal access token with repository read access",
      read: (token, signal) => fetchGitHubContext({ token, link: github, fetchImpl, signal }),
    };
  const gitlab = parseGitLabDiscussionLink(url);
  if (gitlab)
    return {
      provider: "gitlab",
      label: "GitLab",
      credentialDescription: "a gitlab.com personal access token with read_api scope",
      read: (token, signal) => fetchGitLabContext({ token, link: gitlab, fetchImpl, signal }),
    };
  const jira = parseJiraIssueLink(url);
  if (jira)
    return {
      provider: "jira",
      label: "Jira",
      credentialDescription: "the Jira account email and API token as email:api_token",
      read: (token, signal) => fetchJiraContext({ token, link: jira, fetchImpl, signal }),
    };
  const asana = parseAsanaTaskLink(url);
  if (asana)
    return {
      provider: "asana",
      label: "Asana",
      credentialDescription: "an Asana personal access token with task read access",
      read: (token, signal) => fetchAsanaContext({ token, link: asana, fetchImpl, signal }),
    };
  const trello = parseTrelloCardLink(url);
  if (trello)
    return {
      provider: "trello",
      label: "Trello",
      credentialDescription: "the Trello API key and user token as key:token",
      read: (token, signal) => fetchTrelloContext({ token, link: trello, fetchImpl, signal }),
    };
  const airtable = parseAirtableRecordLink(url);
  if (airtable)
    return {
      provider: "airtable",
      label: "Airtable",
      credentialDescription: "an Airtable personal access token with data.records:read",
      read: (token, signal) => fetchAirtableContext({ token, link: airtable, fetchImpl, signal }),
    };
  const sentry = parseSentryIssueLink(url);
  if (sentry)
    return {
      provider: "sentry",
      label: "Sentry",
      credentialDescription: "a Sentry auth token with issue and event read access",
      read: (token, signal) => fetchSentryContext({ token, link: sentry, fetchImpl, signal }),
    };
  const figma = parseFigmaFileLink(url);
  if (figma)
    return {
      provider: "figma",
      label: "Figma",
      credentialDescription: "a Figma personal access token with file read access",
      read: (token, signal) => fetchFigmaContext({ token, link: figma, fetchImpl, signal }),
    };
  const notion = parseNotionPageLink(url);
  if (notion)
    return {
      provider: "notion",
      label: "Notion",
      credentialDescription:
        "a Notion internal connection token with Read content access to the page",
      read: (token, signal) => fetchNotionContext({ token, link: notion, fetchImpl, signal }),
    };
  return null;
}
