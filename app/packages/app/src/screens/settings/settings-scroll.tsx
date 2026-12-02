import { createContext, useContext } from "react";

/**
 * Lets a settings section ask the active scroll owner to reveal a section (or an
 * inner offset within it). The continuous-settings list provides section-relative
 * offsets; the compact/plain ScrollView provides offsets from its own top. Keeping
 * the controller in context means the reveal works on native as well as web and
 * never reaches into a retained hidden copy of the page.
 */
export interface SettingsScrollController {
  /**
   * Scroll to a section (plus an optional inner offset). Returns false when the
   * owner has no measured position yet, so the caller keeps its reveal intent
   * queued instead of treating a no-op as success.
   */
  scrollToSection(id: string, offset?: number): boolean;
}

const SettingsScrollContext = createContext<SettingsScrollController | null>(null);

export const SettingsScrollProvider = SettingsScrollContext.Provider;

export function useSettingsScrollController(): SettingsScrollController | null {
  return useContext(SettingsScrollContext);
}
