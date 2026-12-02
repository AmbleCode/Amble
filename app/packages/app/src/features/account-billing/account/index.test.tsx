import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { beforeEach, expect, test, vi } from "vitest";
import type { AccountBridge, AccountStatus } from "@/desktop/host";
import { AccountSection, type AccountSignInBridge } from "./index";
import { openExternalUrl } from "@/utils/open-external-url";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { RetainedPanelActivity } from "@/components/retained-panel";

const accountPlatform = vi.hoisted(() => ({ isWeb: true, isDev: false }));
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return accountPlatform.isWeb;
  },
  get isNative() {
    return !accountPlatform.isWeb;
  },
  get isDev() {
    return accountPlatform.isDev;
  },
  getIsElectron: () => false,
  getIsElectronMac: () => false,
}));

vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("react-native", () => ({
  Platform: { select: (options: { default?: unknown }) => options.default },
  StyleSheet: { create: <T,>(styles: T) => styles },
  Linking: { openURL: vi.fn().mockResolvedValue(undefined) },
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button type="button" aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: React.forwardRef(function AccountEmailInput(
    {
      initialValue,
      onChangeText,
      accessibilityLabel,
      secureTextEntry,
    }: {
      initialValue: string;
      onChangeText(value: string): void;
      accessibilityLabel: string;
      secureTextEntry?: boolean;
    },
    ref,
  ) {
    const [value, setValue] = React.useState(initialValue);
    React.useImperativeHandle(ref, () => ({ reset: () => setValue("") }), []);
    const onInput = React.useCallback(
      (event: React.FormEvent<HTMLInputElement>) => {
        setValue(event.currentTarget.value);
        onChangeText(event.currentTarget.value);
      },
      [onChangeText],
    );
    return (
      <input
        aria-label={accessibilityLabel}
        type={secureTextEntry ? "password" : "text"}
        value={value}
        onInput={onInput}
      />
    );
  }),
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
const accountAdmission = vi.hoisted(() => ({ enrollAccountHost: vi.fn() }));
const accountAccessToken = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostMutations: () => accountAdmission,
  getHostRuntimeStore: () => ({ enrollAccountHost: accountAdmission.enrollAccountHost }),
}));
// The discovery grid filters out this device's own host; the test has no local daemon.
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => null,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("./runtime", async (importOriginal) => {
  const original = await importOriginal<typeof import("./runtime")>();
  return { ...original, getAccountAccessToken: async () => accountAccessToken.value };
});
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
const accountButtonActions = vi.hoisted(() => new Map<string, (() => void) | undefined>());
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?(): void;
    disabled?: boolean;
  }) => {
    if (typeof children === "string") accountButtonActions.set(children, onPress);
    return (
      <button type="button" disabled={disabled} onClick={onPress}>
        {children}
      </button>
    );
  },
}));

function makeBridge(
  request: AccountBridge["request"],
  signInWithPassword?: AccountSignInBridge["signInWithPassword"],
  verificationRequired?: AccountSignInBridge["verificationRequired"],
): AccountSignInBridge {
  return { request, signInWithPassword, verificationRequired };
}

function makeDirectoryBridge(
  request: AccountBridge["request"],
  directory: NonNullable<AccountBridge["directory"]>,
): AccountSignInBridge {
  return { ...makeBridge(request), directory };
}

const OWNER_SELECTION: ReadonlySet<string> = new Set(["srv_owner"]);

beforeEach(() => {
  accountPlatform.isWeb = true;
  accountPlatform.isDev = false;
});

