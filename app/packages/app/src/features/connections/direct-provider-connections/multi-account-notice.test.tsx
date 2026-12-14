/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { NATIVE_ACCOUNT_PROVIDERS } from "@getpaseo/protocol/native-cli-accounts";
import { afterEach, expect, test, vi } from "vitest";
import { multiAccountNoticeResources } from "../../../i18n/resources/multi-account-notice";
import {
  MultiAccountCaution,
  MultiAccountNotice,
  ProviderGroupFooter,
} from "./multi-account-notice";
import { PROVIDER_TERMS_URLS } from "@/utils/provider-terms";

const opened = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: opened }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: { provider?: string }) => {
      const en = multiAccountNoticeResources.en as Record<string, string>;
      const text = en[key.replace("multiAccountNotice.", "")] ?? key;
      return text.replace("{{provider}}", vars?.provider ?? "");
    },
  }),
}));

afterEach(() => {
  cleanup();
  opened.mockClear();
});

test.each(["codex", "claude", "opencode", "gemini", "copilot"])(
  "shows the neutral caution and a terms link for %s",
  (p) => {
    const view = render(<MultiAccountNotice provider={p} />);
    const node = view.getByTestId(`${p}-multi-account-notice`);
    expect(node.textContent).toContain(
      p === "opencode" ? "expressly prohibited" : "more than one account",
    );
    expect(node.textContent).not.toMatch(
      /\b(is allowed|are allowed|is permitted)\b/,
    );
    expect(node.textContent).toContain("never share");
    const link = view.getByTestId(`${p}-provider-terms-link`);
    expect(
      link.getAttribute("aria-label") ??
        link.getAttribute("accessibilityLabel"),
    ).toMatch(/terms of service/);
    fireEvent.click(link);
    expect(opened).toHaveBeenCalledWith(
      PROVIDER_TERMS_URLS[p as keyof typeof PROVIDER_TERMS_URLS],
    );
  },
);

const SHARED = multiAccountNoticeResources.en.notice;
const LISTED = ["claude", "codex", "gemini", "copilot", "opencode", "cursor"];

test("the caution is written once for a list of providers, not under each one", () => {
  const view = render(
    <>
      <MultiAccountCaution />
      {LISTED.map((p) => (
        <ProviderGroupFooter key={p} provider={p} />
      ))}
    </>,
  );
  const text = view.container.textContent ?? "";
  expect(text.split(SHARED)).toHaveLength(2);
  expect(view.getAllByTestId("multi-account-caution")).toHaveLength(1);
  // OpenCode's own terms forbid this outright, so it keeps its stricter statement.
  expect(text).toContain(multiAccountNoticeResources.en.noticeStrict);
  expect(text.split("never share them")).toHaveLength(3);
});

test("a provider's footer holds only a right-aligned terms link", () => {
  const view = render(<ProviderGroupFooter provider="codex" />);
  expect(view.container.textContent).toBe("Provider terms");
  const link = view.getByTestId("codex-provider-terms-link");
  expect(
    link.getAttribute("aria-label") ?? link.getAttribute("accessibilityLabel"),
  ).toMatch(/terms of service/);
  const holder = view.getByTestId("codex-provider-terms");
  expect(holder.contains(link)).toBe(true);
  expect(getComputedStyle(holder).alignSelf).toBe("flex-end");
  expect(getComputedStyle(holder).maxWidth).toBe("100%");
});

test("providers without terms of their own show the caution only", () => {
  const view = render(<MultiAccountNotice provider="pi" />);
  expect(view.getByTestId("pi-multi-account-notice")).toBeTruthy();
  expect(view.queryByTestId("pi-provider-terms-link")).toBeNull();
});

test("every account provider has an https terms URL, or is explicitly exempt", () => {
  for (const provider of NATIVE_ACCOUNT_PROVIDERS) {
    const url = PROVIDER_TERMS_URLS[provider];
    if (url === null) expect(["pi", "omp"]).toContain(provider);
    else expect(url.startsWith("https://")).toBe(true);
  }
});

test("every locale provides every line", () => {
  const keys = Object.keys(multiAccountNoticeResources.en).sort();
  for (const [locale, value] of Object.entries(multiAccountNoticeResources)) {
    expect(Object.keys(value).sort(), locale).toEqual(keys);
    for (const text of Object.values(value))
      expect(text.trim().length).toBeGreaterThan(3);
  }
  expect(Object.keys(multiAccountNoticeResources)).toHaveLength(16);
});
