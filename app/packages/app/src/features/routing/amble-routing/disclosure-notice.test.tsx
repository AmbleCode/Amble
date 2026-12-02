/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ambleRoutingDisclosure } from "@/i18n/resources/amble-routing-disclosure";
import { DisclosureNotice } from "./disclosure-notice";

Object.assign(globalThis, { React });
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key === "ambleRouting.disclosure.notice" ? ambleRoutingDisclosure.notice : key,
  }),
}));
afterEach(cleanup);

test("is a note with the owner-approved text and nothing that can hide it", () => {
  const view = render(<DisclosureNotice />);
  const note = view.getByRole("note");
  expect(note.textContent).toBe(ambleRoutingDisclosure.notice);
  expect(view.queryAllByRole("button")).toHaveLength(0);
  expect(view.queryAllByRole("alert")).toHaveLength(0);
});

test("says the person is responsible and never that a provider permits this", () => {
  const text = ambleRoutingDisclosure.notice.toLowerCase();
  expect(text).toContain("you're responsible for following each provider's terms");
  expect(text).toContain("not for jumping between free accounts or free tiers");
  expect(text).not.toMatch(/(permits?|approves?|endorses?|allowed by)/);
  for (const value of Object.values(ambleRoutingDisclosure)) {
    expect(value.toLowerCase()).not.toMatch(/providers? (permit|approve|endorse)/);
  }
});
