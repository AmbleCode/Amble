// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { page } from "vitest/browser";
import React, { act, useCallback, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { I18nextProvider } from "react-i18next";
import { SettingsCard } from "@/components/settings";
import { i18n } from "@/i18n/i18next";
import {
  DEFAULT_AGENT_TOOL_GROUPS,
  type AgentToolGroupId,
  type AgentToolGroupsState,
} from "./agent-tools-config";
import { AgentToolsRow } from "./agent-tools-row";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function Harness({
  initialEnabled = true,
  initialGroups = DEFAULT_AGENT_TOOL_GROUPS,
  supportsGroupControls = true,
  supportsAmbleGroupControls = true,
}: {
  initialEnabled?: boolean;
  initialGroups?: AgentToolGroupsState;
  supportsGroupControls?: boolean;
  supportsAmbleGroupControls?: boolean;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [groups, setGroups] = useState<AgentToolGroupsState>(initialGroups);

  const handleGroupChange = useCallback((group: AgentToolGroupId, next: boolean) => {
    setGroups((current) => ({ ...current, [group]: next }));
  }, []);

  return (
    <I18nextProvider i18n={i18n}>
      <SettingsCard>
        <AgentToolsRow
          enabled={enabled}
          groups={groups}
          supportsGroupControls={supportsGroupControls}
          supportsAmbleGroupControls={supportsAmbleGroupControls}
          onEnabledChange={setEnabled}
          onGroupChange={handleGroupChange}
        />
      </SettingsCard>
    </I18nextProvider>
  );
}

function mount(props?: React.ComponentProps<typeof Harness>) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(<Harness {...props} />);
  });
}

function byTestId(testID: string): HTMLElement | null {
  return document.querySelector(`[data-testid="${testID}"]`);
}

function expandButton(): HTMLElement {
  const row = byTestId("host-page-tools-row-toggle");
  const button = row?.querySelector('[role="button"]');
  if (!(button instanceof HTMLElement)) {
    throw new Error("Expected expand button in host-page-tools-row-toggle");
  }
  return button;
}

describe("AgentToolsRow collapsible behavior", () => {
  it("starts collapsed, expands to show all groups, and preserves selections when toggled off and on", () => {
    mount({
      initialEnabled: true,
      initialGroups: {
        ...DEFAULT_AGENT_TOOL_GROUPS,
        orchestration: true,
        schedules: false,
        changeRequests: true,
        browser: true,
      },
    });

    const masterSwitch = byTestId("host-page-tools-master-switch");
    expect(masterSwitch?.getAttribute("aria-checked")).toBe("true");
    expect(byTestId("host-page-tool-group-orchestration")).toBeNull();

    // Expand the row
    act(() => {
      expandButton().click();
    });

    expect(byTestId("host-page-tool-group-orchestration")).not.toBeNull();
    expect(byTestId("host-page-tool-group-schedules")).not.toBeNull();
    expect(byTestId("host-page-tool-group-changeRequests")).not.toBeNull();
    for (const group of ["bots", "publishing", "remoteDesktop", "crossHost", "genui", "amble"]) {
      expect(byTestId(`host-page-tool-group-${group}-switch`)).not.toBeNull();
    }
    expect(document.body.textContent).toContain("Amble tools");
    expect(byTestId("host-page-browser-tools-card")).not.toBeNull();
    expect(document.body.textContent).toContain("Plugin tools follow the main Amble tools switch.");
    expect(document.body.textContent).not.toContain("MCP");

    const botsSwitch = byTestId("host-page-tool-group-bots-switch")!;
    act(() => botsSwitch.click());
    expect(botsSwitch.getAttribute("aria-checked")).toBe("false");
    const browserSwitch = byTestId("host-page-browser-tools-switch")!;
    const schedulesSwitch = byTestId("host-page-tool-group-schedules-switch")!;
    expect(browserSwitch.getAttribute("aria-checked")).toBe("true");
    expect(schedulesSwitch.getAttribute("aria-checked")).toBe("false");
    expect(browserSwitch.getAttribute("aria-disabled")).not.toBe("true");

    // Turn master switch off: stays expanded, disables group switches, preserves selections
    act(() => {
      masterSwitch?.click();
    });

    expect(masterSwitch?.getAttribute("aria-checked")).toBe("false");
    expect(botsSwitch.getAttribute("aria-disabled")).toBe("true");
    expect(browserSwitch.getAttribute("aria-disabled")).toBe("true");
    expect(browserSwitch.getAttribute("aria-checked")).toBe("true");
    expect(schedulesSwitch.getAttribute("aria-disabled")).toBe("true");
    expect(schedulesSwitch.getAttribute("aria-checked")).toBe("false");

    // Turn master switch back on: group switches become interactive again with saved state
    act(() => {
      masterSwitch?.click();
    });

    expect(masterSwitch?.getAttribute("aria-checked")).toBe("true");
    expect(botsSwitch.getAttribute("aria-checked")).toBe("false");
    expect(browserSwitch.getAttribute("aria-disabled")).not.toBe("true");
    expect(browserSwitch.getAttribute("aria-checked")).toBe("true");
  });

  it("shows only Browser and an update hint on older daemons without daemonToolsConfig", () => {
    mount({ supportsGroupControls: false, supportsAmbleGroupControls: false });

    act(() => {
      expandButton().click();
    });

    expect(byTestId("host-page-browser-tools-card")).not.toBeNull();
    expect(byTestId("host-page-tool-group-orchestration")).toBeNull();
    expect(byTestId("host-page-tool-group-schedules")).toBeNull();
    expect(byTestId("host-page-tool-group-changeRequests")).toBeNull();
    expect(document.body.textContent).toContain("Update this host to configure all tool groups");
  });
});

it("keeps the original four controls on a group-aware older host", () => {
  mount({ supportsGroupControls: true, supportsAmbleGroupControls: false });
  act(() => expandButton().click());
  expect(byTestId("host-page-tool-group-orchestration")).not.toBeNull();
  expect(byTestId("host-page-browser-tools-card")).not.toBeNull();
  expect(byTestId("host-page-tool-group-bots")).toBeNull();
});

it.each([
  [1040, 900, "desktop"],
  [390, 1100, "phone"],
] as const)("fits the expanded element at %i by %i (%s)", async (width, height, name) => {
  await page.viewport(width, height);
  mount();
  container!.style.maxWidth = "720px";
  container!.style.padding = "20px";
  container!.style.boxSizing = "border-box";
  act(() => expandButton().click());
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  expect(byTestId("host-page-tool-group-remoteDesktop-switch")?.getAttribute("aria-checked")).toBe(
    "true",
  );
  if (import.meta.env.VITE_AMBLE_TOOLS_SCREENSHOTS === "1") {
    await page.screenshot({
      path: `../../../../../.vitest-screenshots/amble-tools-${name}.png`,
      fullPage: true,
    });
  }
});