test("signed-in email follows account changes and clears while another account loads or signs out", async () => {
  vi.useFakeTimers();
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const first: AccountStatus = {
    phase: "connected",
    userId: "account-a",
    email: "first@example.test",
    provider: "google",
    code: null,
    message: "Connected",
  };
  let status: AccountStatus = {
    ...first,
    userId: "account-b",
    email: "second@example.test",
    provider: null,
  };
  const firstBridge = makeBridge(async () => first);
  let finish!: (next: AccountStatus) => void;
  const request = vi.fn<AccountBridge["request"]>().mockImplementation(async (input) => {
    if (input.action === "signOut") status = { ...status, phase: "signed-out" };
    return status;
  });
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const nextBridge = makeBridge(request);
  try {
    await act(async () => root.render(<AccountSection bridge={firstBridge} />));
    expect(container.textContent).toContain(first.email);
    await act(async () => root.render(<AccountSection bridge={nextBridge} />));
    expect(container.textContent).not.toContain(first.email);
    expect(container.textContent).not.toContain(status.email);
    await act(async () => finish(status));
    expect(container.textContent).toContain(status.email);
    expect(container.textContent).not.toContain(first.email);
    expect(container.textContent).not.toContain(status.userId);
    status = { ...status, email: null };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).toContain("Signed in");
    expect(container.textContent).not.toContain("second@example.test");
    expect(container.textContent).not.toContain("null");
    status = { ...status, email: "second@example.test" };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).toContain(status.email);
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((node) => node.textContent === "Sign out")!
        .click(),
    );
    expect(container.textContent).not.toContain(status.email);
    expect(request.mock.calls.map(([input]) => input.action)).toEqual([
      "status",
      "status",
      "status",
      "signOut",
    ]);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

