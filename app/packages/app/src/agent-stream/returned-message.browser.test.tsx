import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { darkTheme, DEFAULT_CONTENT_MAX_WIDTH } from "@/styles/theme";
import { createUserMessage, replaceWithCanonicalStream, type StreamItem } from "@/types/stream";
import { buildAgentStreamRenderModel } from "./model";
import type { StreamRenderInput } from "./strategy";
import { createWebStreamStrategy } from "./strategy-web";

// Find has no selection in this viewport fixture; do not boot host/session routing.
vi.mock("@/agent-stream/chat-find", () => ({ useChatFindSelectedMessageId: () => null }));

const frames = async () => {
  for (let index = 0; index < 6; index++) {
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  }
};
const activityStyle: React.CSSProperties = { padding: 12, minHeight: 60, overflowWrap: "anywhere" };
const promptStyle: React.CSSProperties = {
  ...activityStyle,
  background: darkTheme.colors.surface2,
};
const visibleStyle: React.CSSProperties = { display: "flex", flex: 1, minHeight: 0 };
const hiddenStyle: React.CSSProperties = { ...visibleStyle, display: "none" };

test.each([
  { width: 1000, compact: false },
  { width: 390, compact: true },
])(
  "returning to a conversation retains prompt order at $width px before scrolling",
  async ({ width, compact }) => {
    await page.viewport(width, 700);
    const strategy = createWebStreamStrategy({ isMobileBreakpoint: compact });
    const prompt = createUserMessage({
      clientMessageId: "submitted-prompt",
      text: "Inspect this file and continue working.",
      timestamp: new Date(999999),
    });
    const canonical: StreamItem[] = Array.from({ length: 120 }, (_, index) => ({
      kind: "assistant_message",
      id: `work-${index}`,
      messageId: `work-${index}`,
      text: `Agent activity ${index}: inspecting the project and recording results.`,
      timestamp: new Date(index),
      timelineCursor: { epoch: "epoch", seq: index + 1, anchorSeq: index + 1 },
    }));
    const previous = [...canonical.slice(0, 110), prompt, ...canonical.slice(110)];
    const rootElement = document.createElement("div");
    rootElement.style.cssText = `width:${compact ? 360 : 760}px;max-width:100%;height:620px;display:flex;background:${darkTheme.colors.background};color:${darkTheme.colors.foreground};font:16px/1.5 system-ui`;
    document.body.append(rootElement);
    const root = createRoot(rootElement);
    const renderRow = (item: StreamItem) => (
      <div style={item.kind === "user_message" ? promptStyle : activityStyle}>
        {"text" in item ? item.text : item.id}
        {item.kind === "user_message" ? (
          <input aria-label="Retained message edit" defaultValue="" />
        ) : null}
      </div>
    );
    const shared: Omit<StreamRenderInput, "segments" | "boundary"> = {
      agentId: "agent",
      renderers: {
        renderHistoryMountedRow: renderRow,
        renderHistoryVirtualizedRow: renderRow,
        renderLiveHeadRow: renderRow,
        renderLiveAuxiliary: () => null,
      },
      listEmptyComponent: null,
      viewportRef: React.createRef(),
      routeBottomAnchorRequest: null,
      isAuthoritativeHistoryReady: true,
      onNearBottomChange: () => {},
      onNearHistoryStart: async () => false,
      isLoadingOlderHistory: false,
      hasOlderHistory: false,
      olderHistoryProgressKey: null,
      scrollEnabled: true,
      listStyle: null,
      baseListContentContainerStyle: null,
      forwardListContentContainerStyle: null,
      contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
    };
    const render = async (active: boolean, tail: StreamItem[]) => {
      const model = buildAgentStreamRenderModel({
        tail,
        head: [],
        platform: "web",
        isMobileBreakpoint: compact,
        isTurnActive: true,
        activeTurnStartedAt: new Date(0),
      });
      await act(async () =>
        root.render(
          <div style={active ? visibleStyle : hiddenStyle}>
            <RetainedPanelActivity active={active}>
              {strategy.render({ ...shared, segments: model.segments, boundary: model.boundary })}
            </RetainedPanelActivity>
          </div>,
        ),
      );
      await frames();
    };
    try {
      await render(true, previous);
      const edit = rootElement.querySelector<HTMLInputElement>("input")!;
      expect(edit).not.toBeNull();
      edit.value = "retained edit";
      await render(false, previous);
      const refreshed = replaceWithCanonicalStream({
        canonical,
        previousTail: previous,
        previousHead: [],
        sendingClientMessageIds: [],
        preserveContinuity: true,
        canonicalCoverage: { epoch: "epoch", endSeq: 120 },
      });
      await render(true, refreshed.tail);
      const scroll = rootElement.querySelector<HTMLElement>('[data-testid="agent-chat-scroll"]')!;
      const assertOrder = () => {
        const promptRow = scroll.querySelector<HTMLElement>(
          '[data-history-row-id="submitted-prompt"]',
        )!;
        const laterRow = scroll.querySelector<HTMLElement>('[data-history-row-id="work-110"]')!;
        const latestRow = scroll.querySelector<HTMLElement>('[data-history-row-id="work-119"]')!;
        expect(promptRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          laterRow.getBoundingClientRect().top,
        );
        expect(laterRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          latestRow.getBoundingClientRect().top,
        );
        expect(latestRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          scroll.getBoundingClientRect().bottom,
        );
        expect(rootElement.querySelector("input")).toBe(edit);
        expect(edit.value).toBe("retained edit");
        expect(scroll.querySelectorAll('[data-history-row-id="submitted-prompt"]')).toHaveLength(1);
      };
      assertOrder();
      await page.screenshot({ path: `.vitest-screenshots/returned-prompt-${width}.png` });
      scroll.scrollTop = 0;
      await frames();
      scroll.scrollTop = scroll.scrollHeight;
      await frames();
      assertOrder();
    } finally {
      await act(async () => root.unmount());
      rootElement.remove();
    }
  },
);
