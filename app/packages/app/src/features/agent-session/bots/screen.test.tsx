/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DotsScreen } from "./screen";

const fixture = vi.hoisted(() => ({
  access: "allowed" as "loading" | "allowed" | "viewer" | "unavailable",
  mounted: vi.fn(),
}));

vi.mock("./access", () => ({ useDotsAccess: () => fixture.access }));
// The Bots screen itself reads device data, so it must not mount until access is allowed.
vi.mock("./next/entry", () => ({
  NextBotsScreen: () => {
    fixture.mounted();
    return <div data-testid="bots-screen-body" />;
  },
}));
vi.mock("./styles", () => ({ styles: {} }));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
}));
vi.mock("@/components/headers/menu-header", () => ({ MenuHeader: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));

beforeEach(() => {
  fixture.access = "allowed";
  fixture.mounted.mockClear();
});
afterEach(cleanup);

function redirectHref(view: ReturnType<typeof render>) {
  return view.queryByTestId("redirect")?.getAttribute("data-href") ?? null;
}

test("the Bots route still sends saved-app viewers to the restricted viewer", () => {
  fixture.access = "viewer";

  const view = render(<DotsScreen />);

  expect(redirectHref(view)).toBe("/viewer");
  expect(fixture.mounted).not.toHaveBeenCalled();
});

test("the Bots route keeps access loading feedback instead of redirecting", () => {
  fixture.access = "loading";

  const view = render(<DotsScreen />);

  expect(redirectHref(view)).toBeNull();
  expect(view.getByText("Loading…")).toBeTruthy();
  expect(fixture.mounted).not.toHaveBeenCalled();
});

test("unchecked access shows no Bots screen", () => {
  fixture.access = "unavailable";

  render(<DotsScreen />);

  expect(fixture.mounted).not.toHaveBeenCalled();
});

test("the Bots screen mounts once access is allowed", () => {
  const view = render(<DotsScreen />);

  expect(view.getByTestId("bots-screen-body")).toBeTruthy();
});
