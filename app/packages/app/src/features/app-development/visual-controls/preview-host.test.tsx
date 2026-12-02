/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VisualControlsSheet } from "./preview-host";
import { createInertPreviewTransport } from "./preview-inert";
import { createPreviewTransport } from "./preview.web";
import { DEFAULT_VISUAL_TOKENS } from "./theme-tokens";
import { surfaceTarget } from "./types";

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    testID,
    children,
  }: React.PropsWithChildren<{ visible: boolean; testID?: string }>) =>
    visible ? <div data-testid={testID}>{children}</div> : null,
}));

vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  SettingsRow: ({ label, children }: React.PropsWithChildren<{ label: string }>) => (
    <div>
      <span>{label}</span>
      {children}
    </div>
  ),
  SettingsSwitch: () => null,
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    disabled,
    onPress,
    children,
  }: React.PropsWithChildren<{ disabled?: boolean; onPress?: () => void }>) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    options,
    onValueChange,
  }: {
    options: { value: string; label: string }[];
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

const target = surfaceTarget("browser", "Browser preview");

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

function mountSurfaceElement(): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute("data-visual-surface", "browser");
  document.body.appendChild(element);
  return element;
}

describe("VisualControlsSheet", () => {
  it("renders the visual-controls panel only while visible", () => {
    const { rerender } = render(
      <VisualControlsSheet
        visible={false}
        title="Visual controls"
        onClose={() => {}}
        target={target}
        tokens={DEFAULT_VISUAL_TOKENS}
        transport={createInertPreviewTransport("Inert")}
      />,
    );
    expect(screen.queryByText("Padding")).toBeNull();

    rerender(
      <VisualControlsSheet
        visible
        title="Visual controls"
        onClose={() => {}}
        target={target}
        tokens={DEFAULT_VISUAL_TOKENS}
        transport={createInertPreviewTransport("Inert")}
        testID="browser-visual-controls"
      />,
    );
    expect(screen.getByText("Padding")).toBeTruthy();
    expect(screen.getByTestId("browser-visual-controls")).toBeTruthy();
  });

  it("live-previews a control on the target through the feature transport and reverts on close", () => {
    const element = mountSurfaceElement();
    const { unmount } = render(
      <VisualControlsSheet
        visible
        title="Visual controls"
        onClose={() => {}}
        target={target}
        tokens={DEFAULT_VISUAL_TOKENS}
        transport={createPreviewTransport()}
      />,
    );

    fireEvent.click(screen.getByText("16"));

    expect(element.style.getPropertyValue("padding")).toBe("16px");
    expect(screen.getAllByText(/padding: 16px/).length).toBeGreaterThan(0);

    unmount();
    expect(element.style.getPropertyValue("padding")).toBe("");
  });

  it("degrades to the transport's explicit message when it cannot live-edit", () => {
    render(
      <VisualControlsSheet
        visible
        title="Visual controls"
        onClose={() => {}}
        target={target}
        tokens={DEFAULT_VISUAL_TOKENS}
        transport={createInertPreviewTransport("Live preview is unavailable for this surface.")}
      />,
    );
    expect(screen.getByText("Live preview is unavailable for this surface.")).toBeTruthy();
  });
});
