import { describe, expect, test } from "vitest";
import { SERVICE_BRAND_MARK_IDS, ServiceBrandMark } from "./service-brand-marks";

/** Mirrors the host catalog so a newly surfaced service cannot ship markless. */
const CATALOG_PROVIDERS = [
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

describe("service brand marks", () => {
  test("every host provider has its own mark", () => {
    for (const providerId of CATALOG_PROVIDERS) {
      expect(SERVICE_BRAND_MARK_IDS, providerId).toContain(providerId);
    }
  });

  test("the chat platforms surfaced with Connections have marks", () => {
    expect(SERVICE_BRAND_MARK_IDS).toContain("telegram");
    expect(SERVICE_BRAND_MARK_IDS).toContain("discord");
    expect(SERVICE_BRAND_MARK_IDS).toContain("microsoft-teams");
    expect(SERVICE_BRAND_MARK_IDS).toContain("slack");
  });

  test("an unknown future provider still renders a visible fallback", () => {
    expect(SERVICE_BRAND_MARK_IDS).not.toContain("future-service");
    expect(ServiceBrandMark({ providerId: "future-service", size: 24 })).toBeTruthy();
  });
});
