// Browser evidence for the Accounts and keys section: grouped rows, status text beside the icon,
// the same-account warning, the row menu on a phone width, and a move request. The client is a
// fake host so the requests the UI sends are observable.
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { PoolPayload } from "./pool-controller";

vi.mock("lucide-react-native", async () => import("lucide-react"));
// The native asset registry is unavailable in Vite; shipped SVG marks remain real.
vi.mock("expo-asset", () => ({ Asset: { fromModule: (uri: string) => ({ uri }) } }));
// Replace only the native SVG hosts, so the shipped provider paths are drawn and photographed.
vi.mock("react-native-svg", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const element =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
      createElement(tag, props, children);
  return { ...actual, default: element("svg"), Svg: element("svg"), Path: element("path") };
});
// The shared native-only alias renders no modal; exercise the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const host = vi.hoisted(() => ({
  theme: "dark" as "dark" | "light",
  requests: [] as Array<Record<string, unknown>>,
  dialogs: [] as Array<{ title: string; message: string }>,
  answers: [] as boolean[],
  client: null as null | { providerPool: (input: Record<string, unknown>) => Promise<unknown> },
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = () => (host.theme === "dark" ? darkTheme : lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: host.theme, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: unknown) => object;
      } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("@/constants/layout", async () => {
  const { useWindowDimensions } = await import("react-native");
  const actual = await vi.importActual<Record<string, unknown>>("@/constants/layout");
  return {
    ...actual,
    isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
    useIsCompactFormFactor: () => useWindowDimensions().width < 720,
  };
});
vi.mock("react-i18next", async () => {
  const { credentialPoolResources } = await import("@/i18n/resources/credential-pool");
  const t = (key: string, options?: Record<string, string | number>) => {
    const value = key
      .replace(/^credentialPool\./, "")
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        credentialPoolResources.en,
      );
    if (typeof value !== "string") return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ""));
  };
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({ t }),
  };
});
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => true,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => host.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string; message: string }) => {
    host.dialogs.push(input);
    return host.answers.shift() ?? true;
  },
}));

import { CredentialPoolSection } from "./credential-pool-section";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function snapshot(overrides: Partial<PoolPayload> = {}): PoolPayload {
  return {
    requestId: "r",
    adoptExternalLogins: false,
    strategies: { anthropic: "fill_first" },
    entries: [
      {
        id: "a",
        provider: "anthropic",
        label: "Work account with a deliberately long name that has to wrap on a phone",
        authType: "oauth",
        source: "claude_code",
        priority: 0,
        status: "ok",
        requestCount: 3,
        borrowed: true,
      },
      {
        id: "b",
        provider: "anthropic",
        label: "Spare key",
        authType: "api_key",
        source: "manual",
        priority: 1,
        status: "exhausted",
        exhaustedUntil: Date.now() + 3600_000,
        requestCount: 1,
        borrowed: false,
        duplicateOf: "a",
      },
      {
        id: "c",
        provider: "openai-codex",
        label: "Codex",
        authType: "oauth",
        source: "device_code",
        priority: 0,
        status: "dead",
        lastErrorReason: "terminal-authentication",
        requestCount: 0,
        borrowed: false,
      },
    ],
    ...overrides,
  };
}

let mounted: { root: Root; container: HTMLElement } | null = null;

afterEach(async () => {
  if (!mounted) return;
  const { root, container } = mounted;
  await act(async () => root.unmount());
  container.remove();
  mounted = null;
});

