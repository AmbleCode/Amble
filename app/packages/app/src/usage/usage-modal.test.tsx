// @vitest-environment jsdom
import { fireEvent, render, within } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  serverId: null as string | null,
  frameMounts: 0,
}));

vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  Platform: { OS: "web", select: (values: Record<string, unknown>) => values.default },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  SheetHeaderSubtitle: () => null,
  AdaptiveModalSheet: ({ children }: { children: ReactNode }) => {
    useEffect(() => {
      state.frameMounts += 1;
    }, []);
    return <div>{children}</div>;
  },
}));
vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    options,
    onValueChange,
  }: {
    options: { value: string; label: string }[];
    value: string | null;
    onValueChange: (value: string) => void;
  }) => (
    <div>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onValueChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/sidebar-nav/model", () => ({ builtinSidebarNavLabelKey: () => "usage" }));
vi.mock("@/components/hosts/host-picker", () => ({ getHostPickerLabel: () => "Computer" }));
vi.mock("./controls", () => ({
  useHostUsageWithControls: () => ({ view: { kind: "loading" }, controls: null }),
}));
vi.mock("./hosts", () => ({
  hasHostChoice: () => false,
  useUsageHostSelection: () => ({ serverId: state.serverId, connectedHosts: [], select: vi.fn() }),
}));
vi.mock("./usage-section", () => ({
  UsageBody: () => <span>reports</span>,
  UsageMessage: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("./usage-history-panel", () => ({
  UsageHistoryPanel: ({ serverId }: { serverId: string }) => <span>history:{serverId}</span>,
}));

const { UsageModal } = await import("./usage-modal");

test("a computer connecting keeps the open Usage sheet", () => {
  state.serverId = null;
  const close = vi.fn();
  const view = render(<UsageModal visible onClose={close} onDismiss={close} />);
  expect(view.container.textContent).toBe("providerUsage.noHosts");

  state.serverId = "host";
  view.rerender(<UsageModal visible onClose={close} onDismiss={close} />);

  expect(view.container.textContent).toContain("reports");
  expect(state.frameMounts).toBe(1);
});

test("switches between Limits and History on the Usage host", () => {
  state.serverId = "host";
  const close = vi.fn();
  const view = render(<UsageModal visible onClose={close} onDismiss={close} />);
  expect(view.container.textContent).toContain("reports");
  expect(view.container.textContent).not.toContain("history:host");

  fireEvent.click(within(view.container).getByText("History"));
  expect(view.container.textContent).toContain("history:host");
  expect(view.container.textContent).not.toContain("reports");

  fireEvent.click(within(view.container).getByText("Limits"));
  expect(view.container.textContent).toContain("reports");
});
