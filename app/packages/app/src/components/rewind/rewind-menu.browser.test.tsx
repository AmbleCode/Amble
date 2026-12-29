import React, { act, createElement, type ComponentProps, type ElementType } from "react";
import { flushSync } from "react-dom";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { AgentCapabilityFlags } from "@getpaseo/protocol/agent-types";
import { i18n } from "@/i18n/i18next";
import { RewindMenu } from "./rewind-menu";
import { WorkspaceConversationProvider } from "@/features/agent-session/agent-app-actions/workspace";
import { workflowNavigationRegistry } from "@/features/agent-session/agent-workflow-navigation";

const fixture = vi.hoisted(() => ({ theme: "light", compact: false }));
vi.mock("@getpaseo/highlight", () => ({
  darkHighlightColors: {},
  lightHighlightColors: {},
  highlightCode: () => [],
  isLanguageSupported: () => false,
}));

// The trigger's height is measured, so its glyph needs a drawn box; the shared icon stub is an empty span.
vi.mock("lucide-react-native/icons/undo-2", async () => ({
  default: (await import("lucide-react")).Undo2,
}));

// Replace native style registration, retaining shipped palettes, geometry, menus and labels.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return fixture.compact ? record.xs : record.md;
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: fixture.compact ? "xs" : "md" } }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive((typeof styles === "function" ? styles(current()) : styles)[key]),
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
vi.mock("react-native-svg", () => ({
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Rect: (props: Record<string, unknown>) => createElement("rect", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
}));

const allCapabilities: AgentCapabilityFlags = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: true,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
  supportsRewindConversation: true,
  supportsRewindFiles: true,
  supportsRewindBoth: true,
};
const draftText = "Keep this unfinished request and the chosen project.";
const noOperation = () => undefined;
const REVIEW_TARGET = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
const workflowIsCurrent = () => true;

function undoWorkflowTargets(scope: typeof REVIEW_TARGET) {
  return workflowNavigationRegistry.list(scope).filter((target) => target.kind === "undo");
}
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  fixture.theme = "light";
  fixture.compact = false;
  await i18n.changeLanguage("en");
  await page.viewport(1100, 800);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const fixturePreview = async () => ({
  reviewToken: "fixture-review",
  files: [
    {
      path: "file.txt",
      current: "AGENT\n",
      target: "BASE\n",
      revision: "fixture-revision",
    },
  ],
  insertions: 1,
  deletions: 1,
});

function renderMenu(props: Partial<ComponentProps<typeof RewindMenu>> = {}) {
  Object.assign(container.style, {
    boxSizing: "border-box",
    width: "100%",
    minHeight: "800px",
    padding: "24px",
    background: fixture.theme === "dark" ? "#18181b" : "#ffffff",
  });
  flushSync(() =>
    root.render(
      <WorkspaceConversationProvider target={REVIEW_TARGET} active>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <textarea aria-label="Unfinished request" defaultValue={draftText} />
        <RewindMenu
          capabilities={allCapabilities}
          rewoundText="The original message"
          onRewind={noOperation}
          onPreview={fixturePreview}
          {...props}
        />
      </WorkspaceConversationProvider>,
    ),
  );
}

async function openMenu() {
  await page.getByTestId("rewind-menu-trigger").click();
  const menu = page.getByTestId("rewind-menu-content");
  await expect.element(menu).toBeVisible();
  await expect
    .poll(() => {
      const bounds = menu.element().getBoundingClientRect();
      return (
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.right <= window.innerWidth &&
        bounds.bottom <= window.innerHeight
      );
    })
    .toBe(true);
  return menu;
}

