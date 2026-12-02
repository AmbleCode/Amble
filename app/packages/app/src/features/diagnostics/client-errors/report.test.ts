import { describe, expect, it } from "vitest";
import {
  buildClientErrorAgentPrompt,
  buildConnectionErrorEntry,
  formatClientErrorEntry,
  formatClientErrorSection,
  CLIENT_ERROR_PROMPT_MAX_CHARS,
  CLIENT_ERROR_SECTION_MAX_ENTRIES,
} from "./report";
import type { ClientErrorEntry } from "./types";

function makeEntry(overrides: Partial<ClientErrorEntry> = {}): ClientErrorEntry {
  return {
    id: 1,
    at: "2026-09-19T10:00:00.000Z",
    source: "global",
    code: "CLIENT_UNHANDLED_ERROR",
    message: "Something broke",
    stack: "at render (app:///index.js:1:1)",
    hostServerId: null,
    ...overrides,
  };
}

describe("client error report", () => {
  it("formats one entry with its source, code and stack", () => {
    const formatted = formatClientErrorEntry(makeEntry());

    expect(formatted).toContain("source=global");
    expect(formatted).toContain("code=CLIENT_UNHANDLED_ERROR");
    expect(formatted).toContain("  Something broke");
    expect(formatted).toContain("  at render (app:///index.js:1:1)");
  });

  it("lists collected entries newest first and caps the section", () => {
    const entries = Array.from({ length: CLIENT_ERROR_SECTION_MAX_ENTRIES + 3 }, (_, index) =>
      makeEntry({ id: index, message: `failure ${index}` }),
    );

    const section = formatClientErrorSection(entries);

    expect(section).toContain(`Client errors (${entries.length} collected)`);
    expect(section.indexOf("failure 12")).toBeLessThan(section.indexOf("failure 11"));
    expect(section).toContain("[3 earlier errors omitted]");
  });

  it("reports an empty section explicitly", () => {
    expect(formatClientErrorSection([])).toContain("none collected");
  });

  it("builds the connection entry from the bounded failure code only", () => {
    const entry = buildConnectionErrorEntry({
      serverId: "host-1",
      lastError: "PREVIEW_TRANSPORT_DISCONNECTED raw socket text",
    });

    expect(entry?.code).toBe("PREVIEW_TRANSPORT_DISCONNECTED");
    expect(entry?.message).not.toContain("raw socket text");
    expect(entry?.hostServerId).toBe("host-1");
  });

  it("returns null when there is no connection failure", () => {
    expect(buildConnectionErrorEntry({ serverId: "host-1", lastError: null })).toBeNull();
    expect(buildConnectionErrorEntry({ serverId: "host-1", lastError: "   " })).toBeNull();
  });

  it("builds an agent prompt with context, errors and the diagnostic report", () => {
    const prompt = buildClientErrorAgentPrompt({
      errors: [makeEntry()],
      context: {
        platform: "ios",
        appVersion: "1.2.3",
        hostLabel: "Studio Mac",
        workspaceId: "workspace-1",
        diagnosticReport: "Amble app diagnostics\n  Platform: ios",
      },
    });

    expect(prompt).toContain("Platform: ios");
    expect(prompt).toContain("App version: 1.2.3");
    expect(prompt).toContain("Host: Studio Mac");
    expect(prompt).toContain("Workspace: workspace-1");
    expect(prompt).toContain("CLIENT_UNHANDLED_ERROR");
    expect(prompt).toContain("Client diagnostics report (secrets removed):");
    expect(prompt).toContain("Do not claim success without verification.");
  });

  it("bounds the prompt size", () => {
    const errors = Array.from({ length: 10 }, (_, index) =>
      makeEntry({ id: index, message: "x".repeat(4_000) }),
    );

    const prompt = buildClientErrorAgentPrompt({
      errors,
      context: { platform: "android", diagnosticReport: "y".repeat(12_000) },
    });

    expect(prompt.endsWith("[truncated]")).toBe(true);
    expect(prompt.length).toBeLessThanOrEqual(CLIENT_ERROR_PROMPT_MAX_CHARS + 16);
  });
});
