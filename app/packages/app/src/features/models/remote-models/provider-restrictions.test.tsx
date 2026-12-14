/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { providerRestrictionsResources } from "../../../i18n/resources/provider-restrictions";
import {
  isSharingRestrictedProvider,
  sharingTermsUrl,
} from "@/utils/provider-terms";
import {
  ProviderRestrictedTag,
  ProviderRestrictionsWarning,
} from "./provider-restrictions";

const opened = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: opened }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: { provider?: string }) => {
      const en = providerRestrictionsResources.en as Record<string, string>;
      const text = en[key.replace("providerRestrictions.", "")] ?? key;
      return text.replace("{{provider}}", vars?.provider ?? "");
    },
  }),
}));

afterEach(() => {
  cleanup();
  opened.mockClear();
});

test("the warning names the restriction and is announced as an alert", () => {
  const view = render(<ProviderRestrictionsWarning testID="w" />);
  expect(view.getByText("Provider restrictions apply")).toBeTruthy();
  expect(view.getByText(/may get your account banned/)).toBeTruthy();
  expect(view.getByTestId("w").getAttribute("role")).toBe("alert");
});

test.each([
  "claude",
  "codex",
  "gemini",
  "cursor",
  "kimi-coding",
  "openrouter",
  "opencode",
])("tags %s as restricted with an https terms link", (p) => {
  const view = render(<ProviderRestrictedTag provider={p} providerLabel={p} />);
  expect(view.getByText("Restricted")).toBeTruthy();
  fireEvent.click(view.getByTestId(`${p}-sharing-terms-link`));
  expect(opened).toHaveBeenCalledWith(sharingTermsUrl(p));
  expect(sharingTermsUrl(p)!.startsWith("https://")).toBe(true);
});

test.each(["deepseek", "amble-ai", "groq", "unknown", "constructor"])(
  "does not tag %s",
  (p) => {
    expect(isSharingRestrictedProvider(p)).toBe(false);
    const view = render(
      <ProviderRestrictedTag provider={p} providerLabel={p} />,
    );
    expect(view.queryByText("Restricted")).toBeNull();
  },
);

test("every restricted provider has an https link and all locales carry every key", () => {
  for (const p of [
    "claude",
    "codex",
    "gemini",
    "copilot",
    "opencode",
    "opencode-go",
    "opencode-zen",
    "openrouter",
    "cursor",
    "kimi-coding",
    "zai",
    "alibaba-coding-plan",
    "zhipuai-coding-plan",
    "kiro",
    "fireworks",
  ]) {
    if (isSharingRestrictedProvider(p))
      expect(sharingTermsUrl(p)).toMatch(/^https:\/\//);
  }
  const keys = Object.keys(providerRestrictionsResources.en).sort();
  expect(Object.keys(providerRestrictionsResources)).toHaveLength(16);
  for (const [, res] of Object.entries(providerRestrictionsResources)) {
    expect(Object.keys(res).sort()).toEqual(keys);
  }
});
