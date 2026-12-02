/**
 * Curated catalog of well-known apps. Metadata only: an entry carries no endpoint,
 * credential, install state or permission. Whether an app is registered comes solely
 * from the host snapshot's registered server names; setup is the existing Tools owner.
 */
export type ConnectionCategoryId =
  | "email-calendar"
  | "files"
  | "chat"
  | "dev"
  | "projects"
  | "crm-business"
  | "design-media"
  | "social";

export interface ConnectionCatalogEntry {
  id: string;
  name: string;
  category: ConnectionCategoryId;
  /** Lowercase tokens a registered server name may contain to identify this app. */
  aliases: readonly string[];
}

export const CONNECTION_CATEGORIES: readonly { id: ConnectionCategoryId; label: string }[] = [
  { id: "email-calendar", label: "Email & calendar" },
  { id: "files", label: "Files & docs" },
  { id: "chat", label: "Chat & meetings" },
  { id: "dev", label: "Code & developer" },
  { id: "projects", label: "Projects & tasks" },
  { id: "crm-business", label: "CRM & business" },
  { id: "design-media", label: "Design & data" },
  { id: "social", label: "Social" },
];

function entry(
  id: string,
  name: string,
  category: ConnectionCategoryId,
  aliases: string[] = [],
): ConnectionCatalogEntry {
  return { id, name, category, aliases: [id, ...aliases] };
}

export const CONNECTION_CATALOG: readonly ConnectionCatalogEntry[] = [
  entry("gmail", "Gmail", "email-calendar", ["google-mail"]),
  entry("outlook", "Outlook", "email-calendar", ["microsoft-mail"]),
  entry("google-calendar", "Google Calendar", "email-calendar", ["gcal"]),
  entry("google-drive", "Google Drive", "files", ["gdrive"]),
  entry("google-docs", "Google Docs", "files", ["gdocs"]),
  entry("google-sheets", "Google Sheets", "files", ["gsheets"]),
  entry("dropbox", "Dropbox", "files"),
  entry("notion", "Notion", "files"),
  entry("slack", "Slack", "chat"),
  entry("discord", "Discord", "chat"),
  entry("zoom", "Zoom", "chat"),
  entry("github", "GitHub", "dev"),
  entry("gitlab", "GitLab", "dev"),
  entry("sentry", "Sentry", "dev"),
  entry("linear", "Linear", "projects"),
  entry("jira", "Jira", "projects"),
  entry("asana", "Asana", "projects"),
  entry("trello", "Trello", "projects"),
  entry("hubspot", "HubSpot", "crm-business"),
  entry("salesforce", "Salesforce", "crm-business"),
  entry("stripe", "Stripe", "crm-business"),
  entry("shopify", "Shopify", "crm-business"),
  entry("figma", "Figma", "design-media"),
  entry("airtable", "Airtable", "design-media"),
  entry("x", "X", "social", ["twitter"]),
  entry("linkedin", "LinkedIn", "social"),
];
