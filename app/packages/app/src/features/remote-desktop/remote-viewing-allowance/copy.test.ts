import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { RemoteViewingDenial } from "./classify";
import {
  formatResetDate,
  remoteViewingNoticeCopy,
  SELF_HOSTED_REMOTE_DOCS_URL,
} from "./copy";
import { openPlans, registerPlansOpener } from "./open-plans";

const nativePlatform = vi.hoisted(() => ({ os: "android" }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return nativePlatform.os;
    },
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  nativePlatform.os = "android";
});

const exhausted: RemoteViewingDenial = {
  kind: "exhausted",
  relation: "same",
  code: "PREVIEW_PAID_REQUIRED",
  resetAt: null,
};

const localOnly: RemoteViewingDenial = {
  kind: "localOnly",
  relation: "same",
  code: "PREVIEW_PAID_REQUIRED",
  resetAt: null,
};

describe("remoteViewingNoticeCopy", () => {
  it("points a Free host's viewer at the own-connection guide, and nobody else", () => {
    expect(remoteViewingNoticeCopy(localOnly).selfConnectHref).toBe(
      SELF_HOSTED_REMOTE_DOCS_URL,
    );
    expect(SELF_HOSTED_REMOTE_DOCS_URL).toBe(
      "https://www.amblecode.com/docs/self-hosted-remote-access.html",
    );
    expect(remoteViewingNoticeCopy(exhausted).selfConnectHref).toBeNull();
    expect(i18n.t("remoteViewingAllowance.selfConnect")).toBe(
      "Set up your own connection",
    );
  });

  it("tells a Free host's viewer remote viewing is Premium and above and the local network works", () => {
    const copy = remoteViewingNoticeCopy(localOnly);
    expect(copy.title).toBe("Remote viewing is on Premium and above");
    expect(copy.body).toContain("Amble Premium and above");
    expect(copy.body).toContain("local network still works");
    expect(copy.body).not.toMatch(/30 minutes|used up|resets/i);
    expect(copy.canUpgradeHere).toBe(true);
    expect(
      remoteViewingNoticeCopy({ ...localOnly, relation: "unknown" })
        .canUpgradeHere,
    ).toBe(false);
  });

  it("omits upgrade guidance and purchase actions where in-app purchases are unavailable", () => {
    nativePlatform.os = "ios";
    vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
    const copy = remoteViewingNoticeCopy(localOnly);
    expect(copy.canUpgradeHere).toBe(false);
    expect(copy.body).not.toMatch(/upgrade|pro|subscription/i);
    expect(copy.body).toContain("local network still works");
  });

  it("iOS keeps reset recovery and omits all purchase actions and upgrade guidance", () => {
    nativePlatform.os = "ios";
    vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
    for (const denial of [
      exhausted,
      { ...exhausted, relation: "unknown" as const },
      { ...exhausted, kind: "probable" as const },
    ]) {
      const copy = remoteViewingNoticeCopy(denial);
      expect(copy.canUpgradeHere).toBe(false);
      expect(copy.body).not.toMatch(/upgrade|pro|subscription|desktop/i);
      expect(copy.body).toContain("local network");
    }
    expect(
      remoteViewingNoticeCopy({ ...exhausted, resetAt: "2026-11-01T00:00:00Z" })
        .body,
    ).toContain("Nov 1 UTC");
    const opener = vi.fn();
    const unregister = registerPlansOpener(opener);
    try {
      openPlans();
      expect(opener).not.toHaveBeenCalled();
      nativePlatform.os = "android";
      openPlans();
      expect(opener).toHaveBeenCalledOnce();
    } finally {
      unregister();
    }
  });
  it("tells the account owner to upgrade and offers the action", () => {
    expect(remoteViewingNoticeCopy(exhausted)).toEqual({
      title: "Remote viewing time used up",
      body: "You have used your 30 minutes of remote viewing for this month. Upgrade to Premium to continue.",
      canUpgradeHere: true,
      selfConnectHref: null,
    });
  });

  it("states the reset only when the account's own meter supplied the date", () => {
    const copy = remoteViewingNoticeCopy({
      ...exhausted,
      resetAt: "2026-11-01T00:00:00Z",
    });
    expect(copy.body).toContain("Nov 1 UTC");
    expect(copy.canUpgradeHere).toBe(true);
    expect(
      remoteViewingNoticeCopy({ ...exhausted, resetAt: "not a date" }).body,
    ).not.toContain("resets");
  });

  it("does not push this phone's purchase when another account owns the allowance", () => {
    const copy = remoteViewingNoticeCopy({ ...exhausted, relation: "unknown" });
    expect(copy.body).toBe(
      "Remote viewing time for this computer’s account is used up for this month. The account owner can upgrade to Premium to continue.",
    );
    expect(copy.canUpgradeHere).toBe(false);
  });

  it("hedges when exhaustion is only probable", () => {
    const copy = remoteViewingNoticeCopy({
      ...exhausted,
      kind: "probable",
      relation: "unknown",
    });
    expect(copy.title).toBe("Remote viewing unavailable");
    expect(copy.body).toMatch(/may be out of/);
    expect(copy.canUpgradeHere).toBe(false);
  });

  it("is translated for every supported locale", async () => {
    await i18n.loadLanguages([
      "ar",
      "de",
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
    ]);
    const english = remoteViewingNoticeCopy(exhausted);
    const englishLocalOnly = remoteViewingNoticeCopy(localOnly);
    for (const language of [
      "ar",
      "de",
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
    ]) {
      await i18n.changeLanguage(language);
      try {
        const local = remoteViewingNoticeCopy(localOnly);
        expect(local.title, language).not.toBe(englishLocalOnly.title);
        expect(local.body, language).not.toBe(englishLocalOnly.body);
        const copy = remoteViewingNoticeCopy(exhausted);
        expect(copy.title, language).not.toBe(english.title);
        expect(copy.body, language).not.toBe(english.body);
      } finally {
        await i18n.changeLanguage("en");
      }
    }
  });
});

