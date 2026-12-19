/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PromptCacheStatus } from "./status";

vi.mock("react-native", () => ({
  View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en" } }),
}));

vi.stubGlobal("React", React);
afterEach(cleanup);

it("says whether the prompt cache is live or cold", () => {
  const view = render(<PromptCacheStatus warmUntil={Date.now() / 1000 + 180} />);
  expect(screen.getByText("promptCache.live")).toBeTruthy();

  view.rerender(<PromptCacheStatus warmUntil={Date.now() / 1000 - 1} />);
  expect(screen.getByText("promptCache.cold")).toBeTruthy();
});

it("shows nothing until the host reports a deadline", () => {
  render(<PromptCacheStatus />);
  expect(screen.queryByTestId("prompt-cache-status")).toBeNull();
});
