/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposerIndicatorMode } from "@/hooks/use-settings";

const fixture = vi.hoisted(() => ({ compact: false }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/hooks/pointer-capabilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/pointer-capabilities")>()),
  usePointerCapabilities: () => ({ finePointer: true, touchScreen: false }),
}));
vi.mock("@/usage", () => ({ useHostReportsUsage: () => false }));
vi.mock("@/components/context-window-details", () => ({
  ContextWindowDetails: () => <div>Context details</div>,
}));
// The compact details open in the shared details sheet.
vi.mock("./details-sheet", () => ({
  DetailsSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));
vi.mock("@/components/ui/hover-card", () => ({
  HoverCard: ({ children }: { children: React.ReactNode }) => children,
  HoverCardTrigger: ({ children }: { children: React.ReactNode }) => children,
  HoverCardContent: () => null,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { resolvedLanguage: "en" },
    t: (key: string, values?: { percentage: number }) =>
      key === "contextWindow.accessibility"
        ? `Context window ${values?.percentage}% used`
        : "Context window: No context data",
  }),
}));
vi.mock("react-native-svg", () => ({
  default: ({ width, height, viewBox, children }: React.SVGProps<SVGSVGElement>) => (
    <svg width={width} height={height} viewBox={viewBox}>
      {children}
    </svg>
  ),
  Circle: (props: React.SVGProps<SVGCircleElement>) => <circle {...props} />,
}));

import { ContextWindowMeter, type ContextWindowMeterProps } from "./context-window-meter";

const weeklyUsageFixtures = new Map<
  number | null,
  NonNullable<ContextWindowMeterProps["accountUsage"]>
>([
  [null, { percentage: null, accessibilityLabel: "Weekly account AI usage unavailable" }],
  [0, { percentage: 0, accessibilityLabel: "Weekly account AI usage: 0% used" }],
  [12, { percentage: 12, accessibilityLabel: "Weekly account AI usage: 12% used" }],
]);

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.compact = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(mode: ComposerIndicatorMode, weekly: number | null = 12, context = 25) {
  return render(
    <ContextWindowMeter
      serverId="server"
      agentId="agent"
      maxTokens={100}
      usedTokens={context}
      indicatorMode={mode}
      accountUsage={weeklyUsageFixtures.get(weekly)}
    />,
  );
}

function ringUsedPercent(container: HTMLElement) {
  const progress = container.querySelectorAll("circle")[1];
  if (!progress) return null;
  const circumference = Number(progress.getAttribute("stroke-dasharray"));
  return (1 - Number(progress.getAttribute("stroke-dashoffset")) / circumference) * 100;
}

describe("composer meter readings", () => {
  for (const [mode, text, ring] of [
    ["context-and-usage", "12%", 25],
    ["context", "25%", 25],
    ["usage", "12%", 12],
  ] as const) {
    it(`uses the selected ${mode} readings`, () => {
      const view = mount(mode);
      expect(view.getByTestId("context-window-meter").textContent).toBe(text);
      expect(ringUsedPercent(view.container)).toBeCloseTo(ring);
      if (mode === "context-and-usage") {
        expect(view.getByRole("img").getAttribute("aria-label")).toBe(
          "Context window 25% used. Weekly account AI usage: 12% used",
        );
      }
    });
  }

  it("keeps the context ring when weekly usage is unavailable", () => {
    const view = mount("context-and-usage", null);
    expect(view.getByTestId("context-window-meter").textContent).toBe("—");
    expect(ringUsedPercent(view.container)).toBeCloseTo(25);
  });

  it("keeps missing context neutral while showing real weekly usage", () => {
    const view = render(
      <ContextWindowMeter
        serverId="server"
        agentId="agent"
        maxTokens={null}
        usedTokens={null}
        indicatorMode="context-and-usage"
        accountUsage={weeklyUsageFixtures.get(12)}
      />,
    );
    expect(view.getByTestId("context-window-meter").textContent).toBe("12%");
    expect(ringUsedPercent(view.container)).toBeNull();
    expect(view.getByRole("img").getAttribute("aria-label")).toContain("No context data");
  });

  it("shows a genuine zero instead of an unavailable value", () => {
    const view = mount("context-and-usage", 0, 0);
    expect(view.getByTestId("context-window-meter").textContent).toBe("0%");
    expect(ringUsedPercent(view.container)).toBeCloseTo(0);
  });

  it.each(["context-and-usage", "context", "usage"] as const)(
    "opens compact details when tracking %s",
    (mode) => {
      fixture.compact = true;
      const view = mount(mode, 12);
      fireEvent.click(view.getByTestId("context-window-meter"));
      expect(view.getByRole("dialog").textContent).toBe("Context details");
    },
  );
});
