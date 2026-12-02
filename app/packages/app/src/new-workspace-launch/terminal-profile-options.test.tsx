/**
 * @vitest-environment jsdom
 */
import { i18n as testI18n } from "@/i18n/i18next";
import React from "react";
import { act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { TerminalProfileOptions } from "@/new-workspace-launch/terminal-profile-options";
import { terminalLaunchTarget } from "@/new-workspace-launch/target";
import type { TerminalProfile } from "@getpaseo/protocol/messages";

void testI18n;

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/terminal-profile-icon", () => ({
  TerminalProfileIcon: () => null,
}));

vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  const named = (name: string) => (props: Record<string, unknown>) =>
    React.createElement("span", { "data-icon": name, "data-size": props.size });
  return {
    ...actual,
    SquareTerminal: named("SquareTerminal"),
    ChevronDown: named("ChevronDown"),
  };
});

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({
    children,
    testID,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    testID?: string;
    accessibilityLabel?: string;
  }) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    leading,
    onSelect,
    testID,
    disabled,
    selected,
  }: {
    children: React.ReactNode;
    leading?: React.ReactNode;
    onSelect?: () => void;
    testID?: string;
    disabled?: boolean;
    selected?: boolean;
  }) => (
    <button
      type="button"
      data-testid={testID}
      data-selected={selected ? "true" : "false"}
      disabled={disabled}
      onClick={onSelect}
    >
      {leading}
      {children}
    </button>
  ),
  DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <div role="separator" />,
}));

const PROFILES: readonly TerminalProfile[] = [
  { id: "claude", name: "Claude Code", command: "claude", args: ["{{{prompt}}}"], icon: "claude" },
  { id: "codex", name: "Codex", command: "codex", args: ["{{{prompt}}}"], icon: "codex" },
];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function renderOptions(target = terminalLaunchTarget("blank"), active = true, disabled = false) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const onSelect = vi.fn();
  const onManage = vi.fn();
  act(() => {
    root?.render(
      <TerminalProfileOptions
        target={target}
        onSelect={onSelect}
        onManage={onManage}
        profiles={PROFILES}
        active={active}
        disabled={disabled}
      />,
    );
  });
  return { onSelect, onManage };
}

function item(id: string): HTMLElement {
  const element = document.querySelector(`[data-testid="new-workspace-launch-option-${id}"]`);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Missing picker item ${id}`);
  }
  return element;
}

describe("terminal profile options", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
  });

  it("shows the default shell plus every profile, and no chat or build entries", () => {
    renderOptions();

    expect(item("blank").textContent).toBe("Terminal");
    expect(item("blank").getAttribute("data-selected")).toBe("true");
    for (const profile of PROFILES) {
      expect(item(profile.id).textContent).toContain(profile.name);
    }
    expect(document.querySelector('[data-testid="new-workspace-launch-option-chat"]')).toBeNull();
    expect(document.querySelector('[data-testid="new-workspace-launch-option-build"]')).toBeNull();
    expect(
      document.querySelector('[data-testid="new-workspace-launch-manage-profiles"]'),
    ).not.toBeNull();
  });

  it("shows the resolved command each profile runs before a prompt is typed", () => {
    renderOptions();

    const codex = item("codex");
    expect(codex.textContent).toContain("codex");
  });

  it("reports the picked profile without changing the target itself", () => {
    const { onSelect } = renderOptions();

    fireEvent.click(item("claude"));

    expect(onSelect).toHaveBeenCalledWith("claude");
  });

  it("marks the active profile as selected", () => {
    renderOptions(terminalLaunchTarget("codex"));

    expect(item("codex").getAttribute("data-selected")).toBe("true");
    expect(item("blank").getAttribute("data-selected")).toBe("false");
  });

  it("keeps terminal choices unchecked while Preview is selected", () => {
    renderOptions(terminalLaunchTarget("codex"), false);
    expect(item("codex").getAttribute("data-selected")).toBe("false");
    expect(item("blank").getAttribute("data-selected")).toBe("false");
  });

  it("blocks profile and management changes while pending", () => {
    const { onSelect, onManage } = renderOptions(terminalLaunchTarget("codex"), true, true);
    fireEvent.click(item("claude"));
    const manage = document.querySelector('[data-testid="new-workspace-launch-manage-profiles"]');
    if (!(manage instanceof HTMLElement)) throw new Error("Missing Manage profiles");
    fireEvent.click(manage);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onManage).not.toHaveBeenCalled();
  });
});
