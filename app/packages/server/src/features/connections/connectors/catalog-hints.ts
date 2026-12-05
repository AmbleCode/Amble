/**
 * Presentation hints the host publishes with the catalogue, so a client does not carry its own
 * copy of them. Static data, like the rest of the catalogue: no credential, no permission default.
 *
 * - `featuredRank`: where the app sits in the Popular row; 1 is first. Apps without one are not
 *   suggested. A client shows up to its own limit and skips apps that are already connected.
 * - `consoleUrl`: where the person creates the OAuth application the vendor requires.
 */
export interface ConnectorCatalogHint {
  featuredRank?: number;
  consoleUrl?: string;
}

const GOOGLE_CONSOLE = "https://console.cloud.google.com/apis/credentials";

export const CONNECTOR_CATALOG_HINTS: Readonly<Record<string, ConnectorCatalogHint>> = {
  gmail: { featuredRank: 1, consoleUrl: GOOGLE_CONSOLE },
  "google-calendar": { featuredRank: 2, consoleUrl: GOOGLE_CONSOLE },
  "google-drive": { featuredRank: 3, consoleUrl: GOOGLE_CONSOLE },
  // Hidden from the catalogue for now, so it carries no rank; the link is ready for when it returns.
  slack: { consoleUrl: "https://api.slack.com/apps" },
  github: { featuredRank: 4, consoleUrl: "https://github.com/settings/developers" },
  notion: { featuredRank: 5 },
  linear: { featuredRank: 6 },
};
