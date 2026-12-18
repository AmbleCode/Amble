import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { secureKeysResources } from "@/i18n/resources/secure-keys";
import { buildSecureKeysSubmit, parseSecureKeysPrompt } from "./secure-keys";

function request(overrides: Partial<AgentPermissionRequest> = {}): AgentPermissionRequest {
  return {
    id: "secure-keys:1",
    provider: "claude" as AgentPermissionRequest["provider"],
    name: "secure_key_entry",
    kind: "other",
    metadata: {
      ambleSecureKeys: {
        path: "/work/app/.env",
        gitTracks: true,
        fields: [
          { name: "API_KEY", description: "From the dashboard" },
          { name: "API_SECRET", description: null },
        ],
      },
    },
    actions: [
      { id: "submit", label: "Save", behavior: "allow" },
      { id: "dismiss", label: "Dismiss", behavior: "deny" },
    ],
    ...overrides,
  };
}

describe("secure keys prompt", () => {
  it("reads the names, hints and destination from the host's prompt", () => {
    expect(parseSecureKeysPrompt(request())).toEqual({
      path: "/work/app/.env",
      gitTracks: true,
      fields: [
        { name: "API_KEY", description: "From the dashboard" },
        { name: "API_SECRET", description: null },
      ],
    });
  });

  it("leaves other permission requests alone", () => {
    expect(parseSecureKeysPrompt(request({ metadata: undefined }))).toBeNull();
    expect(parseSecureKeysPrompt(request({ actions: [] }))).toBeNull();
    expect(
      parseSecureKeysPrompt(request({ metadata: { ambleSecureKeys: { path: "x", fields: [] } } })),
    ).toBeNull();
  });

  it("sends only the requested names, once every field is filled", () => {
    const prompt = parseSecureKeysPrompt(request())!;
    expect(buildSecureKeysSubmit(prompt, new Map([["API_KEY", "a"]]))).toBeNull();
    expect(
      buildSecureKeysSubmit(
        prompt,
        new Map([
          ["API_KEY", "a\nb"],
          ["API_SECRET", "c"],
        ]),
      ),
    ).toBeNull();
    expect(
      buildSecureKeysSubmit(
        prompt,
        new Map([
          ["API_KEY", "a"],
          ["API_SECRET", " b "],
          ["STRAY", "c"],
        ]),
      ),
    ).toEqual({
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { values: { API_KEY: "a", API_SECRET: " b " } },
    });
  });
});

describe("secure keys strings", () => {
  const english = secureKeysResources.en;
  const locales = Object.keys(secureKeysResources) as Array<keyof typeof secureKeysResources>;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual(
      ["ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"].sort(),
    );
  });

  it.each(locales)("%s has the same nonempty keys and placeholders as English", (locale) => {
    expect(Object.keys(secureKeysResources[locale])).toEqual(Object.keys(english));
    for (const [key, text] of Object.entries(secureKeysResources[locale])) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(text.match(/\{\{\w+\}\}/g)).toEqual(
        english[key as keyof typeof english].match(/\{\{\w+\}\}/g),
      );
    }
  });
});
