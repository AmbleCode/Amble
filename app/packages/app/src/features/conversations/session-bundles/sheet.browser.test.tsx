import { createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useWindowDimensions, StyleSheet as NativeStyleSheet } from "react-native";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SessionBundleSheet } from "./sheet";
import type { SessionBundleClient } from "./read";
import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({ copied: "", dark: false, uiBase: null as number | null }));
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async (raw: string) => {
    fixture.copied = raw;
    return true;
  }),
}));
// The shared harness stubs lucide-react-native to render nothing. For visual evidence this
// file draws the same-named icons from lucide-react (the web build of the same icon set,
// already installed). Every name keeps the stub's export list; a name the web package
// lacks stays the empty stub. Product code and the shared config are unchanged.
vi.mock("lucide-react-native", async () => {
  const stub = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  const web = (await import("lucide-react")) as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.keys(stub).map((name) => [name, web[name] ?? stub[name]]));
});
// Test the actual themed sheet and controls in a browser-hosted Electron pane.
vi.mock("@/constants/platform", async () => ({
  ...(await vi.importActual("@/constants/platform")),
  isWeb: true,
  isNative: false,
  getIsElectron: () => true,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme, FONT_SIZE } = await import("@/styles/theme");
  // Mirrors appearance/apply.ts scaleFontSize: the UI ramp scales from the authored ramp
  // by uiBaseFontSize / FONT_SIZE.base and rounds; content and code stay independent.
  const scaled = (base: Theme) => {
    if (fixture.uiBase === null) return base;
    const r = fixture.uiBase / FONT_SIZE.base;
    const fontSize = { ...base.fontSize };
    for (const key of ["sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const)
      fontSize[key] = Math.round(FONT_SIZE[key] * r);
    return { ...base, fontSize };
  };
  const theme = () => scaled(fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: useWindowDimensions().width < 600 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: NativeStyleSheet.absoluteFill,
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              (
                NativeStyleSheet.create(
                  typeof styles === "function" ? styles(theme()) : styles,
                ) as Record<string, unknown>
              )[String(key)],
          },
        ),
    },
  };
});

// Browser fixture data: an injected host and clipboard, not a real computer or conversation.
const host = {
  fetchAgents: vi.fn(async () => ({
    entries: [
      {
        agent: {
          id: "a",
          workspaceId: "w",
          title:
            "Conversation with a long title about reviewing the workspace and handing work to another person",
        },
      },
      { agent: { id: "b", workspaceId: "w", title: "Fix the login redirect" } },
      { agent: { id: "other", workspaceId: "x", title: "Another workspace" } },
    ],
    pageInfo: { hasMore: true, nextCursor: "page2" },
  })),
  fetchAgentTimeline: vi.fn(async () => ({
    agent: {
      id: "a",
      workspaceId: "w",
      cwd: "/project",
      title: "Review handoff",
      provider: "claude",
      model: "model",
    },
    error: null,
    hasOlder: true,
    hasNewer: false,
    entries: [
      {
        timestamp: "2026-10-03T12:00:00Z",
        item: { type: "user_message", text: "Review the changes. sk-abcdefghijklmnopqrstuvwxyz" },
      },
      {
        timestamp: "2026-10-03T12:00:30Z",
        item: {
          type: "assistant_message",
          text: "I checked the redirect handling and the session cookie path. The login flow now returns to the page that started it, and the tests cover the expired-session case.",
        },
      },
      {
        timestamp: "2026-10-03T12:01:00Z",
        item: {
          type: "tool_call",
          name: "Bash",
          status: "completed",
          detail: { type: "shell", command: "npm test", exitCode: 0, output: "2 tests passed" },
        },
      },
    ],
  })),
  getCheckoutDiff: vi.fn(async () => ({
    error: null,
    files: [
      { path: "config", hunks: [{ lines: [{ type: "add", content: "PASSWORD=diff-secret" }] }] },
    ],
  })),
} as unknown as SessionBundleClient;

