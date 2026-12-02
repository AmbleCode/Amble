import { expect, test } from "vitest";
import { SETTINGS_SECTION_SLUGS } from "@/utils/host-routes";
import { APP_RAIL_ORDER } from "../task-groups";
import { APP_SETTINGS_DESTINATIONS } from "../settings-destinations";
import { APP_SECTION_ROW_KEYS } from "../settings-search-index";

test("Sidebar is its own settings section placed right after Appearance", () => {
  expect(SETTINGS_SECTION_SLUGS).toContain("sidebar");
  const rail = [...APP_RAIL_ORDER];
  expect(rail.indexOf("sidebar")).toBe(rail.indexOf("appearance") + 1);
  expect(APP_SETTINGS_DESTINATIONS.some((item) => item.id === "sidebar")).toBe(true);
});

test("Appearance no longer lists the moved Sidebar controls", () => {
  expect(APP_SECTION_ROW_KEYS.appearance).not.toContain("settings.sections.sidebar");
});
