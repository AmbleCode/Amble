import { describe, expect, it } from "vitest";
import type { RecoveredDatabaseNotice } from "@getpaseo/protocol/messages";
import { recoveredDatabaseResources } from "@/i18n/resources/recovered-database";
import { buildRecoveredDatabaseCallout } from "./recovered-database-callout-policy";

const notice: RecoveredDatabaseNotice = {
  recoveredAt: "2026-12-06T10:00:00.000Z",
  quarantinedTo: "/home/person/.amble/paseo.db.corrupt-x",
  readable: true,
  restored: 12,
  unreadable: 1,
  tables: [{ name: "agent_message_queue", restored: 12, unreadable: 1 }],
};

describe("buildRecoveredDatabaseCallout", () => {
  it("says what was kept and where the copy is", () => {
    const callout = buildRecoveredDatabaseCallout("host-1", notice);
    expect(callout.description).toContain("Restored: 12");
    expect(callout.description).toContain("Couldn't be read: 1");
    expect(callout.description).toContain(notice.quarantinedTo);
  });

  it("says nothing could be read when the copy was unreadable", () => {
    const callout = buildRecoveredDatabaseCallout("host-1", {
      ...notice,
      readable: false,
      restored: 0,
      unreadable: 0,
      tables: [],
    });
    expect(callout.description).toContain(
      "Nothing in the old file could be read",
    );
    expect(callout.description).toContain(notice.quarantinedTo);
  });

  it("is dismissed per computer and per recovery", () => {
    const first = buildRecoveredDatabaseCallout("host-1", notice);
    expect(buildRecoveredDatabaseCallout("host-1", notice).dismissalKey).toBe(
      first.dismissalKey,
    );
    expect(
      buildRecoveredDatabaseCallout("host-2", notice).dismissalKey,
    ).not.toBe(first.dismissalKey);
    expect(
      buildRecoveredDatabaseCallout("host-1", {
        ...notice,
        recoveredAt: "2026-12-07T09:00:00.000Z",
      }).dismissalKey,
    ).not.toBe(first.dismissalKey);
  });
});

describe("recoveredDatabaseResources", () => {
  const locales = [
    "ar",
    "de",
    "en",
    "es",
    "fr",
    "id",
    "it",
    "ja",
    "ko",
    "pl",
    "pt-BR",
    "ru",
    "tr",
    "uk",
    "zh-CN",
    "zh-TW",
  ] as const;
  const keys = ["title", "partial", "nothing", "copy"] as const;

  it.each(locales)(
    "%s has every string and keeps the placeholders",
    (locale) => {
      const strings = recoveredDatabaseResources[locale];
      for (const key of keys)
        expect(strings[key].trim().length).toBeGreaterThan(0);
      expect(strings.partial).toContain("{{restored}}");
      expect(strings.partial).toContain("{{unreadable}}");
      expect(strings.copy).toContain("{{path}}");
      expect(strings.title).toContain("Amble");
    },
  );
});
