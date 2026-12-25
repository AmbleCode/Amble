const reporting = vi.hoisted(() => ({ enabled: true }));
vi.mock("./config", () => ({
  isSafetyReportingEnabled: () => reporting.enabled,
  REPORT_POLICY_TTL_MS: 30_000,
}));
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { SafetyReportForm } from "./form";
import type { ReportTransport } from "./controller";
import { fixturePolicy, fixtureReceipt } from "./fixtures.test-support";
vi.mock("expo-crypto", () => ({ randomUUID: () => "22222222-2222-4222-8222-222222222222" }));
vi.mock("./transport", () => ({
  createSafetyReportTransport: () => {
    throw new Error("fixture must inject transport");
  },
}));
vi.mock("@/features/account-billing/account", () => ({
  AccountSection: () => <div>In-app account sign-in</div>,
}));
vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  Platform: {
    OS: "web",
    select: (options: Record<string, unknown>) => options.web ?? options.default,
  },
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
    accessibilityRole,
  }: {
    children: React.ReactNode;
    onPress(): void;
    disabled?: boolean;
    accessibilityLabel: string;
    accessibilityRole: string;
  }) => (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      aria-label={accessibilityLabel}
      data-role={accessibilityRole}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress(): void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: function FixtureInput({
    initialValue,
    onChangeText,
    accessibilityLabel,
  }: {
    initialValue: string;
    onChangeText(value: string): void;
    accessibilityLabel: string;
  }) {
    const onInput = React.useCallback(
      (event: React.FormEvent<HTMLTextAreaElement>) => onChangeText(event.currentTarget.value),
      [onChangeText],
    );
    return (
      <textarea aria-label={accessibilityLabel} defaultValue={initialValue} onInput={onInput} />
    );
  },
}));
function fixture(policy = fixturePolicy) {
  const request = vi.fn<ReportTransport["request"]>(async (input) =>
    input.action === "policy" ? { phase: "policy", policy } : fixtureReceipt,
  );
  return { request, createTransport: () => ({ request, close: vi.fn() }) };
}

test.each(["fixture-v1", "review-delete-v1.fixture"])(
  "shows retention for the actual reviewed policy %s without promising legacy deletion",
  async (version) => {
    vi.stubGlobal("React", React);
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const f = fixture({ ...fixturePolicy, version });
    try {
      await act(async () =>
        root.render(
          <SafetyReportForm
            scope="response"
            initialExcerpt="Benign fixture"
            createTransport={f.createTransport}
          />,
        ),
      );
      const review = [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Review sending details",
      )!;
      await act(async () => review.click());
      if (version.startsWith("review-delete-v1.")) {
        expect(container.textContent).toContain("Report content is deleted when reviewed");
        expect(container.textContent).toContain("hash of the random request ID");
        expect(container.textContent).not.toContain("Review does not delete a report");
      } else {
        expect(container.textContent).toContain("Review does not delete a report");
        expect(container.textContent).not.toContain("Report content is deleted when reviewed");
      }
      expect(container.textContent).toContain(
        "Unreviewed reports become unavailable 30 days after receipt",
      );
      expect(f.request).toHaveBeenCalledExactlyOnceWith({ action: "policy" });
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    }
  },
);
test.each([false, true])(
  "report review/consent preserves uncertain drafts with StrictMode=%s",
  async (strict) => {
    vi.stubGlobal("React", React);
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const f = fixture();
    const click = async (label: string) => {
      const button = [...container.querySelectorAll("button")].find(
        (item) => item.textContent === label || item.getAttribute("aria-label") === label,
      )!;
      expect(button).toBeDefined();
      expect(button.disabled).toBe(false);
      await act(async () => button.click());
    };
    try {
      const form = (
        <SafetyReportForm
          scope="response"
          initialExcerpt="Only this selected response"
          createTransport={f.createTransport}
        />
      );
      await act(async () =>
        root.render(strict ? <React.StrictMode>{form}</React.StrictMode> : form),
      );
      expect(f.request).not.toHaveBeenCalled();
      await click("Review sending details");
      expect(container.textContent).toContain("Recipient: Amble Safety Reviewer");
      expect(
        [...container.querySelectorAll("button")].find((item) => item.textContent === "Send report")
          ?.disabled,
      ).toBe(true);
      const excerpt = container.querySelector<HTMLTextAreaElement>(
        '[aria-label="Report excerpt"]',
      )!;
      await act(async () => {
        excerpt.value = "User-redacted response";
        excerpt.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      });
      await click("I agree to send the reviewed report");
      f.request.mockResolvedValueOnce({ phase: "policy", policy: fixturePolicy });
      f.request.mockRejectedValueOnce(new Error("private upstream details"));
      await click("Send report");
      expect(container.textContent).toContain("Receipt could not be confirmed");
      expect(container.textContent).not.toContain("private upstream details");
      expect(excerpt.value).toBe("User-redacted response");
      await click("Send report");
      const submissions = f.request.mock.calls.filter(([input]) => input.action === "submit");
      expect(submissions).toHaveLength(2);
      expect(submissions[0][0]).toEqual(submissions[1][0]);
      expect(f.request.mock.calls.find(([input]) => input.action === "submit")?.[0]).toMatchObject({
        excerpt: "User-redacted response",
        contact: "",
        consent: true,
      });
      expect(container.textContent).toContain("Your report was received");
      expect(container.textContent).toContain("not a completed review");
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    }
  },
);
test("missing authentication keeps report text and provides the existing in-app account flow", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const f = fixture();
  f.request.mockRejectedValueOnce(new Error("ACCOUNT_AUTH_REQUIRED"));
  try {
    await act(async () =>
      root.render(
        <SafetyReportForm
          scope="response"
          initialExcerpt="Keep this draft"
          createTransport={f.createTransport}
        />,
      ),
    );
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((item) => item.textContent === "Review sending details")!
        .click(),
    );
    expect(container.textContent).toContain("In-app account sign-in");
    expect(container.querySelector("textarea")?.value).toBe("Keep this draft");
    expect(f.request).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("expired policy preserves the draft and requires review without sending report content", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const f = fixture();
  let now = 1000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === label || item.getAttribute("aria-label") === label,
    )!;
    await act(async () => button.click());
  };
  try {
    await act(async () =>
      root.render(
        <SafetyReportForm
          scope="response"
          initialExcerpt="Keep the edited work"
          createTransport={f.createTransport}
        />,
      ),
    );
    await click("Review sending details");
    await click("I agree to send the reviewed report");
    now += 30_000;
    await click("Send report");
    expect(container.textContent).toContain("Review sending details again");
    expect(container.querySelector("textarea")?.value).toBe("Keep the edited work");
    expect(f.request).toHaveBeenCalledOnce();
    expect(f.request.mock.calls[0][0]).toEqual({ action: "policy" });
    await click("Review sending details");
    await click("I agree to send the reviewed report");
    await click("Send report");
    expect(container.textContent).toContain("Your report was received");
  } finally {
    clock.mockRestore();
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});