const CAPTURES = "../../../../../../../output/session-handoff-alignment-20261008/captures";
let root: Root | null = null;
let container: HTMLDivElement | null = null;
const noop = () => undefined;
afterEach(() => {
  root?.unmount();
  container?.remove();
  root = null;
  container = null;
  fixture.copied = "";
  fixture.dark = false;
  fixture.uiBase = null;
  vi.clearAllMocks();
});

async function mount(
  width: number,
  dark: boolean,
  client: SessionBundleClient | null,
  summary = false,
) {
  await page.viewport(width, 900);
  fixture.dark = dark;
  document.body.style.background = dark ? "#09090b" : "#fff";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  root.render(<SessionBundleSheet client={client} workspaceId="w" onClose={noop} />);
  if (!summary) await page.getByText("Transcript reference", { exact: true }).click();
}

async function capture(name: string, testID?: string) {
  if (name.endsWith("-choose")) {
    const dialog = page.getByTestId("session-bundle-sheet").element();
    for (const element of dialog.querySelectorAll<HTMLElement>("div")) {
      if (["auto", "scroll"].includes(getComputedStyle(element).overflowY)) element.scrollTop = 0;
    }
  } else if (testID) page.getByTestId(testID).element().scrollIntoView({ block: "start" });
  // Captures are settled-layout evidence: wait two frames after scrolling.
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await page.screenshot({ path: `${CAPTURES}/${name}.png` });
}

function expectChoiceAlignment() {
  for (const kind of ["summary", "transcript"]) {
    const icons = page.getByTestId(`session-bundle-kind-${kind}`).element().querySelectorAll("svg");
    expect(icons).toHaveLength(2);
    const [selection, type] = Array.from(icons, (icon) => icon.getBoundingClientRect());
    expect(Math.abs(selection.y + selection.height / 2 - type.y - type.height / 2)).toBeLessThan(1);
  }
}

for (const width of [390, 960, 1200])
  for (const dark of [false, true]) {
    const label = `${width}-${dark ? "dark" : "light"}`;
    test(`real session handoff round trip at ${label}`, async () => {
      await mount(width, dark, host);
      await expect.element(page.getByTestId("session-bundle-conversation-a")).toBeVisible();
      expectChoiceAlignment();
      // The directory is workspace scoped: another workspace's conversation is never offered.
      await expect
        .element(page.getByTestId("session-bundle-conversation-other"))
        .not.toBeInTheDocument();
      await expect.element(page.getByText("Choose a conversation to preview")).toBeVisible();
      await page.getByTestId("session-bundle-conversation-a").click();
      await expect
        .element(page.getByTestId("session-bundle-conversation-a"))
        .toHaveAttribute("aria-checked", "true");
      await capture(`session-bundles-${label}-choose`);
      await page.getByRole("switch", { name: "Include uncommitted changes" }).click();
      await page.getByTestId("session-bundle-prepare").click();
      await expect.element(page.getByTestId("session-bundle-summary")).toBeVisible();
      // The chooser folds to the chosen conversation once a preview exists.
      await expect
        .element(page.getByTestId("session-bundle-conversation-b"))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByTestId("session-bundle-summary-entries"))
        .toHaveTextContent("3 of 3");
      await page.getByTestId("session-bundle-entry-1").click();
      await expect
        .element(page.getByTestId("session-bundle-summary-entries"))
        .toHaveTextContent("2 of 3");
      await expect
        .element(page.getByTestId("session-bundle-review-note"))
        .toHaveTextContent("Check for other sensitive information before sharing");
      expect(fixture.copied).toBe("");
      await capture(`session-bundles-${label}-review`, "session-bundle-summary");
      // Back keeps the preview and its selection; Continue returns without reading again.
      await page.getByTestId("session-bundle-change").click();
      await expect
        .element(page.getByTestId("session-bundle-steps"))
        .toHaveAttribute("aria-valuenow", "1");
      await expect
        .element(page.getByTestId("session-bundle-conversation-a"))
        .toHaveAttribute("aria-checked", "true");
      await page.getByTestId("session-bundle-continue").click();
      await expect
        .element(page.getByTestId("session-bundle-summary-entries"))
        .toHaveTextContent("2 of 3");
      await expect
        .element(page.getByTestId("session-bundle-steps"))
        .toHaveAttribute("aria-valuenow", "2");
      await page.getByTestId("session-bundle-raw-toggle").click();
      const shown = page.getByTestId("session-bundle-preview").element().textContent ?? "";
      expect(shown).not.toMatch(/I checked the redirect/);
      await page.getByTestId("session-bundle-export").click();
      await expect.element(page.getByTestId("session-bundle-copied")).toBeVisible();
      // The copied payload is exactly the displayed, redacted, selected preview.
      expect(JSON.parse(fixture.copied)).toEqual(JSON.parse(shown));
      expect(fixture.copied).not.toMatch(/diff-secret|sk-abcdefghijklmnopqrstuvwxyz/);
      await capture(`session-bundles-${label}-copied`, "session-bundle-raw");
      const raw = fixture.copied;
      await page.getByText("Import reference", { exact: true }).click();
      await page.getByTestId("session-bundle-input").fill(raw);
      await page.getByTestId("session-bundle-validate").click();
      await expect.element(page.getByTestId("session-bundle-import")).toBeVisible();
      await page.getByTestId("session-bundle-edit").click();
      // Edit JSON returns to the retained draft rather than an empty field.
      await expect.element(page.getByTestId("session-bundle-input")).toHaveValue(raw);
      await page.getByTestId("session-bundle-validate").click();
      await capture(`session-bundles-${label}-import-check`, "session-bundle-summary");
      await page.getByTestId("session-bundle-import").click();
      await expect.element(page.getByTestId("session-bundle-imported")).toBeVisible();
      await expect
        .element(page.getByTestId("session-bundle-transcript"))
        .toHaveTextContent("npm test");
      await capture(`session-bundles-${label}-reference`, "session-bundle-imported");
      await capture(`session-bundles-${label}-reference-transcript`, "session-bundle-transcript");
      // Open another discards the transient reference for an empty paste field.
      await page.getByTestId("session-bundle-another").click();
      await expect.element(page.getByTestId("session-bundle-input")).toHaveValue("");
      expect(host.fetchAgentTimeline).toHaveBeenCalledTimes(1);
      expect(host.getCheckoutDiff).toHaveBeenCalledTimes(1);
    });
  }