test.each([
  { phase: "signed-out" as const, embedded: false },
  { phase: "signed-out" as const, embedded: true },
  { phase: "connected" as const, embedded: false },
])(
  "an unfinished device removal is shown ($phase, embedded=$embedded)",
  async ({ phase, embedded }) => {
    vi.useFakeTimers();
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const warning = "Some devices signed in with your account could not be removed.";
    const signedIn = phase === "connected";
    const status = {
      phase,
      userId: signedIn ? "account-a" : null,
      email: null,
      code: signedIn ? null : "ACCOUNT_AUTH_REQUIRED",
      message: "Status",
      warning,
    };
    const bridge = makeBridge(async () => status);
    try {
      await act(async () => root.render(<AccountSection bridge={bridge} embedded={embedded} />));
      expect(container.textContent).toContain(warning);
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);

test.each([true, false])(
  "release Account hides comparison without extra reads (isWeb=%s)",
  async (isWeb) => {
    accountPlatform.isWeb = isWeb;
    vi.useFakeTimers();
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    let status: AccountStatus = {
      phase: "connected",
      userId: "01234567-89ab-4cde-8f01-23456789abcd",
      email: "private@example.test",
      provider: "google",
      code: null,
      message: "Connected",
    };
    const request = vi.fn<AccountBridge["request"]>(async (input) => {
      if (input.action === "signOut")
        status = { ...status, phase: "signed-out", userId: null, email: null };
      return status;
    });
    const verification = vi.fn(async () => true);
    const button = (label: string) =>
      [...container.querySelectorAll("button")].find((node) => node.textContent === label);
    try {
      await act(async () =>
        root.render(<AccountSection bridge={makeBridge(request, undefined, verification)} />),
      );
      expect(container.textContent).toContain("Signed in with Google");
      expect(button("Sign out")).toBeDefined();
      expect(button("Verify account")).toBeDefined();
      expect(button("Compare account")).toBeUndefined();
      expect(button("Hide account reference")).toBeUndefined();
      expect(container.textContent).not.toContain("Account reference");
      expect(container.textContent).not.toContain("LYRE1");
      expect(container.textContent).not.toContain(status.userId);
      expect(container.textContent).toContain(status.email);
      expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status"]);
      expect(verification).toHaveBeenCalledTimes(1);
      await act(async () => vi.advanceTimersByTimeAsync(5000));
      expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status", "status"]);
      expect(verification).toHaveBeenCalledTimes(2);
      expect(button("Compare account")).toBeUndefined();
      await act(async () => button("Sign out")!.click());
      expect(request.mock.calls.map(([input]) => input.action)).toEqual([
        "status",
        "status",
        "signOut",
      ]);
      expect(container.textContent).toContain("Email me a sign-in code");
      expect(container.textContent).not.toContain("private@example.test");
      expect(button("Compare account")).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);

test("account comparison is opt-in and retires across account changes and sign-out", async () => {
  accountPlatform.isDev = true;
  vi.useFakeTimers();
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const referenceA =
    "LYRE1 C033D72A 46A57276 4CF3D768 443C6612 617A6FC5 6FDB9BDB 20A1918C 34A94EA1";
  const referenceB =
    "LYRE1 586B0139 803FF60D 14D4537E 9AAAF68D 529E0CA0 C2115BE9 8A967781 7FC6EFB2";
  let status: AccountStatus = {
    phase: "connected",
    userId: "01234567-89ab-4cde-8f01-23456789abcd",
    email: "private@example.test",
    provider: "google",
    code: null,
    message: "Connected",
  };
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "signOut")
      status = { ...status, phase: "signed-out", userId: null, email: null };
    return status;
  });
  const button = (label: string) =>
    [...container.querySelectorAll("button")].find((node) => node.textContent === label)!;
  try {
    await act(async () => root.render(<AccountSection bridge={makeBridge(request)} />));
    expect(button("Compare account")).toBeDefined();
    expect(container.textContent).not.toContain(referenceA);
    const reads = request.mock.calls.length;
    await act(async () => button("Compare account").click());
    expect(request).toHaveBeenCalledTimes(reads + 1);
    expect(container.textContent).toContain(referenceA);
    expect(container.textContent).not.toContain(status.userId);
    expect(container.textContent).toContain(status.email);
    await act(async () => button("Hide account reference").click());
    expect(container.textContent).not.toContain(referenceA);
    await act(async () => button("Compare account").click());
    status = { ...status, userId: "11234567-89ab-4cde-8f01-23456789abcd" };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).not.toContain(referenceA);
    expect(container.textContent).not.toContain(referenceB);
    await act(async () => button("Compare account").click());
    expect(container.textContent).toContain(referenceB);
    await act(async () => button("Sign out").click());
    expect(container.textContent).not.toContain(referenceB);
    expect(button("Compare account")).toBeUndefined();
    status = { ...status, phase: "connected", userId: "01234567-89ab-4cde-8f01-23456789abcd" };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(button("Compare account")).toBeDefined();
    expect(container.textContent).not.toContain(referenceA);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

test("comparison fails closed when the explicit status read fails despite cached connected status", async () => {
  accountPlatform.isDev = true;
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const request = vi
    .fn<AccountBridge["request"]>()
    .mockResolvedValueOnce({
      phase: "connected",
      userId: "01234567-89ab-4cde-8f01-23456789abcd",
      email: null,
      provider: "google",
      code: null,
      message: "Connected",
    })
    .mockRejectedValue(new Error("private provider error"));
  try {
    await act(async () => root.render(<AccountSection bridge={makeBridge(request)} />));
    const compare = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === "Compare account",
    )!;
    await act(async () => compare.click());
    expect(container.textContent).toContain("Signed in with Google");
    expect(container.textContent).toContain("ACCOUNT_REQUEST_FAILED");
    expect(container.textContent).not.toContain("LYRE1");
    expect(container.textContent).not.toContain("private provider error");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("an immediately rejected mutation retires an already-open account comparison", async () => {
  accountPlatform.isDev = true;
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const status: AccountStatus = {
    phase: "connected",
    userId: "01234567-89ab-4cde-8f01-23456789abcd",
    email: null,
    provider: "google",
    code: null,
    message: "Connected",
  };
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "signOut") throw new Error("private sign-out failure");
    return status;
  });
  try {
    await act(async () => root.render(<AccountSection bridge={makeBridge(request)} />));
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((node) => node.textContent === "Compare account")!
        .click(),
    );
    expect(container.textContent).toContain("LYRE1");
    // Invoke the native-style callback within the same batch. A DOM discrete click
    // flushes busy=true before the rejection and masks the retained-view defect.
    await act(async () => accountButtonActions.get("Sign out")!());
    expect(container.textContent).toContain("Signed in with Google");
    expect(container.textContent).not.toContain("LYRE1");
    expect(container.textContent).not.toContain("private sign-out failure");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test.each(["account", "bridge", "hidden", "retained", "sign-out", "unmount"])(
  "pending comparison cannot reopen after %s retirement",
  async (retirement) => {
    accountPlatform.isDev = true;
    vi.useFakeTimers();
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const statusA: AccountStatus = {
      phase: "connected",
      userId: "01234567-89ab-4cde-8f01-23456789abcd",
      email: null,
      code: null,
      message: "Connected",
    };
    const statusB: AccountStatus = { ...statusA, userId: "11234567-89ab-4cde-8f01-23456789abcd" };
    let current = statusA;
    let finish!: (status: AccountStatus) => void;
    let finishSignOut!: (status: AccountStatus) => void;
    let requests = 0;
    const request = vi.fn<AccountBridge["request"]>(async (input) => {
      if (input.action === "signOut")
        return new Promise((resolve) => {
          finishSignOut = resolve;
        });
      if (++requests === 2)
        return new Promise((resolve) => {
          finish = resolve;
        });
      return current;
    });
    const bridge = makeBridge(request);
    const render = (visible = true, owner = bridge, active = true) =>
      root.render(
        <RetainedPanelActivity active={active}>
          <PanelVisibilityProvider visible={visible}>
            <AccountSection bridge={owner} />
          </PanelVisibilityProvider>
        </RetainedPanelActivity>,
      );
    let unmounted = false;
    try {
      await act(async () => render());
      const compare = [...container.querySelectorAll("button")].find(
        (node) => node.textContent === "Compare account",
      )!;
      await act(async () => compare.click());
      expect(container.textContent).toContain("Reading account");
      if (retirement === "account") {
        current = statusB;
        await act(async () => vi.advanceTimersByTimeAsync(5000));
      } else if (retirement === "bridge") {
        await act(async () =>
          render(
            true,
            makeBridge(async () => statusB),
          ),
        );
      } else if (retirement === "hidden") {
        await act(async () => render(false));
      } else if (retirement === "retained") {
        await act(async () => render(true, bridge, false));
      } else if (retirement === "sign-out") {
        const signOut = [...container.querySelectorAll("button")].find(
          (node) => node.textContent === "Sign out",
        )!;
        await act(async () => signOut.click());
      } else {
        await act(async () => root.unmount());
        unmounted = true;
      }
      await act(async () => finish(statusA));
      expect(container.textContent).not.toContain("LYRE1");
      if (retirement === "hidden" || retirement === "retained") {
        await act(async () => render());
        expect(container.textContent).toContain("Compare account");
        expect(container.textContent).not.toContain("LYRE1");
      }
      if (retirement === "sign-out") {
        await act(async () => finishSignOut(statusA));
        expect(container.textContent).toContain("Compare account");
        expect(container.textContent).not.toContain("LYRE1");
      }
      // A stale comparison must not overwrite the owner switch accepted by the poll.
      if (retirement === "account") {
        await act(async () =>
          [...container.querySelectorAll("button")]
            .find((node) => node.textContent === "Compare account")!
            .click(),
        );
        expect(container.textContent).toContain("LYRE1 586B0139");
      }
    } finally {
      if (!unmounted) await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);

test("verification polling survives a native window and owns browser focus cleanup", async () => {
  vi.useFakeTimers();
  try {
    for (const isWeb of [false, true]) {
      accountPlatform.isWeb = isWeb;
      const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
      vi.stubGlobal("window", dom.window);
      vi.stubGlobal("document", dom.window.document);
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      const container = dom.window.document.getElementById("root")!;
      const root = createRoot(container);
      const add = vi.spyOn(dom.window, "addEventListener");
      const remove = vi.spyOn(dom.window, "removeEventListener");
      if (!isWeb) {
        Object.defineProperty(dom.window, "addEventListener", { value: undefined });
        Object.defineProperty(dom.window, "removeEventListener", { value: undefined });
      }
      const read = vi.fn(async () => true);
      const bridge = makeBridge(
        async () => ({
          phase: "connected",
          userId: "fixture-user",
          email: null,
          code: null,
          message: "Connected",
        }),
        undefined,
        read,
      );
      let unmounted = false;
      try {
        await act(async () => root.render(<AccountSection bridge={bridge} />));
        expect(container.textContent).toContain("Verify account");
        expect(read).toHaveBeenCalledTimes(1);
        await act(async () => vi.advanceTimersByTimeAsync(4999));
        expect(read).toHaveBeenCalledTimes(1);
        await act(async () => vi.advanceTimersByTimeAsync(1));
        expect(read).toHaveBeenCalledTimes(2);
        const focus = add.mock.calls.find(([event]) => event === "focus");
        if (isWeb) {
          expect(focus).toBeDefined();
          await act(async () => dom.window.dispatchEvent(new dom.window.Event("focus")));
          expect(read).toHaveBeenCalledTimes(3);
        } else {
          expect(window).toBeDefined();
          expect(window.addEventListener).toBeUndefined();
          expect(window.removeEventListener).toBeUndefined();
          expect(focus).toBeUndefined();
        }
        await act(async () => root.unmount());
        unmounted = true;
        if (isWeb) expect(remove).toHaveBeenCalledWith("focus", focus![1]);
        else expect(remove.mock.calls.some(([event]) => event === "focus")).toBe(false);
        const calls = read.mock.calls.length;
        await act(async () => {
          dom.window.dispatchEvent(new dom.window.Event("focus"));
          await vi.advanceTimersByTimeAsync(10000);
        });
        expect(read).toHaveBeenCalledTimes(calls);
      } finally {
        if (!unmounted) await act(async () => root.unmount());
        add.mockRestore();
        remove.mockRestore();
        dom.window.close();
        vi.unstubAllGlobals();
      }
    }
  } finally {
    accountPlatform.isWeb = true;
    vi.useRealTimers();
  }
});

test("flagged Settings opens the fixed verification page and clears completed verification", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!,
    root = createRoot(container);
  let status: AccountStatus = {
    phase: "connected",
    userId: "fixture-user",
    email: "private@example.test",
    code: null,
    message: "Connected",
  };
  let required = true;
  const bridge = makeBridge(
    async () => status,
    undefined,
    vi.fn(async () => required),
  );
  const open = vi.mocked(openExternalUrl);
  open.mockRejectedValueOnce(new Error("private operating-system detail"));
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    const button = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === "Verify account",
    )!;
    await act(async () => button.click());
    expect(open).toHaveBeenCalledWith("https://www.amblecode.com/account/verify");
    expect(container.textContent).toContain("ACCOUNT_VERIFICATION_OPEN_FAILED");
    expect(container.textContent).not.toContain("private operating-system detail");
    await act(async () => button.click());
    expect(container.textContent).toContain("Complete verification in your browser");
    required = false;
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).not.toContain("Verify account");
    required = true;
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).toContain("Verify account");
    status = { ...status, phase: "signed-out", userId: null };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).not.toContain("Verify account");
    expect(container.textContent).not.toContain("ACCOUNT_VERIFICATION_OPEN_FAILED");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    open.mockReset().mockResolvedValue(undefined);
  }
});