describe("Undo and restore review in Chromium", () => {
  it("opens exact message Undo choices through the agent contributor without previewing or restoring", async () => {
    const rewind = vi.fn();
    const preview = vi.fn(fixturePreview);
    const scope = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
    renderMenu({
      workflowIdentity: { serverId: "host", agentId: "agent", messageId: "message-one" },
      onRewind: rewind,
      onPreview: preview,
    });
    await expect.poll(() => undoWorkflowTargets(scope).length).toBe(1);
    const target = undoWorkflowTargets(scope)[0]!;
    expect(workflowNavigationRegistry.list({ ...scope, agentId: "other" })).toEqual([]);
    await act(async () => {
      expect(await workflowNavigationRegistry.open(scope, target.targetId, workflowIsCurrent)).toBe(
        "undo",
      );
    });
    await expect.element(page.getByTestId("rewind-menu-content")).toBeVisible();
    await expect.element(page.getByTestId("rewind-menu-both")).toBeVisible();
    expect(rewind).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    expect(
      (page.getByRole("textbox", { name: "Unfinished request" }).element() as HTMLTextAreaElement)
        .value,
    ).toBe(draftText);
    renderMenu({
      workflowIdentity: { serverId: "host", agentId: "agent", messageId: "message-two" },
      onRewind: rewind,
      onPreview: preview,
    });
    expect(
      await workflowNavigationRegistry.open(scope, target.targetId, workflowIsCurrent),
    ).toBeNull();
    expect(rewind).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
  });
  for (const theme of ["light", "dark"]) {
    for (const { width, minimumTriggerHeight } of [
      { width: 390, minimumTriggerHeight: 44 },
      { width: 1100, minimumTriggerHeight: 24 },
    ]) {
      it(`explains actual Undo scope in ${theme} at ${width}px before any operation`, async () => {
        fixture.theme = theme;
        fixture.compact = width === 390;
        await page.viewport(width, 800);
        const rewind = vi.fn();
        renderMenu({ onRewind: rewind });
        const trigger = page.getByTestId("rewind-menu-trigger");
        await expect.element(trigger).toBeVisible();
        // The viewport width reaches the compact layout through a resize event, a frame after the
        // viewport call returns.
        await vi.waitFor(() => {
          expect(trigger.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(
            minimumTriggerHeight,
          );
        });
        expect(trigger.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
        const menu = await openMenu();
        await expect
          .element(page.getByText("This action cannot be undone", { exact: true }))
          .toBeVisible();
        await expect
          .element(
            page.getByText(
              "Only edits saved by this agent can be restored. Commands and other edits may remain.",
              { exact: true },
            ),
          )
          .toBeVisible();
        for (const description of [
          "Return to this message. Current files stay as they are.",
          "Restore tracked file edits to this point. The chat stays as it is.",
          "Return to this message and restore tracked file edits.",
        ]) {
          const text = page.getByText(description, { exact: true });
          await expect.element(text).toBeVisible();
          expect(text.element().scrollHeight).toBeLessThanOrEqual(text.element().clientHeight + 1);
        }
        expect(menu.element().querySelectorAll('[role="menuitem"]')).toHaveLength(3);
        expect(rewind).not.toHaveBeenCalled();
        await expect
          .element(page.getByRole("textbox", { name: "Unfinished request" }))
          .toHaveValue(draftText);
        await page.screenshot({ path: `.vitest-screenshots/undo-scope-${theme}-${width}.png` });
      });
    }
  }

  it("shows only a provider's available Undo choices and sends the explicit selection", async () => {
    const rewind = vi.fn();
    renderMenu({
      capabilities: { ...allCapabilities, supportsRewindFiles: false, supportsRewindBoth: false },
      onRewind: rewind,
    });
    const menu = await openMenu();
    expect(menu.element().querySelectorAll('[role="menuitem"]')).toHaveLength(1);
    expect(menu.element().textContent).not.toContain("Only edits saved by this agent");
    expect(rewind).not.toHaveBeenCalled();
    await page.getByTestId("rewind-menu-conversation").click();
    expect(rewind).not.toHaveBeenCalled();
    await expect
      .element(page.getByTestId("rewind-coverage-review"))
      .toHaveTextContent("Current project files stay as they are");
    await page.getByTestId("rewind-confirm").click();
    expect(rewind).toHaveBeenCalledExactlyOnceWith({
      mode: "conversation",
      rewoundText: "The original message",
    });
    await expect.element(page.getByTestId("rewind-menu-content")).not.toBeInTheDocument();
  });

  it("omits Undo when the provider has no supported restoration capability", () => {
    const rewind = vi.fn();
    renderMenu({
      capabilities: {
        ...allCapabilities,
        supportsRewindConversation: false,
        supportsRewindFiles: false,
        supportsRewindBoth: false,
      },
      onRewind: rewind,
    });
    expect(container.querySelector('[data-testid="rewind-menu-trigger"]')).toBeNull();
    expect(rewind).not.toHaveBeenCalled();
  });

  it("blocks duplicate restoration and other choices while the chosen operation is pending", async () => {
    let complete!: () => void;
    const rewind = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    renderMenu({ onRewind: rewind });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    expect(rewind).not.toHaveBeenCalled();
    await page.getByTestId("rewind-confirm").click();
    await expect.element(page.getByTestId("rewind-confirm")).toBeDisabled();
    await expect.element(page.getByTestId("rewind-back")).toBeDisabled();
    await expect.element(page.getByTestId("rewind-menu-trigger")).toBeDisabled();
    act(() => {
      (page.getByTestId("rewind-confirm").element() as HTMLElement).click();
      (page.getByTestId("rewind-back").element() as HTMLElement).click();
    });
    expect(rewind).toHaveBeenCalledExactlyOnceWith({
      mode: "files",
      rewoundText: "The original message",
      reviewToken: "fixture-review",
    });
    await act(async () => complete());
    await expect.element(page.getByTestId("rewind-menu-content")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("rewind-menu-trigger")).not.toBeDisabled();
  });

  it("keeps both reviewed versions after failure and requires a new review before retry", async () => {
    const rewind = vi
      .fn()
      .mockRejectedValueOnce(new Error("Owner presents recovery"))
      .mockResolvedValue(undefined);
    renderMenu({ onRewind: rewind });
    await openMenu();
    await page.getByTestId("rewind-menu-both").click();
    await page.getByTestId("rewind-confirm").click();
    await expect.element(page.getByTestId("rewind-confirm")).toBeDisabled();
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("AGENT");
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("BASE");
    await expect
      .element(page.getByTestId("rewind-file-preview"))
      .toHaveTextContent("earlier review");
    await page.getByTestId("rewind-back").click();
    await expect.element(page.getByTestId("rewind-menu-conversation")).toBeVisible();
    await page.getByTestId("rewind-menu-conversation").click();
    await page.getByTestId("rewind-confirm").click();
    expect(rewind.mock.calls).toEqual([
      [{ mode: "both", rewoundText: "The original message", reviewToken: "fixture-review" }],
      [{ mode: "conversation", rewoundText: "The original message" }],
    ]);
  });

  it("reviews file coverage at compact width and Back preserves the draft without restoring", async () => {
    fixture.compact = true;
    fixture.theme = "dark";
    await page.viewport(390, 844);
    const rewind = vi.fn();
    renderMenu({ onRewind: rewind, onAlternative: vi.fn() });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    const review = page.getByTestId("rewind-coverage-review");
    await expect.element(review).toHaveTextContent("Newer or unrecognized edits refuse");
    expect(review.element().getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await page.screenshot({
      path: "../../../.vitest-screenshots/rewind/checkpoint-review-dark-390.png",
    });
    await page.getByTestId("rewind-back").click();
    await expect.element(page.getByTestId("rewind-menu-files")).toBeVisible();
    expect(rewind).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("textbox", { name: "Unfinished request" }))
      .toHaveValue(draftText);
  });

  it("requires a fresh choice if the selected restoration target changes", async () => {
    const rewind = vi.fn();
    renderMenu({ onRewind: rewind });
    await openMenu();
    await page.getByTestId("rewind-menu-both").click();
    renderMenu({ onRewind: rewind, rewoundText: "Another message" });
    await expect.element(page.getByTestId("rewind-confirm")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("rewind-menu-both")).toBeVisible();
    expect(rewind).not.toHaveBeenCalled();
  });

  it("does not reuse a review for another message with identical text", async () => {
    const rewind = vi.fn();
    renderMenu({ onRewind: rewind, targetKey: "host-a:agent-a:message-a" });
    await openMenu();
    await page.getByTestId("rewind-menu-both").click();
    renderMenu({ onRewind: rewind, targetKey: "host-b:agent-b:message-b" });
    await expect.element(page.getByTestId("rewind-confirm")).not.toBeInTheDocument();
    expect(rewind).not.toHaveBeenCalled();
  });

  it("file review exposes actual diff and reachable safe alternatives without restoring", async () => {
    const rewind = vi.fn();
    const alternative = vi.fn();
    renderMenu({ onRewind: rewind, onAlternative: alternative });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("file.txt");
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("AGENT");
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("BASE");
    await page.getByTestId("rewind-alternative-worktree").click();
    expect(alternative).toHaveBeenCalledExactlyOnceWith("workspace");
    expect(rewind).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("textbox", { name: "Unfinished request" }))
      .toHaveValue(draftText);
  });
  it("unsupported or denied file preview cannot restore and keeps Back available", async () => {
    const rewind = vi.fn();
    renderMenu({
      onRewind: rewind,
      onPreview: async () => {
        throw new Error("REWIND_ACCESS_DENIED");
      },
    });
    await openMenu();
    await page.getByTestId("rewind-menu-both").click();
    await expect.element(page.getByTestId("rewind-confirm")).toBeDisabled();
    await expect
      .element(page.getByTestId("rewind-file-preview"))
      .toHaveTextContent("Amble cannot check the files for this chat.");
    await expect.element(page.getByTestId("rewind-file-preview")).not.toHaveTextContent("REWIND_");
    // A computer that cannot run the provider's rewind does not offer it.
    await expect.element(page.getByTestId("rewind-provider-choose")).not.toBeInTheDocument();
    await page.getByTestId("rewind-back").click();
    await page.getByTestId("rewind-menu-conversation").click();
    await page.getByTestId("rewind-confirm").click();
    expect(rewind).toHaveBeenCalledExactlyOnceWith({
      mode: "conversation",
      rewoundText: "The original message",
    });
  });
  const refusedPreview = async (): Promise<never> => {
    throw new Error("REWIND_PREVIEW_UNAVAILABLE: Files were changed. Nothing was restored.");
  };

  it("explains a refusal and uses the provider's rewind only after two deliberate presses", async () => {
    const rewind = vi.fn();
    renderMenu({ onRewind: rewind, onPreview: refusedPreview, providerRestore: true });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    await expect
      .element(page.getByTestId("rewind-file-preview"))
      .toHaveTextContent("Files were changed. Nothing was restored.");
    await expect.element(page.getByTestId("rewind-confirm")).toBeDisabled();
    expect(rewind).not.toHaveBeenCalled();
    await page.getByTestId("rewind-provider-choose").click();
    await expect
      .element(page.getByTestId("rewind-provider-warning"))
      .toHaveTextContent("overwrite or delete edits you made later");
    expect(rewind).not.toHaveBeenCalled();
    await page.getByTestId("rewind-provider-confirm").click();
    expect(rewind).toHaveBeenCalledExactlyOnceWith({
      mode: "files",
      rewoundText: "The original message",
      providerRestore: true,
    });
    await expect.element(page.getByTestId("rewind-menu-content")).not.toBeInTheDocument();
  });

  it("restores nothing when the provider rewind is cancelled", async () => {
    const rewind = vi.fn();
    renderMenu({ onRewind: rewind, onPreview: refusedPreview, providerRestore: true });
    await openMenu();
    await page.getByTestId("rewind-menu-both").click();
    await page.getByTestId("rewind-provider-choose").click();
    await page.getByTestId("rewind-provider-cancel").click();
    await expect.element(page.getByTestId("rewind-provider-warning")).not.toBeInTheDocument();
    await page.getByTestId("rewind-back").click();
    await expect.element(page.getByTestId("rewind-menu-both")).toBeVisible();
    expect(rewind).not.toHaveBeenCalled();
  });

  it("does not offer the provider rewind beside a review that succeeded", async () => {
    renderMenu({ providerRestore: true });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    await expect.element(page.getByTestId("rewind-file-preview")).toHaveTextContent("file.txt");
    await expect.element(page.getByTestId("rewind-provider-choose")).not.toBeInTheDocument();
  });

  it("late preview response cannot populate another target", async () => {
    let finish!: (value: import("@getpaseo/protocol/messages").AgentRewindPreview) => void;
    const rewind = vi.fn();
    const onPreview = () =>
      new Promise<import("@getpaseo/protocol/messages").AgentRewindPreview>((resolve) => {
        finish = resolve;
      });
    renderMenu({ onRewind: rewind, onPreview, targetKey: "old" });
    await openMenu();
    await page.getByTestId("rewind-menu-files").click();
    renderMenu({ onRewind: rewind, targetKey: "new" });
    await act(async () => finish({ reviewToken: "old-token", files: [] }));
    await expect.element(page.getByTestId("rewind-confirm")).not.toBeInTheDocument();
    expect(rewind).not.toHaveBeenCalled();
  });
});
