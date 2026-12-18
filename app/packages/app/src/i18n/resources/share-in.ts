import type { SupportedLocale } from "../locales";

// Strings for the system share sheet's "Send to Amble" entry. Only English is written so far;
// the other locales carry the English copy until they are translated, so the catalog type
// holds in every language and nothing renders as a missing key.
const en = {
  title: "Send to Amble",
  intro:
    "Choose a project to start a chat with these {{count}} shared items. Nothing is sent until you send them.",
  intro_one:
    "Choose a project to start a chat with this shared item. Nothing is sent until you send it.",
  intro_other:
    "Choose a project to start a chat with these {{count}} shared items. Nothing is sent until you send them.",
  skipped: "{{count}} shared items could not be read and were left out.",
  skipped_one: "{{count}} shared item could not be read and was left out.",
  skipped_other: "{{count}} shared items could not be read and were left out.",
  noProjects:
    "No projects are available. Open Amble, connect a computer and add a project, then share again.",
  failed:
    "Could not prepare the shared items. Nothing was sent. Try again or cancel. (SHARE_IN_FAILED)",
  cancel: "Cancel",
  linkTitle: "New chat from a link",
  linkIntro: "Choose a project to start a chat with this text. Nothing is sent until you send it.",
  linkTooLong: "This link's text is too long to open. Nothing was sent. (SHARE_IN_LINK_TOO_LONG)",
  linkFailed: "Could not start the chat. Nothing was sent. Try again or cancel. (SHARE_IN_FAILED)",
  linkNoProjects:
    "No projects are available. Connect a computer and add a project, then open the link again.",
};

type Copy = typeof en;

export const shareInResources: Record<SupportedLocale, Copy> = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko: en,
  "pt-BR": en,
  ru: en,
  uk: en,
  "zh-CN": en,
};
