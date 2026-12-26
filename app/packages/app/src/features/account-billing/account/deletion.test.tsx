import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { Linking } from "react-native";
import type { AccountBridge } from "@/desktop/host";
import { AccountDeletionSection } from "./deletion";
vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  Platform: { OS: "web", select: (spec: Record<string, unknown>) => spec.web ?? spec.default },
  Linking: { openURL: vi.fn().mockResolvedValue(undefined) },
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({
    children,
    onPress,
    accessibilityRole,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    accessibilityRole?: string;
  }) => {
    const onClick = React.useCallback(
      (event: React.MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onPress?.();
      },
      [onPress],
    );
    return accessibilityRole === "link" ? (
      <a href="#" onClick={onClick}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    );
  },
}));
vi.mock("./runtime", () => ({ getAccountBridge: () => undefined }));
const desktop = vi.hoisted(() => ({
  openUrl: undefined as ((url: string) => Promise<void>) | undefined,
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => (desktop.openUrl ? { opener: { openUrl: desktop.openUrl } } : null),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: function AccountDeletionConfirmInput({
    initialValue = "",
    onChangeText,
    accessibilityLabel,
    placeholder,
  }: {
    initialValue?: string;
    onChangeText?(value: string): void;
    accessibilityLabel?: string;
    placeholder?: string;
  }) {
    const [value, setValue] = React.useState(initialValue);
    const onInput = React.useCallback(
      (event: React.FormEvent<HTMLInputElement>) => {
        setValue(event.currentTarget.value);
        onChangeText?.(event.currentTarget.value);
      },
      [onChangeText],
    );
    return (
      <input
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        value={value}
        onInput={onInput}
      />
    );
  },
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    disabled?: boolean;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

function makeBridge(deletion: NonNullable<AccountBridge["deletion"]>): AccountBridge {
  return { request: vi.fn(), deletion };
}
function reviewFixture(): import("@getpaseo/protocol/account-deletion").AccountDeletionResult {
  return {
    phase: "review",
    policy: {
      version: "fixture",
      stripeDisposition: "cancel-renewal",
      replayDenial: "permanent-source-digest",
      billingDays: 1,
      replayDays: 2,
      receiptDays: 3,
      backupNotice: "Fixture backup disclosure.",
    },
    hostCount: 2,
    stripeSubscriptions: 1,
    externalStores: ["google"],
    billingWaitUntil: "2030-01-01T00:00:00Z",
  };
}

test("deletion UI requires a visible review and explicit confirmation, preserves failures, and distinguishes receipt from completion", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async (input) => {
    if (input.action === "prepare") return reviewFixture();
    return input.action === "request" ? { phase: "requested" } : { phase: "none" };
  });
  const bridge = makeBridge(deletion);
  const button = (label: string) =>
    [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
  const click = async (label: string) => {
    const target = button(label);
    expect(target).toBeDefined();
    expect(target.disabled).toBe(false);
    await act(async () => target.click());
  };
  const typeConfirm = async (value: string) => {
    const input = container.querySelector(
      'input[aria-label="Type DELETE to confirm account deletion"]',
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    await act(async () => {
      input.value = value;
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  };
  try {
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-a" />),
    );
    expect(container.textContent).toContain("Delete your Amble account");
    await click("Delete Amble account");
    expect(deletion).not.toHaveBeenCalledWith(expect.objectContaining({ action: "request" }));
    // An older service's positive-day policy is repeated as served, with no
    // v0.1.5 completion or 24-hour receipt promise.
    expect(container.textContent).toContain(
      "This service's deletion policy keeps billing references for 1 day, purchase references for 2 days and deletion status receipts for 3 days.",
    );
    expect(container.textContent).toContain("kept permanently");
    expect(container.textContent).not.toContain("24 hours");
    expect(container.textContent).not.toContain("Deletion is complete once");
    expect(container.textContent).toContain(
      "Apple and Google subscriptions must be managed separately",
    );
    expect(container.textContent).toContain("pending");
    expect(button("Confirm account deletion").disabled).toBe(true);
    await typeConfirm("DELET");
    expect(button("Confirm account deletion").disabled).toBe(true);
    await typeConfirm("DELETE");
    expect(button("Confirm account deletion").disabled).toBe(false);
    expect(deletion).not.toHaveBeenCalledWith(expect.objectContaining({ action: "request" }));
    deletion.mockRejectedValueOnce(new Error("private provider error"));
    await click("Confirm account deletion");
    expect(container.textContent).toContain("could not be confirmed");
    expect(container.textContent).not.toContain("private provider error");
    expect(container.textContent).toContain("Confirm account deletion");
    await click("Confirm account deletion");
    expect(deletion).toHaveBeenLastCalledWith({
      action: "request",
      confirm: true,
      policyVersion: "fixture",
    });
    expect(container.textContent).toContain("request was received");
    expect(container.textContent).not.toContain("account was deleted");
    deletion.mockResolvedValueOnce({ phase: "completed" });
    await click("Check deletion status");
    expect(container.textContent).toContain("Your Amble account was deleted");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("Delete account is absent and does not poll deletion without an authenticated account", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async () => ({ phase: "none" }));
  const bridge = makeBridge(deletion);
  try {
    await act(async () => root.render(<AccountDeletionSection bridge={bridge} />));
    expect(container.textContent).not.toContain("Delete account");
    expect(container.querySelector("button")).toBeNull();
    expect(deletion).not.toHaveBeenCalled();
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity={null} />),
    );
    expect(container.textContent).not.toContain("Delete account");
    expect(deletion).not.toHaveBeenCalled();
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-a" />),
    );
    expect(container.textContent).toContain("Delete your Amble account");
    expect(deletion).toHaveBeenCalledWith({ action: "status" });
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("public account identity changes clear stale review, completion and error without another account poll owner", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  let resolve!: (value: Awaited<ReturnType<NonNullable<AccountBridge["deletion"]>>>) => void;
  const held = new Promise<Awaited<ReturnType<NonNullable<AccountBridge["deletion"]>>>>((done) => {
    resolve = done;
  });
  const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async (input) =>
    input.action === "prepare" ? held : { phase: "none" },
  );
  const bridge = makeBridge(deletion);
  try {
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-a" />),
    );
    const button = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === "Delete Amble account",
    )!;
    await act(async () => button.click());
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-b" />),
    );
    await act(async () => resolve(reviewFixture()));
    expect(container.textContent).not.toContain("Confirm account deletion");
    deletion.mockResolvedValueOnce({ phase: "completed" });
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-c" />),
    );
    expect(container.textContent).toContain("account was deleted");
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-d" />),
    );
    expect(container.textContent).not.toContain("account was deleted");
    deletion.mockRejectedValueOnce(new Error("ACCOUNT_DELETION_SETUP_REQUIRED"));
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-e" />),
    );
    expect(container.textContent).toContain("Self-service account deletion is unavailable");
    expect(container.textContent).toContain("Email support@lyrestudio.net to request deletion");
    await act(async () => container.querySelector("a")!.click());
    expect(Linking.openURL).toHaveBeenCalledWith(
      "mailto:support@lyrestudio.net?subject=Amble%20Studio%20account%20deletion%20request",
    );
    // The desktop window opens no popups, so there the link goes to its opener instead.
    const openUrl = vi.fn().mockResolvedValue(undefined);
    desktop.openUrl = openUrl;
    vi.mocked(Linking.openURL).mockClear();
    await act(async () => container.querySelector("a")!.click());
    expect(openUrl).toHaveBeenCalledWith(
      "mailto:support@lyrestudio.net?subject=Amble%20Studio%20account%20deletion%20request",
    );
    expect(Linking.openURL).not.toHaveBeenCalled();
    desktop.openUrl = undefined;
    await act(async () =>
      root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-f" />),
    );
    expect(container.textContent).not.toContain("Self-service account deletion is unavailable");
    expect(bridge.request).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

