// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  serverId: null as string | null,
  frameMounts: 0,
}));

vi.mock("react-native", () => ({
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  SheetHeaderSubtitle: () => null,
  AdaptiveModalSheet: ({ children }: { children: ReactNode }) => {
    useEffect(() => {
      state.frameMounts += 1;
    }, []);
    return <div>{children}</div>;
  },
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

const { UsageModal } = await import("./usage-modal");

test("a computer connecting keeps the open Usage sheet", () => {
  const close = vi.fn();
  const view = render(<UsageModal visible onClose={close} onDismiss={close} />);
  expect(view.container.textContent).toBe("providerUsage.noHosts");

  state.serverId = "host";
  view.rerender(<UsageModal visible onClose={close} onDismiss={close} />);

  expect(view.container.textContent).toBe("reports");
  expect(state.frameMounts).toBe(1);
});
