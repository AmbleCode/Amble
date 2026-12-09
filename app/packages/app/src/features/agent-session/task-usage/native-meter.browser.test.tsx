import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
const fixture = vi.hoisted(() => ({ refresh: vi.fn(), warning: vi.fn() }));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isNative: true,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => window.innerWidth < 600,
}));
vi.mock("@/usage", () => ({ useHostReportsUsage: () => true }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/tooltip", () => {
  throw new Error("Native interactive details must not use an inert tooltip");
});
vi.mock("@/components/ui/hover-card", () => ({
  HoverCard: () => {
    throw new Error("Native must open sheet");
  },
  HoverCardTrigger: () => null,
  HoverCardContent: () => null,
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
      <div role="dialog" aria-label="Native context sheet">
        <button type="button" onClick={onClose}>
          Close
        </button>
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/context-window-details", () => ({
  ContextWindowDetails: ({
    serverId,
    agentId,
    context,
    refreshable,
  }: {
    serverId: string;
    agentId: string;
    context: { usedTokens: number };
    refreshable: boolean;
  }) => (
    <div>
      <span>
        {serverId}/{agentId} context {context.usedTokens}
      </span>
      <button type="button" disabled={!refreshable} onClick={fixture.refresh}>
        Account refresh
      </button>
      <button type="button" onClick={fixture.warning}>
        Local warning editor
      </button>
    </div>
  ),
}));
import { ContextWindowMeter } from "@/components/context-window-meter";
for (const width of [1000, 360])
  it(`native width ${width} opens reachable account/context/warning sheet`, async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.refresh.mockClear();
    fixture.warning.mockClear();
    await page.viewport(width, 900);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ContextWindowMeter
            serverId="selected-host"
            agentId="selected-agent"
            maxTokens={200}
            usedTokens={50}
          />,
        ),
      );
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      await page.getByRole("button", { name: "contextWindow.accessibility" }).click();
      await expect
        .element(page.getByRole("dialog", { name: "Native context sheet" }))
        .toBeVisible();
      expect(container.textContent).toContain("selected-host/selected-agent context 50");
      await page.getByRole("button", { name: "Account refresh" }).click();
      await page.getByRole("button", { name: "Local warning editor" }).click();
      expect(fixture.refresh).toHaveBeenCalledOnce();
      expect(fixture.warning).toHaveBeenCalledOnce();
      await page.getByRole("button", { name: "Close", exact: true }).click();
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
