import React, { act } from "react";
import type { Theme } from "@/styles/theme";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
const fixture = vi.hoisted(() => ({
  mode: "dark",
  native: false,
  sessions: {} as Record<
    string,
    {
      agents: Map<string, unknown>;
      client?: {
        getTaskBudget: (...args: unknown[]) => Promise<unknown>;
        setTaskBudget: (...args: unknown[]) => Promise<unknown>;
      };
      agentDetails?: Map<string, unknown>;
      agentStreamHead?: Map<string, unknown>;
      agentStreamTail?: Map<string, unknown>;
    }
  >,
  saved: new Map<string, string>(),
  accountStyle: { paddingTop: 0 },
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({ sessions: fixture.sessions }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => fixture.saved.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      fixture.saved.set(key, value);
    },
  },
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isNative: false,
}));
vi.mock("@/components/adaptive-modal-sheet", async () => {
  const { EditingTextInput } = await import("@/components/ui/text-input");
  const Nothing = () => null;
  return {
    AdaptiveTextInput: EditingTextInput,
    SheetHeaderView: Nothing,
    SHEET_HORIZONTAL_PADDING_SCALE: 6,
  };
});
// Its own feature with its own tests; it brings most of the app with it.
vi.mock("@/features/prompt-cache", () => ({ PromptCacheStatus: () => null }));
// Its own tests cover it; loading it here pulls in the whole conversation stack.
vi.mock("@/features/conversations/chat-recap/compact-now", () => ({ CompactNow: () => null }));
vi.mock("@/usage", () => ({
  useHostReportsUsage: () => true,
  AgentUsage: () => (
    <div style={fixture.accountStyle}>
      <button type="button">Account refresh and reset owner</button>
    </div>
  ),
}));
vi.mock("@/components/details-sheet", () => ({
  DetailsSheet: ({
    open,
    onClose,
    children,
  }: {
    open: boolean;
    onClose: () => void;
    children: React.ReactNode;
  }) =>
    open ? (
      <div role="dialog" aria-label="Context sheet">
        <button type="button" onClick={onClose}>
          Close context sheet
        </button>
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/hover-card", () => ({
  HoverCard: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="desktop-hover-owner">{children}</div>
  ),
  HoverCardTrigger: ({ children }: { children: React.ReactNode }) => children,
  HoverCardContent: ({ children }: { children: React.ReactNode }) => (
    <div role="dialog" aria-label="Desktop details">
      {children}
    </div>
  ),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      if (key === "contextWindow.title") return "Context window";
      if (key === "contextWindow.noData") return "No context data";
      if (key === "contextWindow.used") return `${values?.percentage}% used`;
      if (key === "contextWindow.tokens") return `${values?.used} / ${values?.max} tokens`;
      if (key === "contextWindow.sessionCost") return `Session cost ${values?.cost}`;
      if (key === "settings.hostSections.usage") return "Usage";
      return key;
    },
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
  };
});
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { ContextWindowDetails } from "@/components/context-window-details";
import { ContextWindowMeter } from "@/components/context-window-meter";
import { TaskLimits } from "./task-limits";
let container: HTMLDivElement;
let root: Root;
const context = { percentage: 25, usedTokens: 50, maxTokens: 200 };
function render(host = "host-a", id = "agent", reading: typeof context | null = context) {
  root.render(
    <ContextWindowDetails
      serverId={host}
      agentId={id}
      context={reading}
      sessionCost="$9"
      sessionMetrics={[]}
      showTitle
      refreshable
    />,
  );
}
const off = {
  limits: { runningSeconds: null as number | null, reportedCostUsd: null as number | null },
  runId: null,
  startedAt: null,
  reportedAt: null,
  accounting: "native_unknown",
  reportedCostUsd: null,
  inputTokens: null,
  outputTokens: null,
  missingCoverage: true,
  costStopSupported: false,
  stop: "off",
  reason: null as string | null,
};
const disclosure = () => page.getByRole("button", { name: /^Task limits\./ });
const saveButton = () => page.getByRole("button", { name: "Save task limits", exact: true });
const seconds = () => page.getByRole("textbox", { name: "Task running time in seconds" });
const costStop = () => page.getByRole("textbox", { name: "Task reported cost stop in USD" });
const warningField = () => page.getByRole("textbox", { name: "Cost warning in USD" });
const readOnly = (field: ReturnType<typeof seconds>) =>
  (field.element() as HTMLInputElement).readOnly;
