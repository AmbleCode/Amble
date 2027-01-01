/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { SessionLinkViewer } from "./link-viewer";

void i18n;

vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: React.PropsWithChildren) => <button type="button">{children}</button>,
}));

afterEach(cleanup);

it("says what is wrong with a bad link without showing an error code", async () => {
  const load = vi.fn();
  const view = render(<SessionLinkViewer id="bad" secret="bad" client={{ load } as never} />);

  expect(await view.findByText(/^This link is invalid/)).toBeTruthy();
  expect(view.queryByText(/SESSION_LINK_/)).toBeNull();
  expect(load).not.toHaveBeenCalled();
});