test("browser invalid import has actionable feedback and no stale submit", async () => {
  await mount(390, false, null);
  await page.getByText("Import reference", { exact: true }).click();
  await expect.element(page.getByText("Paste JSON to continue")).toBeVisible();
  await page.getByTestId("session-bundle-input").fill('{"version":2}');
  await page.getByTestId("session-bundle-validate").click();
  await expect
    .element(page.getByTestId("session-bundle-error"))
    .toHaveTextContent("SESSION_BUNDLE_INVALID");
  await expect
    .element(page.getByTestId("session-bundle-error"))
    .toHaveTextContent("Not a supported session handoff");
  await expect.element(page.getByTestId("session-bundle-import")).not.toBeInTheDocument();
  await capture("session-bundles-390-light-import-error");
});

for (const [width, dark] of [
  [390, true],
  [1200, false],
] as const)
  test(`browser oversized output is visibly partial and round trips at ${width}`, async () => {
    const timeline = await host.fetchAgentTimeline("a");
    const tool = timeline.entries[2].item;
    if (tool.type !== "tool_call" || tool.detail.type !== "shell")
      throw new Error("Invalid fixture");
    timeline.entries[2] = {
      ...timeline.entries[2],
      item: { ...tool, detail: { ...tool.detail, output: "large-tool-output".repeat(8_000) } },
    };
    const largeHost = {
      ...host,
      fetchAgentTimeline: vi.fn(async () => timeline),
    };
    await mount(width, dark, largeHost);
    await page.getByTestId("session-bundle-conversation-a").click();
    await page.getByTestId("session-bundle-prepare").click();
    await expect
      .element(page.getByTestId("session-bundle-summary"))
      .toHaveTextContent("1 entry omitted because of the per-entry size limit");
    await expect
      .element(page.getByTestId("session-bundle-entry-2"))
      .toHaveTextContent("Entry omitted");
    await expect.element(page.getByTestId("session-bundle-error")).not.toBeInTheDocument();
    expect(fixture.copied).toBe("");
    await capture(`oversized-${width}-review`, "session-bundle-summary");
    await page.getByTestId("session-bundle-export").click();
    await expect.element(page.getByTestId("session-bundle-copied")).toBeVisible();
    const raw = fixture.copied;
    expect(raw).not.toContain("large-tool-output");
    expect(JSON.parse(raw).verification).toEqual([]);
    await page.getByText("Import reference", { exact: true }).click();
    await page.getByTestId("session-bundle-input").fill(raw);
    await page.getByTestId("session-bundle-validate").click();
    await page.getByTestId("session-bundle-import").click();
    await expect
      .element(page.getByTestId("session-bundle-transcript"))
      .toHaveTextContent("Entry omitted");
    await capture(`oversized-${width}-reference`, "session-bundle-transcript");
  });