async function mount(width: number, theme: "dark" | "light") {
  host.theme = theme;
  host.requests = [];
  host.client = {
    providerPool: async (input) => {
      host.requests.push(input);
      if (input.operation === "move") {
        const next = snapshot();
        next.entries = [next.entries[1]!, next.entries[0]!, next.entries[2]!];
        return next;
      }
      return snapshot();
    },
  };
  await page.viewport(width, 900);
  document.body.style.margin = "0";
  document.body.style.background = theme === "light" ? "#ffffff" : "#09090b";
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.boxSizing = "border-box";
  container.style.padding = "16px";
  document.body.append(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(<CredentialPoolSection serverId="host" />));
}

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("lists accounts with text status and fits $width px", async ({ width, theme }) => {
  await mount(width, theme);
  await expect.element(page.getByText("Spare key")).toBeVisible();
  await expect.element(page.getByText("Ready", { exact: true })).toBeVisible();
  await expect.element(page.getByText(/Cooling down until/)).toBeVisible();
  await expect.element(page.getByText("Needs sign-in (sign-in expired)")).toBeVisible();
  await expect
    .element(page.getByText(/Same account as Work account.*adds no extra limit/))
    .toBeVisible();
  await expect.element(page.getByText("Signed in · Shared with Claude Code")).toBeVisible();
  await expect.element(page.getByText("Signed in · Copied from Codex CLI")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Add account" })).toBeVisible();
  // Existing logins already appear in the list, so the page offers no Hermes import.
  expect(page.getByTestId("credential-pool-hermes").query()).toBeNull();
  expect(page.getByText("Import from Hermes").query()).toBeNull();
  expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
  const menu = page.getByRole("button", { name: /^Actions for Spare key/ });
  const rect = menu.element().getBoundingClientRect();
  expect(rect.width).toBeGreaterThanOrEqual(44);
  expect(rect.height).toBeGreaterThanOrEqual(44);
});

test("move down sends the next position and adopts the response snapshot", async () => {
  await mount(390, "dark");
  await expect.element(page.getByText("Spare key")).toBeVisible();
  await page.getByRole("button", { name: /^Actions for Work account/ }).click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect.poll(() => host.requests.some((request) => request.operation === "move")).toBe(true);
  expect(host.requests.find((request) => request.operation === "move")).toMatchObject({
    provider: "anthropic",
    id: "a",
    position: 1,
  });
  // One list on mount, one move; the move response replaces the snapshot with no second list.
  expect(host.requests.filter((request) => request.operation === "list")).toHaveLength(1);
});

function screenProps() {
  const calls: string[] = [];
  return {
    calls,
    screen: {
      connections: {
        describe: () => ({ canTurnOn: true, checked: true }),
        toggle: (connection: { id: string }) => void calls.push(`toggle:${connection.id}`),
        edit: (connection: { id: string }) => void calls.push(`edit:${connection.id}`),
        signIn: (connection: { id: string }) => void calls.push(`signIn:${connection.id}`),
      },
      flows: {
        apiKey: () => void calls.push("apiKey"),
        cliAgents: [
          { id: "copilot", label: "Copilot" },
          { id: "omp", label: "Oh My Pi" },
        ],
        cliSignIn: (agent: string) => void calls.push(`cli:${agent}`),
      },
      revision: 0,
      onUnified: () => void calls.push("unified"),
    },
  };
}

function unifiedSnapshot(): PoolPayload {
  const base = snapshot();
  base.describesConnections = true;
  base.entries[0] = {
    ...base.entries[0]!,
    label: "Work",
    connection: {
      id: "cli-account-a",
      provider: "claude",
      kind: "account",
      enabled: false,
      cliSignIn: true,
    },
  };
  base.entries[1] = {
    ...base.entries[1]!,
    connection: {
      id: "direct-key-b",
      provider: "claude",
      kind: "key",
      enabled: true,
      cliSignIn: false,
    },
  };
  return base;
}

async function mountUnified(width: number, theme: "dark" | "light") {
  const props = screenProps();
  await mount(width, theme);
  host.client = { providerPool: async () => unifiedSnapshot() };
  await act(async () =>
    mounted!.root.render(
      // At phone width the Add account sheet is a bottom sheet, which needs its host.
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <CredentialPoolSection key="u" serverId="u" screen={props.screen} />
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByText("Off", { exact: true })).toBeVisible();
  return props;
}

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("offers the saved connection's actions at $width px", async ({ width, theme }) => {
  const { calls } = await mountUnified(width, theme);
  expect(calls).toContain("unified");
  // A switched-off CLI account may never have signed in.
  await expect.element(page.getByText("Sign-in account")).toBeVisible();
  // The switched-off account's last request succeeded, but it is not ready to use.
  expect(page.getByText("Ready", { exact: true }).query()).toBeNull();
  expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({ path: `__screenshots__/unified-${width}.png` });
  await page.getByRole("button", { name: /^Actions for Work/ }).click();
  await expect.element(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Sign in" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Check key and turn on" }).click();
  await expect.poll(() => calls).toContain("toggle:cli-account-a");
  await page.getByRole("button", { name: /^Actions for Spare key/ }).click();
  await expect.element(page.getByRole("menuitem", { name: "Turn off" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect.poll(() => calls).toContain("edit:direct-key-b");
});

/** The screen's flows when the computer reports Claude Code is not installed. */
function missingAgentScreen(props: ReturnType<typeof screenProps>) {
  const missing = { agent: "claude", name: "Claude Code" };
  return {
    ...props.screen,
    connections: {
      ...props.screen.connections,
      describe: () => ({ canTurnOn: true, checked: true, missingAgent: missing }),
      setUpAgent: (connection: { id: string }, agent: { agent: string }) =>
        void props.calls.push(`setUp:${connection.id}:${agent.agent}`),
    },
    flows: { ...props.screen.flows, missingAgent: () => missing },
  };
}

// The owner's laptop: a Claude account signed in through Add account while Claude Code is missing.
async function mountMissingAgent(width: number, theme: "dark" | "light") {
  const props = screenProps();
  const screen = missingAgentScreen(props);
  const payload = snapshot({ describesConnections: true });
  payload.entries = [
    {
      ...payload.entries[0]!,
      id: "p",
      label: "Personal",
      email: "me@example.com",
      source: "manual:oauth",
      borrowed: false,
      connection: {
        id: "cli-account-pool-p",
        provider: "claude",
        kind: "account",
        enabled: true,
        cliSignIn: false,
      },
    },
  ];
  await mount(width, theme);
  host.requests = [];
  host.client = {
    providerPool: async (input) => {
      host.requests.push(input);
      if (input.operation === "login-start")
        return { ...payload, login: { flowId: "f1", kind: "code", url: "https://example.test" } };
      if (input.operation === "login-finish") return { ...payload, loginStatus: "added" };
      return payload;
    },
  };
  await act(async () =>
    mounted!.root.render(
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <CredentialPoolSection key="m" serverId="m" screen={screen} />
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await expect.element(page.getByText("Personal", { exact: true })).toBeVisible();
  return props;
}

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("never calls an account Ready while its agent is missing, at $width px", async (view) => {
  const { calls } = await mountMissingAgent(view.width, view.theme);
  // The sign-in stays visible, the custom name keeps its email beside it, and nothing says Ready.
  await expect.element(page.getByText("Signed in", { exact: true })).toBeVisible();
  await expect.element(page.getByText("me@example.com")).toBeVisible();
  expect(page.getByText("Ready", { exact: true }).query()).toBeNull();
  await expect
    .element(page.getByText("Claude Code is not installed on this computer"))
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        "This account is signed in, but nothing can run on it until Claude Code is installed.",
      ),
    )
    .toBeVisible();
  expect(document.body.scrollWidth).toBeLessThanOrEqual(view.width);
  await page.screenshot({ path: `__screenshots__/missing-agent-${view.width}.png` });
  await page.getByRole("button", { name: "Set up Claude Code" }).click();
  await expect.poll(() => calls).toContain("setUp:cli-account-pool-p:claude");
});

test("Add account warns before a Claude sign-in and sends the chosen name", async () => {
  await mountMissingAgent(390, "dark");
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByTestId("credential-pool-choose-claude").click();
  await expect
    .element(page.getByTestId("credential-pool-add-missing-agent"))
    .toHaveTextContent(
      "Claude Code is not installed on this computer. You can sign in now; the account can be used once Claude Code is installed.",
    );
  await page.getByTestId("credential-pool-claude-code").fill("abc#state");
  await page.getByTestId("credential-pool-claude-name").fill("  Work laptop ");
  await page.getByRole("button", { name: "Finish sign-in" }).click();
  await expect
    .poll(() => host.requests.find((request) => request.operation === "login-finish"))
    .toMatchObject({ flowId: "f1", code: "abc#state", label: "Work laptop" });
  // Still said after the sign-in, so "added" is not read as ready to run.
  await expect.element(page.getByText("Signed in. The account was added.")).toBeVisible();
  await expect.element(page.getByTestId("credential-pool-add-missing-agent")).toBeVisible();
});

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("Add account hands keys and CLI sign-ins to the screen's flows at $width px", async (view) => {
  const { calls } = await mountUnified(view.width, view.theme);
  await page.getByRole("button", { name: "Add account" }).click();
  await expect.element(page.getByTestId("credential-pool-choose-key")).toBeVisible();
  // Let the sheet finish entering before it is photographed.
  await new Promise((resolve) => setTimeout(resolve, 600));
  await page.screenshot({ path: `__screenshots__/unified-add-${view.width}.png` });
  await page.getByTestId("credential-pool-choose-key").click();
  await expect.poll(() => calls).toContain("apiKey");
  await expect.poll(() => page.getByTestId("credential-pool-choose-key").query()).toBeNull();
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByTestId("credential-pool-choose-cli-copilot").click();
  await expect.poll(() => calls).toContain("cli:copilot");
});

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("Add account shows every option as a marked row at $width px", async ({ width, theme }) => {
  const { calls } = await mountUnified(width, theme);
  // Give the host the whole window, as the app does, so the sheet is placed against it.
  Object.assign(mounted!.container.style, {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
  });
  await page.getByRole("button", { name: "Add account" }).click();
  const options = [
    ["key", "API key", "Paste a provider's key. It's saved on this computer."],
    ["claude", "Claude sign-in", "Approve access in your browser, then paste the code."],
    ["codex", "Codex sign-in", "Enter a one-time code on the sign-in page."],
    ["cli-copilot", "Copilot sign-in", "Name the account, then sign in with the Copilot CLI."],
    ["cli-omp", "Oh My Pi sign-in", "Name the account, then sign in with the Oh My Pi CLI."],
  ] as const;
  await expect.element(page.getByTestId("credential-pool-choose-cli-omp")).toBeVisible();
  // Let the sheet finish entering before it is measured and photographed.
  await new Promise((resolve) => setTimeout(resolve, 600));
  const rows = options.map(
    ([id]) => page.getByTestId(`credential-pool-choose-${id}`).element() as HTMLElement,
  );
  const marks = new Set<string>();
  for (const [index, [id, title, hint]] of options.entries()) {
    const row = rows[index]!;
    expect(row.getAttribute("role") ?? row.tagName.toLowerCase(), id).toBe("button");
    expect(row.getAttribute("aria-label"), id).toBe(`${title}. ${hint}`);
    expect(row.textContent, id).toContain(title);
    expect(row.textContent, id).toContain(hint);
    // A provider's own mark, or the key; never the generic fallback agent.
    const mark = row.querySelector("svg");
    expect(mark?.querySelector("path"), id).toBeTruthy();
    expect(row.querySelector(".lucide-bot"), id).toBeNull();
    expect(Boolean(row.querySelector(".lucide-key-round")), id).toBe(id === "key");
    marks.add(mark!.innerHTML);
    const rect = row.getBoundingClientRect();
    expect(rect.height, id).toBeGreaterThanOrEqual(44);
    expect(rect.top, id).toBeGreaterThanOrEqual(0);
    expect(rect.bottom, id).toBeLessThanOrEqual(window.innerHeight);
    expect(rect.left, id).toBeGreaterThanOrEqual(0);
    expect(rect.right, id).toBeLessThanOrEqual(width);
    expect(Math.round(rect.width), id).toBe(Math.round(rows[0]!.getBoundingClientRect().width));
  }
  expect(marks.size).toBe(options.length);
  expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({ path: `__screenshots__/add-account-${width}.png` });
  // The keyboard reaches the rows in order, and Enter chooses the focused one.
  // API key leads the list, then the sign-ins.
  for (const [index, row] of rows.slice(1).entries()) {
    expect(
      rows[index]!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
  rows[0]!.focus();
  for (const row of rows.slice(1)) {
    await userEvent.tab();
    expect(document.activeElement).toBe(row);
  }
  for (const row of rows.slice(0, -1).toReversed()) {
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(row);
  }
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => calls).toContain("apiKey");
});

async function mountMac(adoptExternalLogins: boolean, answers: boolean[], width = 390) {
  await mount(width, "dark");
  await act(async () => mounted!.root.unmount());
  host.requests = [];
  host.dialogs = [];
  host.answers = answers;
  host.client = {
    providerPool: async (input) => {
      host.requests.push(input);
      return snapshot({ adoptExternalLogins, keychainCopy: "needs-approval" });
    },
  };
  const root = createRoot(mounted!.container);
  mounted = { root, container: mounted!.container };
  await act(async () => root.render(<CredentialPoolSection serverId="host" />));
}

const adoptRequest = () => host.requests.find((request) => request.operation === "set-adopt");

test.each([
  { answers: [true, true], sent: { enabled: true, allowKeychainCopy: true } },
  { answers: [true, false], sent: { enabled: true } },
])("a Mac host is warned before its Keychain sign-in is copied: $answers", async (view) => {
  await mountMac(false, [...view.answers]);
  await page.getByTestId("credential-pool-adopt-switch").click();
  await expect.poll(adoptRequest).toBeDefined();
  expect(adoptRequest()).toEqual({ operation: "set-adopt", ...view.sent });
  expect(host.dialogs.map((dialog) => dialog.title)).toEqual([
    "Use existing logins?",
    "Copy your Keychain sign-in?",
  ]);
  expect(host.dialogs[1]!.message).toContain("into a private file in Amble's account folder");
  // Turning it off, or signing out, takes the account folder and what Claude Code kept in it.
  expect(host.dialogs[1]!.message).toContain(
    "removes the account, the copy and the chat history stored with that account",
  );
  await expect
    .element(page.getByText(/or on a Mac copied from the Keychain once you allow it/))
    .toBeVisible();
});

test("with adoption already on, nothing is allowed until the warning is accepted", async () => {
  await mountMac(true, [false]);
  await page.getByRole("button", { name: "Review and allow" }).click();
  await expect.poll(() => host.dialogs.length).toBe(1);
  expect(adoptRequest()).toBeUndefined();
  await page.getByRole("button", { name: "Review and allow" }).click();
  await expect.poll(adoptRequest).toEqual({
    operation: "set-adopt",
    enabled: true,
    allowKeychainCopy: true,
  });
});

test.each([390, 960])("the Keychain row fits %i px with its action reachable", async (width) => {
  await mountMac(true, [], width);
  const button = page.getByRole("button", { name: "Review and allow" });
  await expect.element(button).toBeVisible();
  const row = page.getByTestId("credential-pool-keychain").element();
  row.scrollIntoView();
  expect(button.element().getBoundingClientRect().right).toBeLessThanOrEqual(width);
  expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({ path: `__screenshots__/keychain-row-${width}.png` });
});

test.each([
  { width: 390, theme: "dark" as const },
  { width: 960, theme: "light" as const },
])("asks how to sign in to Claude and Codex at $width px", async ({ width, theme }) => {
  const props = screenProps();
  const screen = {
    ...props.screen,
    flows: { ...props.screen.flows, signInCliAgents: ["claude", "codex"] as const },
  };
  await mount(width, theme);
  host.client = {
    providerPool: async (input) => {
      host.requests.push(input);
      return unifiedSnapshot();
    },
  };
  await act(async () =>
    mounted!.root.render(
      <GestureHandlerRootView>
        <BottomSheetModalProvider>
          <CredentialPoolSection key="u" serverId="u" screen={screen} />
        </BottomSheetModalProvider>
      </GestureHandlerRootView>,
    ),
  );
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByTestId("credential-pool-choose-claude").click();
  await expect.element(page.getByTestId("credential-pool-choose-claude-method-cli")).toBeVisible();
  await expect.element(page.getByTestId("credential-pool-choose-claude-method-code")).toBeVisible();
  // Asking starts no sign-in.
  expect(host.requests.some((request) => request.operation === "login-start")).toBe(false);
  // Let the sheet finish entering before it is photographed.
  await new Promise((resolve) => setTimeout(resolve, 600));
  await page.screenshot({ path: `__screenshots__/sign-in-method-${width}.png` });
  await page.getByTestId("credential-pool-choose-claude-method-cli").click();
  await expect.poll(() => props.calls).toContain("cli:claude");
  expect(host.requests.some((request) => request.operation === "login-start")).toBe(false);

  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByTestId("credential-pool-choose-codex").click();
  await page.getByTestId("credential-pool-choose-codex-method-code").click();
  await expect
    .poll(() => host.requests.filter((request) => request.operation === "login-start"))
    .toMatchObject([{ provider: "openai-codex" }]);
});
