/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ManagerPage } from "./index";

const fixture = vi.hoisted(() => ({ screenLoads: 0 }));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
}));
// A module-load sentinel, not acceptance of the full page's UI/runtime.
vi.mock("../screen", () => {
  fixture.screenLoads++;
  return { ManagerScreen: () => <div data-testid="full-page">Manager page</div> };
});
beforeEach(() => {
  fixture.screenLoads = 0;
});
afterEach(cleanup);

test("the direct route always loads the full page; no Experiments switch gates it", async () => {
  const view = render(<ManagerPage serverId="alias" renderWorkspace={vi.fn()} />);
  await waitFor(() => expect(view.getByTestId("full-page")).toBeTruthy());
  expect(view.queryByTestId("redirect")).toBeNull();
  expect(fixture.screenLoads).toBe(1);
});
test("legacy context links use the focused route", () => {
  const view = render(
    <ManagerPage serverId="alias" requestedContextId="opaque-intent" renderWorkspace={vi.fn()} />,
  );
  expect(view.getByTestId("redirect").getAttribute("data-href")).toBe(
    "/h/alias/manager-context?managerContext=opaque-intent",
  );
  expect(fixture.screenLoads).toBe(0);
});
