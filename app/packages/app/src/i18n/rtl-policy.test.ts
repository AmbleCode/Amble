import { describe, expect, it } from "vitest";
import { applyLayoutDirection, isRtlLocale, type LayoutDirectionManager } from "./rtl-policy";
import { LANGUAGE_OPTIONS, type SupportedLocale } from "./locales";

function fakeManager(isRTL: boolean) {
  const calls: string[] = [];
  const manager: LayoutDirectionManager = {
    isRTL,
    allowRTL: (value) => calls.push(`allow:${value}`),
    forceRTL: (value) => calls.push(`force:${value}`),
  };
  return { manager, calls };
}

describe("layout direction", () => {
  it("selects RTL only for Arabic", () => {
    const locales = LANGUAGE_OPTIONS.filter((option) => option.value !== "system").map(
      (option) => option.value as SupportedLocale,
    );
    expect(locales.filter(isRtlLocale)).toEqual(["ar"]);
  });

  it("sets the RTL flags for Arabic and requires a reload from an LTR layout", () => {
    const { manager, calls } = fakeManager(false);
    expect(applyLayoutDirection("ar", manager)).toEqual({ wantsRtl: true, reloadRequired: true });
    expect(calls).toEqual(["allow:true", "force:true"]);
  });

  it("clears the flags for other locales and requires a reload from an RTL layout", () => {
    const { manager, calls } = fakeManager(true);
    expect(applyLayoutDirection("en", manager)).toEqual({ wantsRtl: false, reloadRequired: true });
    expect(calls).toEqual(["allow:false", "force:false"]);
  });

  it("needs no reload when the layout already matches", () => {
    expect(applyLayoutDirection("ar", fakeManager(true).manager).reloadRequired).toBe(false);
    expect(applyLayoutDirection("uk", fakeManager(false).manager).reloadRequired).toBe(false);
  });
});