function summary(running: string, stop: string, warning: string) {
  return page.getByRole("button", {
    name: `Task limits. Running time ${running}, cost stop ${stop}, cost warning ${warning}`,
    exact: true,
  });
}
/** A host that keeps what it is given, as the real one does. */
function hostWith(initial: typeof off) {
  let saved = initial;
  const client = {
    getTaskBudget: vi.fn(async () => saved),
    setTaskBudget: vi.fn(async (_agent: unknown, limits: unknown) => {
      saved = { ...saved, limits: limits as typeof off.limits };
      return saved;
    }),
  };
  fixture.sessions["host-a"].client = client;
  return {
    ...client,
    change(next: Partial<typeof off>) {
      saved = { ...saved, ...next };
    },
  };
}
function renderLimits(host = "host-a", id = "agent") {
  root.render(<TaskLimits serverId={host} agentId={id} />);
}
function expectNoUsageReadout() {
  expect(container.textContent).not.toMatch(
    /Task usage|Latest reported cost|Latest provider snapshot|Loaded Amble helpers|tokens:|Accounting:|Loaded helper/,
  );
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.saved.clear();
  fixture.mode = "dark";
  fixture.native = false;
  fixture.accountStyle = { paddingTop: 0 };
  fixture.sessions = {
    "host-a": {
      agents: new Map([
        [
          "agent",
          {
            id: "agent",
            title: "Conversation with a long descriptive task name",
            provider: "claude",
            lastUsage: { inputTokens: 100, cachedInputTokens: 80, totalCostUsd: 3 },
          },
        ],
      ]),
      agentStreamHead: new Map(),
      agentStreamTail: new Map(),
    },
    "host-b": { agents: new Map(), agentStreamHead: new Map(), agentStreamTail: new Map() },
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

for (const reading of [context, null])
  for (const width of [360, 1000]) {
    it(`keeps limits in Usage without a readout, context=${reading?.percentage ?? "unknown"} at ${width}px`, async () => {
      await page.viewport(width, 900);
      hostWith(off);
      await act(async () => render("host-a", "agent", reading));
      const top = container.querySelector<HTMLElement>('[data-testid="context-window-summary"]')!;
      const usage = container.querySelector<HTMLElement>('[data-testid="context-window-usage"]')!;
      expect(top.textContent).toContain(reading ? "25% used" : "No context data");
      expect(top.textContent).not.toMatch(/weekly|Task limits|cost|Account/i);
      expect(top.querySelector('[role="progressbar"]') !== null).toBe(Boolean(reading));
      expect(usage.textContent).toContain("Account refresh and reset owner");
      expect(usage.textContent).not.toMatch(/25% used|No context data|50 \/ 200 tokens/);
      expect(page.getByText("Usage", { exact: true }).all()).toHaveLength(1);
      expect(usage.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        top.getBoundingClientRect().bottom,
      );
      await expect.element(summary("Off", "Off", "Off")).toBeVisible();
      await expect.element(disclosure()).toHaveAttribute("aria-expanded", "false");
      await expect.element(seconds()).not.toBeInTheDocument();
      expectNoUsageReadout();
    });
  }

it("keeps an unscoped session cost in Usage and omits an empty usage section", async () => {
  await act(async () =>
    root.render(
      <ContextWindowDetails
        context={context}
        sessionCost="$9"
        sessionMetrics={[]}
        showTitle
        refreshable={false}
      />,
    ),
  );
  const top = container.querySelector('[data-testid="context-window-summary"]')!;
  const usage = container.querySelector('[data-testid="context-window-usage"]')!;
  expect(top.textContent).not.toContain("Session cost");
  expect(usage.textContent).toContain("Session cost $9");
  expect(usage.textContent).not.toContain("Task limits");
  await act(async () =>
    root.render(
      <ContextWindowDetails
        context={context}
        sessionCost={null}
        sessionMetrics={[]}
        showTitle
        refreshable={false}
      />,
    ),
  );
  expect(container.querySelector('[data-testid="context-window-usage"]')).toBeNull();
  expect(container.textContent).toContain("25% used");
});

it("warns from a detail-only snapshot while closed", async () => {
  fixture.sessions["host-a"].agents.delete("agent");
  fixture.sessions["host-a"].agentDetails = new Map([
    ["agent", { id: "agent", lastUsage: { totalCostUsd: 7 } }],
  ]);
  fixture.saved.set(
    'task-usage-warning:v1:["host-a","agent"]',
    JSON.stringify({ draft: "5", threshold: 5 }),
  );
  await act(async () => renderLimits());
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Cost warning: latest reported cost reached 5 USD.");
  await expect.element(summary("Unavailable", "Unavailable", "$5")).toBeVisible();
});

for (const width of [360, 1000]) {
  it(`edits limits from the ${width === 360 ? "compact sheet" : "desktop popover"}`, async () => {
    await page.viewport(width, 900);
    const host = hostWith(off);
    await act(async () =>
      root.render(
        <ContextWindowMeter serverId="host-a" agentId="agent" maxTokens={200} usedTokens={50} />,
      ),
    );
    if (width === 360) {
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      await page.getByRole("button", { name: "contextWindow.accessibility" }).click();
      await expect.element(page.getByRole("dialog", { name: "Context sheet" })).toBeVisible();
    } else {
      await expect.element(page.getByRole("dialog", { name: "Desktop details" })).toBeVisible();
    }
    await disclosure().click();
    await seconds().fill("600");
    await warningField().fill("2");
    await saveButton().click();
    await expect.element(summary("600 s", "Off", "$2")).toBeVisible();
    expect(host.setTaskBudget).toHaveBeenCalledWith("agent", {
      runningSeconds: 600,
      reportedCostUsd: null,
    });
    await expect.element(page.getByRole("alert").filter({ hasText: "Cost warning" })).toBeVisible();
    expect(container.textContent).toContain("Account refresh and reset owner");
    expectNoUsageReadout();
    if (width === 360) {
      await page.getByRole("button", { name: "Close context sheet" }).click();
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    }
  });
}

it("opens and closes from the keyboard", async () => {
  hostWith(off);
  await act(async () => renderLimits());
  const header = disclosure().element() as HTMLElement;
  header.focus();
  expect(document.activeElement).toBe(header);
  await userEvent.keyboard("{Enter}");
  await expect.element(disclosure()).toHaveAttribute("aria-expanded", "true");
  await expect.element(seconds()).toBeVisible();
  // The shared form field's frame is its own stop before the text box.
  await userEvent.tab();
  if (document.activeElement !== seconds().element()) await userEvent.tab();
  expect(document.activeElement).toBe(seconds().element());
  header.focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(disclosure()).toHaveAttribute("aria-expanded", "false");
  await expect.element(seconds()).not.toBeInTheDocument();
});

it("clears saved limits and the warning with blank fields", async () => {
  const host = hostWith({ ...off, limits: { runningSeconds: 90, reportedCostUsd: null } });
  fixture.saved.set(
    'task-usage-warning:v1:["host-a","agent"]',
    JSON.stringify({ draft: "5", threshold: 5 }),
  );
  await act(async () => renderLimits());
  await expect.element(summary("90 s", "Off", "$5")).toBeVisible();
  await disclosure().click();
  await expect.element(seconds()).toHaveValue("90");
  await seconds().fill("");
  await warningField().fill("");
  await saveButton().click();
  await expect.element(summary("Off", "Off", "Off")).toBeVisible();
  expect(host.setTaskBudget).toHaveBeenCalledWith("agent", {
    runningSeconds: null,
    reportedCostUsd: null,
  });
});

it("saving only the warning leaves host limits alone, and an unsupported cost stop is read-only", async () => {
  const host = hostWith({ ...off, limits: { runningSeconds: 90, reportedCostUsd: null } });
  await act(async () => renderLimits());
  await disclosure().click();
  await expect.element(seconds()).toHaveValue("90");
  expect(readOnly(costStop())).toBe(true);
  expect(container.textContent).toContain("Not available for this conversation");
  await warningField().fill("4");
  await saveButton().click();
  await expect.element(summary("90 s", "Off", "$4")).toBeVisible();
  expect(host.setTaskBudget).not.toHaveBeenCalled();
});

it("reports a requested stop without calling it confirmed", async () => {
  hostWith({
    ...off,
    limits: { runningSeconds: 2, reportedCostUsd: null },
    stop: "requested",
    reason: "running_time",
  });
  await act(async () => renderLimits());
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Running time limit reached. Stop requested, not yet confirmed.");
});

it("reads once while closed and polls only while open", async () => {
  const host = hostWith(off);
  await act(async () => renderLimits());
  await new Promise((resolve) => setTimeout(resolve, 2300));
  expect(host.getTaskBudget).toHaveBeenCalledTimes(1);
  await disclosure().click();
  await vi.waitFor(() => expect(host.getTaskBudget.mock.calls.length).toBeGreaterThan(2), {
    timeout: 4000,
  });
}, 10000);

for (const mode of ["dark", "light"]) {
  it(`scrolls an open desktop popover to Save and the account controls in ${mode}`, async () => {
    fixture.mode = mode;
    fixture.accountStyle = { paddingTop: 200 };
    hostWith(off);
    await page.viewport(1000, 480);
    container.style.width = "300px";
    container.style.background = mode === "dark" ? "#18181b" : "#fafafa";
    await act(async () =>
      root.render(
        <ContextWindowMeter serverId="host-a" agentId="agent" maxTokens={200} usedTokens={50} />,
      ),
    );
    await disclosure().click();
    const scroll = container.querySelector<HTMLElement>(
      '[data-testid="context-window-details-scroll"]',
    )!;
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    expect(scroll.getBoundingClientRect().bottom).toBeLessThan(window.innerHeight);
    expect(scroll.scrollWidth).toBeLessThanOrEqual(scroll.clientWidth);
    await warningField().fill("2");
    await saveButton().click();
    await expect.element(summary("Off", "Off", "$2")).toBeInTheDocument();
    scroll.scrollTop = scroll.scrollHeight;
    await vi.waitFor(() => expect(scroll.scrollTop).toBeGreaterThan(0));
    await expect
      .element(page.getByRole("button", { name: "Account refresh and reset owner" }))
      .toBeVisible();
    scroll.scrollTop = 0;
    await vi.waitFor(() => expect(scroll.scrollTop).toBe(0));
    await expect.element(warningField()).toHaveValue("2");
  });
}

it("keeps draft edits across snapshot churn and disclosure, isolates host and persists partial text", async () => {
  await act(async () => renderLimits());
  await disclosure().click();
  await warningField().fill("2");
  await saveButton().click();
  await expect
    .element(page.getByRole("alert").filter({ hasText: "Cost warning" }))
    .toHaveTextContent("Cost warning");
  await warningField().fill("4.");
  await saveButton().click();
  expect(container.textContent).toContain("Enter a positive USD");
  fixture.sessions["host-a"].agents.set("agent", {
    id: "agent",
    provider: "claude",
    lastUsage: { totalCostUsd: 5 },
  });
  await act(async () => renderLimits());
  await expect.element(warningField()).toHaveValue("4.");
  await disclosure().click();
  await disclosure().click();
  await expect.element(warningField()).toHaveValue("4.");
  await act(async () => renderLimits("host-b"));
  await disclosure().click();
  await expect.element(warningField()).toHaveValue("");
  await act(async () => renderLimits());
  await disclosure().click();
  await expect.element(warningField()).toHaveValue("4.");
  await expect.element(summary("Unavailable", "Unavailable", "$2")).toBeVisible();
});

for (const mode of ["dark", "light"])
  for (const width of [1000, 360]) {
    it(`fits ${mode} themed limits at ${width}px`, async () => {
      fixture.mode = mode;
      hostWith({ ...off, limits: { runningSeconds: 86400, reportedCostUsd: null } });
      await page.viewport(width, 900);
      container.style.width = width === 360 ? "328px" : "300px";
      container.style.padding = "16px";
      container.style.background = mode === "dark" ? "#18181b" : "#fafafa";
      await act(async () => renderLimits());
      await expect.element(summary("86400 s", "Off", "Off")).toBeVisible();
      await disclosure().click();
      await expect.element(saveButton()).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      // Fields share both rails.
      const rails = [seconds(), costStop(), warningField()].map((field) => {
        const box = field.element().getBoundingClientRect();
        return [Math.round(box.left), Math.round(box.right)].join(":");
      });
      expect(new Set(rails).size).toBe(1);
    });
  }

for (const mode of ["dark", "light"]) {
  it(`host limits persist explicitly, guard invalid and duplicate saves and retain drafts in ${mode}`, async () => {
    fixture.mode = mode;
    await page.viewport(360, 900);
    container.style.width = "328px";
    let resolveSave: (value: unknown) => void = () => {};
    const set = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    fixture.sessions["host-a"].client = { getTaskBudget: async () => off, setTaskBudget: set };
    await act(async () => render());
    await disclosure().click();
    await seconds().fill(".");
    await saveButton().click();
    expect(set).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Enter 1-86400");
    await seconds().fill("2");
    await saveButton().click();
    expect(set).toHaveBeenCalledWith("agent", { runningSeconds: 2, reportedCostUsd: null });
    await expect.element(summary("Off", "Off", "Off")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Saving task limits...", exact: true }))
      .toBeDisabled();
    await disclosure().click();
    await disclosure().click();
    expect(set).toHaveBeenCalledTimes(1);
    await expect.element(seconds()).toHaveValue("2");
    await act(async () =>
      resolveSave({ ...off, limits: { runningSeconds: 2, reportedCostUsd: null } }),
    );
    await expect.element(summary("2 s", "Off", "Off")).toBeVisible();
  });
}

it("rejected saves retain previous limits and drafts; detached host replies cannot change new scope", async () => {
  let rejectSave: (error: Error) => void = () => {};
  fixture.sessions["host-a"].client = {
    getTaskBudget: async () => off,
    setTaskBudget: () =>
      new Promise((_resolve, reject) => {
        rejectSave = reject;
      }),
  };
  await act(async () => render());
  await disclosure().click();
  await seconds().fill("3");
  await saveButton().click();
  await act(async () => rejectSave(new Error("fixture persistence denied")));
  expect(container.textContent).toContain("Previous limits remain active");
  await expect.element(seconds()).toHaveValue("3");
  await expect.element(summary("Off", "Off", "Off")).toBeVisible();
  await saveButton().click();
  await act(async () => render("host-b"));
  await disclosure().click();
  await act(async () => rejectSave(new Error("late response")));
  expect(container.textContent).not.toContain("Previous limits remain active");
  await expect.element(seconds()).toHaveValue("");
});

it("host limits synchronize editors and payload; polling preserves edited drafts until saved", async () => {
  const host = hostWith({
    ...off,
    limits: { runningSeconds: 10, reportedCostUsd: 2 },
    accounting: "managed_request_deltas",
    costStopSupported: true,
  });
  const answer = host.getTaskBudget.getMockImplementation()!;
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  host.getTaskBudget.mockImplementation(async () => {
    await gate;
    return answer();
  });
  await act(async () => render());
  await disclosure().click();
  expect(readOnly(seconds())).toBe(true);
  await act(async () => open());
  await expect.element(seconds()).toHaveValue("10");
  await expect.element(costStop()).toHaveValue("2");
  await saveButton().click();
  expect(host.setTaskBudget).not.toHaveBeenCalled();
  host.change({ limits: { runningSeconds: 12, reportedCostUsd: 3 } });
  await expect.element(seconds(), { timeout: 4000 }).toHaveValue("12");
  await expect.element(costStop()).toHaveValue("3");
  await seconds().fill("11");
  await costStop().fill("4");
  let before = host.getTaskBudget.mock.calls.length;
  host.change({ limits: { runningSeconds: 30, reportedCostUsd: 9 } });
  await vi.waitFor(() => expect(host.getTaskBudget.mock.calls.length).toBeGreaterThan(before), {
    timeout: 4000,
  });
  await expect.element(seconds()).toHaveValue("11");
  await expect.element(costStop()).toHaveValue("4");
  await saveButton().click();
  expect(host.setTaskBudget).toHaveBeenLastCalledWith("agent", {
    runningSeconds: 11,
    reportedCostUsd: 4,
  });
  await expect.element(summary("11 s", "$4", "Off")).toBeVisible();
  host.change({ limits: { runningSeconds: 40, reportedCostUsd: 5 } });
  await expect.element(seconds(), { timeout: 4000 }).toHaveValue("40");
}, 20000);

it("an open editor in a hidden retained parent rejects late reads and polling while preserving drafts", async () => {
  let resolveLate: (value: unknown) => void = () => {};
  const pending = new Promise((resolve) => {
    resolveLate = resolve;
  });
  const read = vi
    .fn(async () => off)
    .mockImplementationOnce(async () => off)
    .mockImplementationOnce(async () => off)
    .mockImplementationOnce(() => pending as Promise<typeof off>);
  fixture.sessions["host-a"].client = {
    getTaskBudget: read,
    setTaskBudget: vi.fn(async () => off),
  };
  const renderRetained = (active: boolean) =>
    root.render(
      <RetainedPanel active={active} testID="retained-budget-parent">
        <RetainedPanelActivity active>
          <TaskLimits serverId="host-a" agentId="agent" />
        </RetainedPanelActivity>
      </RetainedPanel>,
    );
  await act(async () => renderRetained(true));
  await disclosure().click();
  await expect.element(seconds()).toBeVisible();
  await vi.waitFor(() => expect(readOnly(seconds())).toBe(false));
  await seconds().fill("7");
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3), { timeout: 4000 });
  await act(async () => renderRetained(false));
  const callsWhenHidden = read.mock.calls.length;
  await act(async () =>
    resolveLate({ ...off, limits: { runningSeconds: 99, reportedCostUsd: null } }),
  );
  expect(container.textContent).not.toContain("99 s");
  await new Promise((resolve) => setTimeout(resolve, 2200));
  expect(read).toHaveBeenCalledTimes(callsWhenHidden);
  await act(async () => renderRetained(true));
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(callsWhenHidden + 1));
  await expect.element(seconds()).toHaveValue("7");
  await disclosure().click();
  await disclosure().click();
  await expect.element(seconds()).toHaveValue("7");
}, 10000);
