import { describe, expect, test } from "vitest";
import {
  CONNECTED_APPLICATION_META,
  connectedApplicationDescriptionKey,
  connectedApplicationSearchText,
  connectedApplicationSetupUrl,
  connectedApplicationTokenCopy,
  connectedApplicationVendor,
} from "./providers";

/** Mirrors the host catalog: 14 OAuth services and 13 token services. */
const OAUTH_PROVIDERS = [
  "gmail",
  "google-calendar",
  "google-drive",
  "google-tasks",
  "google-contacts",
  "google-docs",
  "google-sheets",
  "outlook",
  "microsoft-calendar",
  "onedrive",
  "microsoft-todo",
  "onenote",
  "sharepoint",
  "microsoft-contacts",
];

const TOKEN_PROVIDERS = [
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "gitlab",
  "jira",
  "asana",
  "trello",
  "sentry",
  "airtable",
  "notion",
  "figma",
];

describe("connected application metadata", () => {
  test("names a vendor and a description for every catalog provider", () => {
    for (const providerId of [...OAUTH_PROVIDERS, ...TOKEN_PROVIDERS]) {
      expect(CONNECTED_APPLICATION_META[providerId], providerId).toBeTruthy();
      expect(connectedApplicationVendor(providerId), providerId).toBeTruthy();
      expect(connectedApplicationDescriptionKey(providerId), providerId).not.toBe(
        "serviceConnections.description",
      );
    }
  });

  test("authorizes read-only access for OAuth services and reads links for token services", () => {
    for (const providerId of OAUTH_PROVIDERS) {
      expect(connectedApplicationDescriptionKey(providerId), providerId).toMatch(
        /^serviceConnections\.capabilities\./,
      );
    }
    for (const providerId of TOKEN_PROVIDERS) {
      expect(connectedApplicationDescriptionKey(providerId), providerId).not.toMatch(
        /^serviceConnections\.capabilities\./,
      );
    }
  });

  test("every token service has a label and hint for its editor", () => {
    for (const providerId of TOKEN_PROVIDERS) {
      const copy = connectedApplicationTokenCopy(providerId);
      expect(copy.labelKey, providerId).toBeTruthy();
      expect(copy.hintKey, providerId).toBeTruthy();
    }
    expect(connectedApplicationTokenCopy("gmail")).toEqual({
      labelKey: "settings.integrations.connection.tokenLabel",
      hintKey: "settings.integrations.connection.tokenHint",
    });
  });

  test("token services with a documented setup keep their guide link", () => {
    expect(connectedApplicationSetupUrl("github")).toContain("github.com");
    expect(connectedApplicationSetupUrl("jira")).toContain("atlassian.com");
    expect(connectedApplicationSetupUrl("gmail")).toContain("google.com");
  });

  test("search text covers vendor and provider aliases without inventing services", () => {
    expect(connectedApplicationSearchText("gmail")).toContain("google");
    expect(connectedApplicationSearchText("microsoft-teams")).toContain("microsoft");
    expect(connectedApplicationSearchText("unknown-future-service")).toBe("");
  });
});
