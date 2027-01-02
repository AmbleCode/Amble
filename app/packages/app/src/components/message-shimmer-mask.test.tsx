/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpandableBadge } from "./message";

const compactState = vi.hoisted(() => ({ compact: true }));

// The unit project resolves the web shimmer by extension; this suite covers the native mask.
vi.mock(
  "@/components/label-shimmer",
  async () => await vi.importActual("@/components/label-shimmer/index.tsx"),
);

// The native branch of the shimmer is what regressed, so the platform has to read as native
// before `message.tsx` is imported.
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isWeb: false,
  isNative: true,
  supportsMaskedEffects: true,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => compactState.compact,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(), getStringAsync: vi.fn() }));
vi.mock("@/components/attachment-lightbox", () => ({ AttachmentLightbox: () => null }));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  useSentUploadViewer: () => ({ open: () => {}, sheet: null }),
}));
vi.mock("./tool-call-sheet", () => ({ useToolCallSheet: () => ({}) }));
vi.mock("./tool-call-details", () => ({
  ToolCallDetailsContent: () => {
    throw new Error("Tool details are outside the shimmer fixture");
  },
}));
vi.mock("./plan-card", () => ({ PlanCard: () => null }));
vi.mock("@/components/markdown/assistant-block", () => ({ AssistantMarkdownBlock: () => null }));
vi.mock("@/components/markdown/renderer", () => ({ MarkdownRenderer: () => null }));
vi.mock("@/components/markdown/fence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/markdown/fence")>()),
  MarkdownFenceBlock: () => null,
}));
// This fixture renders the real badge and mask, without mounting message Markdown.
vi.mock("@/components/markdown-text", () => ({
  MarkdownParagraphView: () => {
    throw new Error("Markdown paragraphs are outside the shimmer fixture");
  },
  MarkdownTextSpan: () => {
    throw new Error("Markdown spans are outside the shimmer fixture");
  },
}));
vi.mock("@/components/highlighted-code-block", () => ({ HighlightedCodeBlock: () => null }));
vi.mock("@/components/rewind/use-rewind-agent-mutation", () => ({
  useRewindAgentMutation: () => ({ rewindAgent: vi.fn(), isPending: false }),
}));
vi.mock("@/components/rewind/rewind-menu", () => ({ RewindMenu: () => null }));
vi.mock("@/utils/rich-clipboard", () => ({ writeMarkdownToRichClipboard: vi.fn() }));
vi.mock("@/utils/rich-clipboard-default-environment", () => ({
  getDefaultMarkdownClipboardEnvironment: () => ({}),
}));
// The mask is the whole point of the native path, so the double has to keep it.
vi.mock("@react-native-masked-view/masked-view", () => ({
  default: ({
    children,
    maskElement,
  }: {
    children?: React.ReactNode;
    maskElement?: React.ReactNode;
  }) => (
    <div data-testid="shimmer-mask-host">
      {maskElement}
      {children}
    </div>
  ),
}));
vi.mock("react-native-reanimated", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-reanimated")>()),
  useReducedMotion: () => false,
}));
vi.mock("@/components/indicator-motion", () => ({ useIndicatorMotion: () => "moving" }));
vi.mock("@/components/indicator-motion/clock", async () => {
  const { Animated } = await import("react-native");
  const value = new Animated.Value(0);
  return {
    sharedIndicatorClock: { cycle: () => value },
    useRunningClock: () => undefined,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof lightTheme) => object)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof lightTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
  };
});

const ROW = { width: 320, height: 48 };

/**
 * jsdom does no layout, and the native shimmer stays unmounted until the real row reports a size.
 * react-native-web parks every `onLayout` on the host node as `__reactLayoutHandler`, so the row's
 * own measurement callback is invoked through that.
 */
function measureLabelRow(container: HTMLElement): HTMLElement {
  let row: HTMLElement | null = null;
  for (const node of Array.from(container.querySelectorAll("*"))) {
    const handler = (node as unknown as Record<string, unknown>).__reactLayoutHandler;
    if (typeof handler !== "function") continue;
    act(() => {
      (handler as (event: unknown) => void)({
        nativeEvent: { layout: { x: 0, y: 0, ...ROW } },
      });
    });
    const element = node as HTMLElement;
    if (!row && element.style.flexDirection) row = element;
  }
  if (!row) {
    throw new Error("the label row never asked to be measured");
  }
  return row;
}

function renderLoadingBadge(compact: boolean) {
  compactState.compact = compact;
  const { container, unmount } = render(
    <ExpandableBadge
      label="Read"
      secondaryLabel="src/features/app-development/app-preview/browser-bridge.ts"
      isExpanded={false}
      isLoading
    />,
  );
  const row = measureLabelRow(container);
  const maskHost = container.querySelector('[data-testid="shimmer-mask-host"]');
  if (!maskHost) {
    throw new Error("the native shimmer was never mounted");
  }
  return { container, row, mask: maskHost.firstElementChild as HTMLElement, unmount };
}

function styleOf(node: HTMLElement, property: string): string {
  return node.style.getPropertyValue(property);
}

afterEach(cleanup);

describe("native tool-call shimmer mask", () => {
  it("stacks the mask the way a compact label row stacks", () => {
    const { row, mask, unmount } = renderLoadingBadge(true);

    // A phone stacks the label and the summary. A mask that keeps them side by side reveals the
    // band over empty row, which is the misalignment.
    expect(styleOf(row, "flex-direction")).toBe("column");
    expect(styleOf(mask, "flex-direction")).toBe(styleOf(row, "flex-direction"));
    expect(styleOf(mask, "align-items")).toBe(styleOf(row, "align-items"));

    unmount();
  });

  it("keeps the mask beside the row on a wide layout", () => {
    const { row, mask, unmount } = renderLoadingBadge(false);

    expect(styleOf(row, "flex-direction")).toBe("row");
    expect(styleOf(mask, "flex-direction")).toBe(styleOf(row, "flex-direction"));
    expect(styleOf(mask, "align-items")).toBe(styleOf(row, "align-items"));

    unmount();
  });

  it("drops the summary's row margin in the compact mask", () => {
    const wide = renderLoadingBadge(false);
    const wideSummary = wide.mask.querySelectorAll("*")[1] as HTMLElement;
    const wideMargin = wideSummary.style.getPropertyValue("margin-left");
    wide.unmount();

    const compact = renderLoadingBadge(true);
    const compactSummary = compact.mask.querySelectorAll("*")[1] as HTMLElement;
    const compactMargin = compactSummary.style.getPropertyValue("margin-left");
    compact.unmount();

    // The real row drops the margin when it stacks; the mask has to drop it too or the band sits a
    // margin to the right of the words it is meant to be on.
    expect(wideMargin).not.toBe("");
    expect(compactMargin).toBe("0px");
  });
});