describe("formatResetDate", () => {
  it("names the UTC day like the Account usage rows", () => {
    expect(formatResetDate("2026-11-01T00:00:00Z")).toBe("Nov 1 UTC");
    expect(formatResetDate("garbage")).toBeNull();
  });
});

describe("remoteViewingNoticeCopy for a paid plan's hours", () => {
  const hoursUsed: RemoteViewingDenial = {
    kind: "hoursUsed",
    relation: "same",
    code: "PREVIEW_PAID_REQUIRED",
    resetAt: "2026-12-01T00:00:00Z",
  };

  it("names the plan's hours, the real reset date and the local network, with no upgrade or Free wording", () => {
    const copy = remoteViewingNoticeCopy(hoursUsed);
    expect(copy.title).toBe("Monthly remote viewing used up");
    expect(copy.body).toContain("remote viewing hours on your plan");
    expect(copy.body).toContain("They reset Dec 1 UTC");
    expect(copy.body).toContain("The local network still works");
    expect(copy.body).not.toMatch(/30 minutes|free|upgrade/i);
    expect(copy.canUpgradeHere).toBe(false);
    expect(copy.selfConnectHref).toBeNull();
  });

  it("omits the reset sentence when no date is known and never promises one", () => {
    const copy = remoteViewingNoticeCopy({ ...hoursUsed, resetAt: null });
    expect(copy.body).not.toMatch(/reset/i);
  });

  it("is translated in every supported locale with its reset date placeholder", async () => {
    const { remoteViewingAllowanceResources } =
      await import("@/i18n/resources/remote-viewing-allowance");
    for (const [locale, strings] of Object.entries(
      remoteViewingAllowanceResources,
    )) {
      expect(strings.hoursUsedTitle, locale).toBeTruthy();
      expect(strings.hoursUsedBody, locale).toBeTruthy();
      expect(strings.hoursUsedBodyReset, locale).toContain("{{date}}");
      expect(strings.hoursUsedBody, locale).not.toContain("{{date}}");
    }
  });
});
