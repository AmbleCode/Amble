const reporting = vi.hoisted(() => ({ enabled: true }));
vi.mock("./config", () => ({
  isSafetyReportingEnabled: () => reporting.enabled,
  REPORT_POLICY_TTL_MS: 30_000,
}));
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ReportTransport } from "./controller";
import { SafetyReportForm } from "./form";
import { SafetyReportButton } from "./report-button";
import { fixturePolicy, fixtureReceipt } from "./fixtures.test-support";
const receiver = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./transport", () => ({
  createSafetyReportTransport: () => ({ request: receiver.request, close: () => undefined }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "22222222-2222-4222-8222-222222222222" }));
vi.mock("@/features/account-billing/account", () => ({
  AccountSection: () => <div>Fixture account sign-in</div>,
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => String(values[name])),
  }),
}));
const fixture = vi.hoisted(() => ({ mode: "dark" }));
// Real product palettes and RN-web layout; native Unistyles registration is a device gate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

function fixtureTransport(policy = fixturePolicy) {
  const request = vi.fn<ReportTransport["request"]>(async (input) =>
    input.action === "policy" ? { phase: "policy", policy } : fixtureReceipt,
  );
  return { request, createTransport: () => ({ request, close: vi.fn() }) };
}
test("actual web sheet close and reopen preserve edited report fields above its unmounted children", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 1100);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const getContent = vi.fn(() => "Selected original response");
  receiver.request.mockImplementation(async (input: { action: string }) =>
    input.action === "policy" ? { phase: "policy", policy: fixturePolicy } : fixtureReceipt,
  );
  const click = async (label: string) => {
    const button = [
      ...document.querySelectorAll<HTMLElement>('[role="button"],[role="checkbox"],[role="radio"]'),
    ].find((item) => item.textContent === label || item.getAttribute("aria-label") === label)!;
    expect(button).toBeDefined();
    await act(async () => button.click());
  };
  try {
    await act(async () => root.render(<SafetyReportButton getContent={getContent} />));
    expect(getContent).not.toHaveBeenCalled();
    await click("Report AI response");
    await expect.poll(() => document.querySelector('[aria-label="Report excerpt"]')).not.toBeNull();
    await page.getByLabelText("Report excerpt").fill("Manually redacted excerpt");
    await page.getByLabelText("Report explanation").fill("Preserve my explanation");
    await page.getByLabelText("Report contact email").fill("fixture@example.test");
    await click("Privacy concern");
    await click("Review sending details");
    await click("I agree to send the reviewed report");
    receiver.request.mockResolvedValueOnce({ phase: "policy", policy: fixturePolicy });
    receiver.request.mockRejectedValueOnce(new Error("SAFETY_REPORT_UNAVAILABLE"));
    await click("Send report");
    await click("common.actions.close");
    await expect.poll(() => document.querySelector('[aria-label="Report excerpt"]')).toBeNull();
    await click("Report AI response");
    await expect
      .poll(
        () => document.querySelector<HTMLTextAreaElement>('[aria-label="Report excerpt"]')?.value,
      )
      .toBe("Manually redacted excerpt");
    expect(
      document.querySelector<HTMLTextAreaElement>('[aria-label="Report explanation"]')?.value,
    ).toBe("Preserve my explanation");
    expect(
      document.querySelector<HTMLInputElement>('[aria-label="Report contact email"]')?.value,
    ).toBe("fixture@example.test");
    expect(getContent).toHaveBeenCalledOnce();
    await click("Send report");
    const submissions = receiver.request.mock.calls.filter(([input]) => input.action === "submit");
    expect(submissions).toHaveLength(2);
    expect(submissions[0][0]).toEqual(submissions[1][0]);
    expect(
      receiver.request.mock.calls.find(([input]) => input.action === "submit")?.[0],
    ).toMatchObject({
      reason: "privacy",
      excerpt: "Manually redacted excerpt",
    });
    expect(document.body.textContent).toContain("Your report was received");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    receiver.request.mockReset();
    vi.unstubAllGlobals();
  }
});
test.each([320, 1024])("selected report review, error and receipt fit %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1100);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.boxSizing = "border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const policy = { ...fixturePolicy, version: "review-delete-v1.fixture" };
  const transport = fixtureTransport(policy);
  const click = async (label: string) => {
    const button = [
      ...container.querySelectorAll<HTMLElement>('[role="button"],[role="checkbox"]'),
    ].find((item) => item.textContent === label || item.getAttribute("aria-label") === label)!;
    expect(button).toBeDefined();
    await act(async () => button.click());
  };
  function layout() {
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    const bounds = container.getBoundingClientRect();
    for (const element of container.querySelectorAll<HTMLElement>(
      'input,textarea,[role="button"],[role="checkbox"],[role="radio"]',
    )) {
      const box = element.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      expect(box.right).toBeLessThanOrEqual(bounds.right + 1);
      // A field is pressed by its frame, which focuses the input inside it.
      const target = element.tagName === "INPUT" ? element.parentElement! : element;
      expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(32);
    }
  }
  try {
    for (const mode of ["dark", "light"]) {
      fixture.mode = mode;
      container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
      await act(async () =>
        root.render(
          <SafetyReportForm
            key={mode}
            scope="response"
            initialExcerpt="Only the selected response is included. Edit this before sending."
            createTransport={transport.createTransport}
          />,
        ),
      );
      await click("Review sending details");
      expect(container.textContent).toContain("Report content is deleted when reviewed");
      expect(container.textContent).toContain("hash of the random request ID");
      layout();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/report-${mode}-${width}-review.png`,
        element: container,
      });
      await click("I agree to send the reviewed report");
      transport.request.mockResolvedValueOnce({ phase: "policy", policy });
      transport.request.mockRejectedValueOnce(new Error("SAFETY_REPORT_UNAVAILABLE"));
      await click("Send report");
      expect(container.textContent).toContain("draft stays here");
      layout();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/report-${mode}-${width}-error.png`,
        element: container,
      });
      await click("Send report");
      expect(container.textContent).toContain("Your report was received");
      layout();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/report-${mode}-${width}-receipt.png`,
        element: container,
      });
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([320, 1024])(
  "off hides About, response and direct-form submission paths at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    reporting.enabled = false;
    receiver.request.mockReset();
    await page.viewport(width, 600);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const getContent = vi.fn(() => "Private response must not be collected");
    const createTransport = vi.fn();
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        await act(async () =>
          root.render(
            <>
              <div>About Amble</div>
              <SafetyReportButton getContent={getContent} />
              <SafetyReportForm scope="application" createTransport={createTransport} />
              <div>Support</div>
            </>,
          ),
        );
        expect(container.textContent).toBe("About AmbleSupport");
        expect(container.querySelector('[data-testid="report-ai-response"]')).toBeNull();
        expect(container.querySelector('input,textarea,[role="button"]')).toBeNull();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/report-off-${mode}-${width}.png`,
          element: container,
        });
      }
      expect(createTransport).not.toHaveBeenCalled();
      expect(receiver.request).not.toHaveBeenCalled();
      expect(getContent).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      reporting.enabled = true;
      vi.unstubAllGlobals();
    }
  },
);
