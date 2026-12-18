import { describe, expect, it } from "vitest";
import { CLIENT_SLASH_COMMANDS } from "@/client-slash-commands";
import { i18n } from "./i18next";
import { LANGUAGE_OPTIONS } from "./locales";

const languages = LANGUAGE_OPTIONS.map((option) => option.value).filter(
  (value) => value !== "system",
);
await i18n.loadLanguages([...languages]);

/** Keys that have reached the screen as raw text. */
const onceMissing = [
  "common.actions.restart",
  "settings.chatContinuity.performance",
  "settings.general.language.options.uk",
  "settings.host.peerConsent.inviteExpiresLabel",
  "settings.project.scripts.discovery.add",
  "settings.project.scripts.discovery.addNamed",
  "settings.project.scripts.discovery.empty",
  "settings.project.scripts.discovery.info",
  "settings.project.scripts.discovery.search",
  "settings.project.scripts.discovery.title",
  "storePublish.loadingLocal",
  "subagents.crossHost.loading",
  "subagents.crossHost.settingsFor",
  "workspace.status.serviceRunning",
  "workspace.status.serviceUnhealthy",
];

const keys = [...CLIENT_SLASH_COMMANDS.map((command) => command.descriptionKey), ...onceMissing];

describe("client slash command descriptions and once-missing labels", () => {
  it.each(languages)("has its own text for every key in %s", (language) => {
    // `getResource` reads the language's own entry: it never falls back to English or to the key.
    const missing = keys.filter((key) => {
      const text: unknown = i18n.getResource(language, "translation", key);
      return typeof text !== "string" || text.trim() === "";
    });

    expect(missing).toEqual([]);
  });
});
