import { expect, test } from "vitest";
import {
  matchesSettingsRevealDestination,
  resolveRevealView,
  shouldConsumeSettingsReveal,
} from "./settings-reveal-match";

const appIntent = {
  id: 1,
  kind: "app" as const,
  section: "appearance",
  anchor: "settings-appearance-fonts",
};

test("a retained inactive owner does not consume, even without DOM visibility", () => {
  expect(
    shouldConsumeSettingsReveal(appIntent, false, { kind: "section", section: "appearance" }),
  ).toBe(false);
});

test("the focused intended owner consumes", () => {
  expect(
    shouldConsumeSettingsReveal(appIntent, true, { kind: "section", section: "appearance" }),
  ).toBe(true);
});

test("a focused owner for another destination does not consume (instance scope)", () => {
  expect(
    shouldConsumeSettingsReveal(appIntent, true, { kind: "section", section: "general" }),
  ).toBe(false);
  expect(shouldConsumeSettingsReveal(appIntent, true, { kind: "root" })).toBe(false);
  expect(matchesSettingsRevealDestination(appIntent, { kind: "host", section: "appearance" })).toBe(
    false,
  );
});

test("host-section intents require the matching host and section", () => {
  const hostIntent = {
    id: 2,
    kind: "host-section" as const,
    section: "providers",
    serverId: "remote-1",
  };
  expect(
    shouldConsumeSettingsReveal(hostIntent, true, {
      kind: "host",
      section: "providers",
      serverId: "remote-1",
    }),
  ).toBe(true);
  expect(
    shouldConsumeSettingsReveal(hostIntent, true, {
      kind: "host",
      section: "providers",
      serverId: "other",
    }),
  ).toBe(false);
  expect(
    shouldConsumeSettingsReveal(hostIntent, true, {
      kind: "host",
      section: "usage",
      serverId: "remote-1",
    }),
  ).toBe(false);
});

test("no intent is not consumed", () => {
  expect(shouldConsumeSettingsReveal(null, true, { kind: "section", section: "appearance" })).toBe(
    false,
  );
});

test("each device section is its own routed page, so the route names the effective section", () => {
  const revealView = resolveRevealView({ kind: "section", section: "editor" }, "editor");
  expect(revealView).toEqual({ kind: "section", section: "editor", serverId: undefined });
  const editorVimIntent = { id: 3, kind: "app" as const, section: "editor" };
  expect(shouldConsumeSettingsReveal(editorVimIntent, true, revealView)).toBe(true);
  // A search for a different section is rejected while Editor is routed.
  const generalIntent = { id: 4, kind: "app" as const, section: "general" };
  expect(shouldConsumeSettingsReveal(generalIntent, true, revealView)).toBe(false);
});

test("a root route resolves to its routed section", () => {
  expect(resolveRevealView({ kind: "root" }, "general")).toEqual({
    kind: "section",
    section: "general",
    serverId: undefined,
  });
});

test("host scope is preserved and non-host views do not leak a server id", () => {
  expect(
    resolveRevealView({ kind: "host", section: "providers", serverId: "h1" }, "general"),
  ).toEqual({ kind: "host", section: "providers", serverId: "h1" });
  expect(resolveRevealView({ kind: "section", section: "appearance" }, "appearance")).toEqual({
    kind: "section",
    section: "appearance",
    serverId: undefined,
  });
});