test.each(["ordinary", "unsupported", "unavailable", "malformed"])(
  "%s account does not offer a bot check",
  async (kind) => {
    vi.useFakeTimers();
    const dom = new JSDOM('<div id="root"></div>');
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    const bridge = makeBridge(
      async () => ({
        phase: "connected",
        userId: "fixture-user",
        email: null,
        code: null,
        message: "Connected",
      }),
      undefined,
      kind === "unsupported"
        ? undefined
        : async () => {
            if (kind === "unavailable") throw new Error("private service detail");
            return kind === "malformed" ? ("true" as unknown as boolean) : false;
          },
    );
    try {
      await act(async () => root.render(<AccountSection bridge={bridge} />));
      expect(container.textContent).toContain("Sign out");
      expect(container.textContent).not.toContain("Verify account");
      expect(container.textContent).not.toContain("private service detail");
    } finally {
      await act(async () => root.unmount());
      dom.window.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);

test("late bot-check replies cannot cross accounts and hidden panels pause reads", async () => {
  vi.useFakeTimers();
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  let userId = "account-a";
  let finish!: (required: boolean) => void;
  const read = vi
    .fn<NonNullable<AccountBridge["verificationRequired"]>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(false);
  const bridge = makeBridge(
    async () => ({
      phase: "connected",
      userId,
      email: null,
      code: null,
      message: "Connected",
    }),
    undefined,
    read,
  );
  const render = (visible: boolean) =>
    root.render(
      <PanelVisibilityProvider visible={visible}>
        <AccountSection bridge={bridge} />
      </PanelVisibilityProvider>,
    );
  try {
    await act(async () => render(true));
    userId = "account-b";
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    await act(async () => finish(true));
    expect(container.textContent).not.toContain("Verify account");
    await act(async () => render(false));
    const calls = read.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(15000));
    expect(read).toHaveBeenCalledTimes(calls);
    await act(async () => render(true));
    expect(read).toHaveBeenCalledTimes(calls + 1);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

function renderEmbeddedAccount(
  root: ReturnType<typeof createRoot>,
  bridge: AccountSignInBridge,
  onToggleHost: (serverId: string) => void,
): void {
  root.render(
    <AccountSection
      bridge={bridge}
      embedded
      selectedHostIds={OWNER_SELECTION}
      onToggleHost={onToggleHost}
    />,
  );
}

test("a restored account clears an unsent password before returning to sign-in", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  let current = signedOut;
  const passwordSignIn = vi.fn(async () => current);
  const bridge = makeBridge(async () => current, passwordSignIn);
  const selectPassword = async () => {
    const button = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === "Use a password instead",
    )!;
    await act(async () => button.click());
  };
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    await selectPassword();
    const password = container.querySelector('[aria-label="Account password"]') as HTMLInputElement;
    await act(async () => {
      password.value = "unsent-fixture-password";
      password.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    current = { ...signedOut, phase: "connected", userId: "restored-user" };
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.querySelector('[aria-label="Account password"]')).toBeNull();
    current = signedOut;
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    await selectPassword();
    expect(
      (container.querySelector('[aria-label="Account password"]') as HTMLInputElement).value,
    ).toBe("");
    expect(passwordSignIn).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

test("Settings explains a password rejection with distinct, actionable copy", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  const passwordSignIn = vi
    .fn<NonNullable<AccountSignInBridge["signInWithPassword"]>>()
    .mockRejectedValueOnce(new Error("ACCOUNT_PASSWORD_INCORRECT"))
    .mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'lyre:account:password': Error: ACCOUNT_PASSWORD_INCORRECT",
      ),
    );
  const bridge = makeBridge(async () => signedOut, passwordSignIn);
  async function type(label: string, value: string) {
    const input = container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    await act(async () => {
      input.value = value;
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  }
  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === label,
    )!;
    expect(button).toBeDefined();
    await act(async () => button.click());
  }
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    await click("Use a password instead");
    for (let attempt = 0; attempt < 2; attempt++) {
      await type("Account email", "reviewer@example.test");
      await type("Account password", "fixture-password");
      await click("Sign in with password");
      expect(container.textContent).toContain("That email and password did not match");
      expect(container.textContent).toContain("ACCOUNT_PASSWORD_INCORRECT");
      expect(container.textContent).not.toContain("[object Object]");
    }
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("Settings reveals and re-hides a typed password without losing it", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  const passwordSignIn = vi.fn(async () => signedOut);
  const bridge = makeBridge(async () => signedOut, passwordSignIn);
  const passwordField = () =>
    container.querySelector('input[aria-label="Account password"]') as HTMLInputElement;
  const reveal = (label: string) =>
    [...container.querySelectorAll("button")].find(
      (node) => node.getAttribute("aria-label") === label,
    )!;
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((node) => node.textContent === "Use a password instead")!
        .click(),
    );
    const field = passwordField();
    expect(field.type).toBe("password");
    await act(async () => {
      field.value = "fixture-password";
      field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    const show = reveal("Show password");
    expect(show).toBeDefined();
    await act(async () => show.click());
    expect(passwordField().type).toBe("text");
    expect(passwordField().value).toBe("fixture-password");
    await act(async () => reveal("Hide password").click());
    expect(passwordField().type).toBe("password");
    expect(passwordField().value).toBe("fixture-password");
    expect(passwordSignIn).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("Settings completes email-code sign-in and sign-out through the trusted bridge", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "startEmail") return { ...signedOut, phase: "signing-in" };
    if (input.action === "verifyEmail")
      return {
        ...signedOut,
        phase: "connected",
        userId: "fixture-user",
        email: "user@example.test",
        provider: "email",
        message: "Signed in",
      };
    return signedOut;
  });
  async function type(label: string, value: string) {
    const input = container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    await act(async () => {
      input.value = value;
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  }
  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === label,
    )!;
    expect(button).toBeDefined();
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
  }
  const bridge = makeBridge(request);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    expect(container.textContent).not.toContain("Use a password instead");
    const emailField = container.querySelector('input[aria-label="Account email"]')!;
    const providerButtons = [
      "Continue with GitHub",
      "Continue with Google",
      "Continue with Apple",
    ].map(
      (label) =>
        [...container.querySelectorAll("button")].find((node) => node.textContent === label)!,
    );
    expect(providerButtons.every(Boolean)).toBe(true);
    expect(
      providerButtons.every((button) =>
        Boolean(
          emailField.compareDocumentPosition(button) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ),
    ).toBe(true);
    expect(
      [...container.querySelectorAll("button")].filter(
        (node) => node.textContent === "Continue with Apple",
      ),
    ).toHaveLength(1);
    const apple = [...container.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("Continue with Apple"),
    )!;
    expect(apple.disabled).toBe(false);
    await click("Continue with Apple");
    expect(request).toHaveBeenCalledWith({ action: "signInWithProvider", value: "apple" });
    await click("Continue with GitHub");
    expect(request).toHaveBeenCalledWith({ action: "signInWithProvider", value: "github" });
    await click("Continue with Google");
    expect(request).toHaveBeenCalledWith({ action: "signInWithProvider", value: "google" });
    await type("Account email", "user@example.test");
    await click("Email me a sign-in code");
    await type("Email verification code", "123456");
    await click("Sign in");
    expect(container.textContent).toContain("Signed in with email");
    expect(container.textContent).toContain("user@example.test");
    expect(request).toHaveBeenCalledWith({ action: "verifyEmail", value: "123456" });
    await click("Sign out");
    expect(container.textContent).not.toContain("user@example.test");
    request.mockRejectedValueOnce(new Error("private token failure"));
    await type("Account email", "user@example.test");
    await click("Email me a sign-in code");
    expect(container.textContent).toContain("The account request did not finish");
    expect(container.textContent).not.toContain("private token failure");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("an embedded account section lets onboarding select a discovered computer", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const ownerId = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
  const connected: AccountStatus = {
    phase: "connected",
    userId: ownerId,
    email: null,
    code: null,
    message: "Signed in",
    provider: "email",
  };
  const offer = {
    serverId: "srv_owner",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
    hostname: "Reviewer host",
  };
  const directory = vi.fn(async () => ({
    phase: "available" as const,
    userId: ownerId,
    code: null,
    entries: [{ offer, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
  }));
  accountAccessToken.value = "reviewer-access-token-1234567890";
  accountAdmission.enrollAccountHost.mockReset().mockResolvedValue({ serverId: "srv_owner" });
  const onToggleHost = vi.fn();
  const bridge = makeDirectoryBridge(async () => connected, directory);
  try {
    await act(async () => renderEmbeddedAccount(root, bridge, onToggleHost));
    for (let tick = 0; tick < 4; tick += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    const row = [...container.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("Reviewer Host"),
    );
    expect(row).toBeDefined();
    expect(row!.getAttribute("aria-label")).toBe("Reviewer Host, Selected");
    await act(async () => row!.click());
    expect(onToggleHost).toHaveBeenCalledWith("srv_owner");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    accountAccessToken.value = null;
  }
});

test("a discovered account host is shown for selection; admission stays with the app-wide watch", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const ownerId = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
  const connected: AccountStatus = {
    phase: "connected",
    userId: ownerId,
    email: null,
    code: null,
    message: "Signed in",
    provider: "email",
  };
  const offer = {
    serverId: "srv_owner",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
    hostname: "Reviewer host",
  };
  const directory = vi.fn(async () => ({
    phase: "available" as const,
    userId: ownerId,
    code: null,
    entries: [{ offer, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
  }));
  accountAccessToken.value = "reviewer-access-token-1234567890";
  accountAdmission.enrollAccountHost.mockReset().mockResolvedValue({ serverId: "srv_owner" });
  const bridge = makeDirectoryBridge(async () => connected, directory);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    for (let tick = 0; tick < 4; tick += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(directory).toHaveBeenCalled();
    expect(container.textContent).toContain("Reviewer Host");
    // Settings only records the selection; AccountHostWatch performs admission so
    // the same gate applies with or without this screen mounted.
    expect(accountAdmission.enrollAccountHost).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    accountAccessToken.value = null;
  }
});

test("a refused manual pairing surfaces its bounded code on the settings card", async () => {
  vi.stubGlobal("React", React);
  const dom = new JSDOM('<div id="root"></div>');
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const ownerId = "10fbfcd2-6ca8-4c2a-911d-75ecb191897c";
  const connected: AccountStatus = {
    phase: "connected",
    userId: ownerId,
    email: null,
    code: null,
    message: "Signed in",
    provider: "email",
  };
  const offer = {
    serverId: "srv_owner",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
    hostname: "Reviewer host",
  };
  const directory = vi.fn(async () => ({
    phase: "available" as const,
    userId: ownerId,
    code: null,
    entries: [{ offer, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
  }));
  accountAccessToken.value = "reviewer-access-token-1234567890";
  accountAdmission.enrollAccountHost
    .mockReset()
    .mockRejectedValue(new Error("OWNER_ACCOUNT_DENIED"));
  const bridge = makeDirectoryBridge(async () => connected, directory);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    for (let tick = 0; tick < 4; tick += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    const tile = [...container.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("Reviewer Host"),
    )!;
    await act(async () => tile.click());
    const pair = [...container.querySelectorAll("button")].find(
      (node) => node.textContent === "Pair",
    );
    expect(pair).toBeDefined();
    await act(async () => pair!.click());
    expect(accountAdmission.enrollAccountHost).toHaveBeenCalled();
    expect(container.textContent).toContain("OWNER_ACCOUNT_DENIED");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
    accountAccessToken.value = null;
    accountAdmission.enrollAccountHost.mockReset();
  }
});