const zeroDayPolicy = {
  version: "v015",
  stripeDisposition: "cancel-renewal" as const,
  replayDenial: "permanent-source-digest" as const,
  billingDays: 0,
  replayDays: 0,
  receiptDays: 1,
  backupNotice: "Fixture backup disclosure.",
};

test.each([
  { name: "older policy, requested", policy: "older", phase: "requested", explained: false },
  { name: "older policy, processing", policy: "older", phase: "processing", explained: false },
  { name: "zero-day policy, processing", policy: "zero-day", phase: "processing", explained: true },
  { name: "status read with no review", policy: null, phase: "processing", explained: false },
] as const)(
  "the pending backup/processor explanation needs an exact zero-day review ($name)",
  async ({ policy, phase, explained }) => {
    vi.stubGlobal("React", React);
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const review = reviewFixture();
    const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async (input) => {
      if (input.action === "prepare")
        return review.phase === "review" && policy === "zero-day"
          ? { ...review, policy: zeroDayPolicy }
          : review;
      if (input.action === "request") return { phase };
      // Without a review, the mount-time status read reports a pending request.
      return policy === null ? { phase } : { phase: "none" };
    });
    const bridge = makeBridge(deletion);
    const click = async (label: string) => {
      const target = [...container.querySelectorAll("button")].find(
        (item) => item.textContent === label,
      )!;
      expect(target).toBeDefined();
      await act(async () => target.click());
    };
    try {
      await act(async () =>
        root.render(<AccountDeletionSection bridge={bridge} accountIdentity="account-a" />),
      );
      if (policy !== null) {
        await click("Delete Amble account");
        const input = container.querySelector(
          'input[aria-label="Type DELETE to confirm account deletion"]',
        ) as HTMLInputElement;
        await act(async () => {
          input.value = "DELETE";
          input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
        });
        await click("Confirm account deletion");
      }
      const text = container.textContent ?? "";
      expect(text).toContain("request was received");
      expect(text).toContain(phase === "processing" ? "being processed" : "is pending");
      expect(text.includes("checks backups and sends deletion requests")).toBe(explained);
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
    }
  },
);