test("browser export validation shows export recovery and keeps the selected conversation", async () => {
  const timeline = await host.fetchAgentTimeline("a");
  const invalidHost = {
    ...host,
    fetchAgentTimeline: vi.fn(async () => ({
      ...timeline,
      agent: { ...timeline.agent!, title: "x".repeat(1_001) },
    })),
  };
  await mount(390, true, invalidHost);
  await page.getByTestId("session-bundle-conversation-a").click();
  await page.getByTestId("session-bundle-prepare").click();
  await expect
    .element(page.getByTestId("session-bundle-error"))
    .toHaveTextContent("Too large to export");
  await expect.element(page.getByTestId("session-bundle-error")).not.toHaveTextContent("Paste");
  await expect
    .element(page.getByTestId("session-bundle-conversation-a"))
    .toHaveAttribute("aria-checked", "true");
  expect(fixture.copied).toBe("");
  await capture("export-size-error-390", "session-bundle-error");
});

test("browser unavailable host shows a retryable directory failure", async () => {
  await mount(390, true, null);
  await expect
    .element(page.getByTestId("session-bundle-error"))
    .toHaveTextContent("SESSION_BUNDLE_READ_FAILED");
  await expect.element(page.getByText("Conversations not loaded")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await capture("session-bundles-390-dark-directory-error");
});

test("browser choice sections lead and conversation search filters the list", async () => {
  await mount(960, false, host);
  await expect.element(page.getByTestId("session-bundle-conversation-a")).toBeVisible();
  const choiceTop = page
    .getByText("What to share", { exact: true })
    .element()
    .getBoundingClientRect().y;
  const conversationTop = page
    .getByText("Conversation to share", { exact: true })
    .element()
    .getBoundingClientRect().y;
  expect(choiceTop).toBeLessThan(conversationTop);
  await expect.element(page.getByTestId("session-bundle-conversation-search")).toBeVisible();
  await page.getByTestId("session-bundle-conversation-search").fill("login");
  await expect.element(page.getByTestId("session-bundle-conversation-b")).toBeVisible();
  await expect.element(page.getByTestId("session-bundle-conversation-a")).not.toBeInTheDocument();
  await page.getByTestId("session-bundle-conversation-search").fill("no such conversation");
  await expect.element(page.getByTestId("session-bundle-conversation-empty")).toBeVisible();
  await page.getByTestId("session-bundle-conversation-search-clear").click();
  await expect.element(page.getByTestId("session-bundle-conversation-a")).toBeVisible();
  await capture("session-bundles-960-light-conversation-search");
});

for (const [width, dark] of [
  [390, false],
  [1200, true],
] as const)
  test(`browser deferred directory shows inline loading at ${width}-${dark ? "dark" : "light"}`, async () => {
    // Browser fixture: a host whose directory answer is held until the test releases it.
    let release!: (value: unknown) => void;
    const slow = {
      fetchAgents: vi.fn(() => new Promise((done) => (release = done))),
    } as unknown as SessionBundleClient;
    await mount(width, dark, slow);
    await expect
      .element(page.getByTestId("session-bundle-directory-status"))
      .toHaveTextContent("Loading conversations...");
    await expect
      .element(page.getByTestId("session-bundle-refresh"))
      .toHaveAttribute("aria-disabled", "true");
    await expect.element(page.getByText("Choose a conversation to preview")).toBeVisible();
    await capture(`session-bundles-${width}-${dark ? "dark" : "light"}-loading`);
    release({ entries: [{ agent: { id: "a", workspaceId: "w", title: "Loaded later" } }] });
    await expect.element(page.getByTestId("session-bundle-conversation-a")).toBeVisible();
    await expect
      .element(page.getByTestId("session-bundle-directory-status"))
      .not.toBeInTheDocument();
  });

test("browser enlarged interface text (uiBaseFontSize 20) stays reachable at 390", async () => {
  fixture.uiBase = 20;
  await mount(390, false, host);
  const noPageOverflow = () =>
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await expect.element(page.getByTestId("session-bundle-conversation-a")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Close" })).toBeVisible();
  await expect.element(page.getByTestId("session-bundle-prepare")).toBeVisible();
  noPageOverflow();
  await capture("session-bundles-390-light-text20-choose");
  await page.getByTestId("session-bundle-conversation-a").click();
  await page.getByTestId("session-bundle-prepare").click();
  await expect.element(page.getByTestId("session-bundle-summary")).toBeVisible();
  await expect.element(page.getByTestId("session-bundle-review-note")).toBeVisible();
  await expect.element(page.getByTestId("session-bundle-export")).toBeVisible();
  await expect.element(page.getByTestId("session-bundle-select-all")).toBeVisible();
  noPageOverflow();
  await capture("session-bundles-390-light-text20-review", "session-bundle-summary");
  await page.getByTestId("session-bundle-export").click();
  await expect.element(page.getByTestId("session-bundle-copied")).toBeVisible();
  noPageOverflow();
  await capture("session-bundles-390-light-text20-copied", "session-bundle-entry-0");
});

for (const [width, dark, textSize] of [
  [390, true, null],
  [1200, false, null],
  [390, false, 20],
] as const)
  test(`comprehensive summary review and inert import at ${width}-${dark}-${textSize}`, async () => {
    fixture.uiBase = textSize;
    let helperId = "";
    const summarySections = {
      goal: "Fix the login redirect while keeping the original requirement from the start of this conversation.",
      constraints:
        "Keep project and device authorization, existing drafts and the user's selected model.",
      decisions:
        "Retain the session cookie owner. The later correction requires returning to the original page after login.",
      completedWork:
        "Updated src/login.ts and the expired-session handling. No release has been published.",
      verification:
        "The provider reported npm test passed (2 tests). Physical phone acceptance remains unverified.",
      openIssues:
        "Test expired sessions and reconnection on the phone. Review uncommitted changes before release.",
      nextSteps:
        "1. Review the changed files.\n2. Test login on the phone.\n3. Resume implementation with these decisions.",
    };
    const summaryHost = {
      ...host,
      buildAgentForkContext: vi.fn(async () => ({
        agentId: "a",
        itemCount: 451,
        error: null,
        attachment: { text: "Original requirement\nLatest correction" },
      })),
      createAgent: vi.fn(async (request: { agentId: string }) => {
        helperId = request.agentId;
        return { id: helperId, workspaceId: "w" };
      }),
      waitForFinish: vi.fn(async () => ({
        status: "idle",
        error: null,
        final: { id: helperId, workspaceId: "w" },
        lastMessage: JSON.stringify(summarySections),
      })),
      cancelAgent: vi.fn(async () => undefined),
      archiveAgent: vi.fn(async () => undefined),
    } as unknown as SessionBundleClient;
    await mount(width, dark, summaryHost, true);
    await page.getByTestId("session-bundle-conversation-a").click();
    await expect
      .element(page.getByTestId("session-bundle-prepare"))
      .toHaveTextContent("Generate handoff");
    await expect
      .element(page.getByTestId("session-bundle-kind-summary"))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .element(page.getByTestId("session-bundle-kind-transcript"))
      .toHaveTextContent("Transcript reference");
    expectChoiceAlignment();
    await capture(`summary-${width}-${dark}-${textSize}-choose`, "session-bundle-kind-summary");
    await page.getByTestId("session-bundle-prepare").click();
    await expect
      .element(page.getByTestId("session-handoff-content"))
      .toHaveTextContent("Goal and context");
    await expect
      .element(page.getByTestId("session-handoff-content"))
      .toHaveTextContent("Next steps");
    await expect
      .element(page.getByTestId("session-bundle-summary"))
      .toHaveTextContent("all 451 entries");
    await expect
      .element(page.getByTestId("session-bundle-summary"))
      .not.toHaveTextContent("Older entries");
    await expect.element(page.getByTestId("session-bundle-entry-0")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("session-bundle-export")).toBeVisible();
    expect(fixture.copied).toBe("");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await capture(`summary-${width}-${dark}-${textSize}-review`, "session-handoff-content");
    await page.getByTestId("session-bundle-change").click();
    await page.getByTestId("session-bundle-continue").click();
    expect(summaryHost.createAgent).toHaveBeenCalledOnce();
    await page.getByTestId("session-bundle-export").click();
    await expect.element(page.getByTestId("session-bundle-copied")).toBeVisible();
    const raw = fixture.copied;
    expect(JSON.parse(raw).version).toBe(1);
    expect(JSON.parse(raw).transcript[0].kind).toBe("handoff_summary");
    await page.getByText("Import reference", { exact: true }).click();
    await page.getByTestId("session-bundle-input").fill(raw);
    await page.getByTestId("session-bundle-validate").click();
    await expect
      .element(page.getByTestId("session-handoff-content"))
      .toHaveTextContent(summarySections.decisions);
    await page.getByTestId("session-bundle-import").click();
    await expect
      .element(page.getByTestId("session-handoff-content"))
      .toHaveTextContent(summarySections.nextSteps.replace(/\s+/g, " "));
    await capture(`summary-${width}-${dark}-${textSize}-reference`, "session-handoff-content");
    expect(summaryHost.createAgent).toHaveBeenCalledOnce();
    expect(summaryHost.cancelAgent).not.toHaveBeenCalled();
  });

test("summary generation failure offers honest recovery and a reachable transcript alternative", async () => {
  await mount(390, true, host, true);
  await page.getByTestId("session-bundle-conversation-a").click();
  await page.getByTestId("session-bundle-prepare").click();
  await expect
    .element(page.getByTestId("session-bundle-error"))
    .toHaveTextContent("SESSION_BUNDLE_SUMMARY_UNAVAILABLE");
  await expect.element(page.getByTestId("session-bundle-error")).not.toHaveTextContent("Paste");
  expect(fixture.copied).toBe("");
  await page.getByText("Transcript reference", { exact: true }).click();
  await page.getByTestId("session-bundle-prepare").click();
  await expect.element(page.getByTestId("session-bundle-entry-0")).toBeVisible();
});

test("an imported summary retains additional transcript, command and diff details", async () => {
  await mount(390, true, null, true);
  await page.getByText("Import reference", { exact: true }).click();
  const raw = JSON.stringify({
    format: "amble-session-reference",
    version: 1,
    purpose: "human-review-only",
    exportedAt: "2026-10-06T05:00:00Z",
    title: "Mixed reference",
    provider: "codex",
    model: null,
    transcript: [
      { kind: "handoff_summary", timestamp: "t", text: "## Goal and context\n\nRepair login" },
      { kind: "user_message", timestamp: "t", text: "Additional original requirement" },
    ],
    selection: { partial: true, description: "Selected context" },
    verification: [JSON.stringify({ command: "npm test", status: "completed", exitCode: 0 })],
    workingTreeDiff: JSON.stringify([{ path: "src/login.ts" }]),
    redactions: 0,
  });
  await page.getByTestId("session-bundle-input").fill(raw);
  await page.getByTestId("session-bundle-validate").click();
  await page.getByTestId("session-bundle-import").click();
  await expect
    .element(page.getByTestId("session-handoff-content"))
    .toHaveTextContent("Repair login");
  await expect
    .element(page.getByTestId("session-bundle-transcript"))
    .toHaveTextContent("Additional original requirement");
  await expect.element(page.getByText("npm test", { exact: true })).toBeInTheDocument();
  await expect.element(page.getByText("src/login.ts", { exact: true })).toBeInTheDocument();
});
