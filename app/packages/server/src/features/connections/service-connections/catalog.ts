import type { ServiceConnectionCategory } from "@getpaseo/protocol/messages";

export interface OAuthServiceDefinition {
  providerId: string;
  displayName: string;
  category: ServiceConnectionCategory;
  family: "google" | "microsoft";
  scopes: readonly string[];
}

/**
 * Service scopes stay separate: connecting mail never grants calendar or file
 * access. Each service is its own attempt, so adding a row never changes the
 * scopes an existing row requests.
 */
export const OAUTH_SERVICES: readonly OAuthServiceDefinition[] = [
  {
    providerId: "gmail",
    displayName: "Gmail",
    category: "email",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
  },
  {
    providerId: "google-calendar",
    displayName: "Google Calendar",
    category: "calendar",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
  },
  {
    providerId: "google-drive",
    displayName: "Google Drive",
    category: "files",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  },
  {
    providerId: "google-tasks",
    displayName: "Google Tasks",
    category: "projects",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/tasks.readonly"],
  },
  {
    providerId: "google-contacts",
    displayName: "Google Contacts",
    category: "email",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/contacts.readonly"],
  },
  {
    providerId: "google-docs",
    displayName: "Google Docs",
    category: "files",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/documents.readonly"],
  },
  {
    providerId: "google-sheets",
    displayName: "Google Sheets",
    category: "files",
    family: "google",
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  },
  {
    providerId: "outlook",
    displayName: "Outlook Mail",
    category: "email",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Mail.Read"],
  },
  {
    providerId: "microsoft-calendar",
    displayName: "Outlook Calendar",
    category: "calendar",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Calendars.Read"],
  },
  {
    providerId: "onedrive",
    displayName: "OneDrive",
    category: "files",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Files.Read"],
  },
  {
    providerId: "microsoft-todo",
    displayName: "Microsoft To Do",
    category: "projects",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Tasks.Read"],
  },
  {
    providerId: "onenote",
    displayName: "OneNote",
    category: "files",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Notes.Read"],
  },
  {
    providerId: "sharepoint",
    displayName: "SharePoint",
    category: "files",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Sites.Read.All"],
  },
  {
    providerId: "microsoft-contacts",
    displayName: "Outlook Contacts",
    category: "email",
    family: "microsoft",
    scopes: ["https://graph.microsoft.com/Contacts.Read"],
  },
];

export function findOAuthService(providerId: string): OAuthServiceDefinition | undefined {
  return OAUTH_SERVICES.find((service) => service.providerId === providerId);
}

/**
 * Token services. Saving and listing a token provider travels through
 * `IntegrationConnectionProviderSchema`; older clients receive only the
 * providers their accepted list names. Context-read protocol replies still
 * project the legacy six-provider document enum.
 */
export const TOKEN_SERVICES = [
  { providerId: "slack", displayName: "Slack", category: "messaging" },
  { providerId: "microsoft-teams", displayName: "Microsoft Teams", category: "messaging" },
  { providerId: "discord", displayName: "Discord", category: "messaging" },
  { providerId: "linear", displayName: "Linear", category: "projects" },
  { providerId: "github", displayName: "GitHub", category: "projects" },
  { providerId: "gitlab", displayName: "GitLab", category: "projects" },
  { providerId: "jira", displayName: "Jira", category: "projects" },
  { providerId: "asana", displayName: "Asana", category: "projects" },
  { providerId: "trello", displayName: "Trello", category: "projects" },
  { providerId: "sentry", displayName: "Sentry", category: "projects" },
  { providerId: "airtable", displayName: "Airtable", category: "files" },
  { providerId: "notion", displayName: "Notion", category: "files" },
  { providerId: "figma", displayName: "Figma", category: "files" },
] as const;
