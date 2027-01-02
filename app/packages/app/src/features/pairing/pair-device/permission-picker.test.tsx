/** @vitest-environment jsdom */
import React, { useState } from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { PermissionPicker, presetOf } from "./permission-picker";

function Harness({ start, onSave }: { start: string[]; onSave?: (p: string[]) => void }) {
  const [held, setHeld] = useState(start);
  return (
    <PermissionPicker
      held={held}
      onChange={(next) => {
        setHeld(next);
        onSave?.(next);
      }}
    />
  );
}

describe("PermissionPicker", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(cleanup);

  it("offers watching and controlling the screen as two separate levels", () => {
    const view = render(<Harness start={["daemon.read", "workspace.read"]} />);
    const row = within(view.getByTestId("permission-row-desktopScreen"));
    expect(row.getByText("Can't see or use this computer's screen.")).toBeTruthy();
    fireEvent.click(view.getByTestId("permission-desktopScreen-view"));
    expect(row.getByText("Can watch this computer's screen. Can't click or type.")).toBeTruthy();
    expect(view.queryByTestId("permission-chip-desktopScreen")?.textContent).toContain("View");
    fireEvent.click(view.getByTestId("permission-desktopScreen-control"));
    expect(row.getByText("Can watch the screen and click, type and scroll as you.")).toBeTruthy();
  });

  it("saves view without control when the screen is set to View", () => {
    const onSave = vi.fn();
    const view = render(<Harness start={[]} onSave={onSave} />);
    fireEvent.click(view.getByTestId("permission-desktopScreen-view"));
    const saved = onSave.mock.calls.at(-1)![0] as string[];
    expect(saved).toContain("desktop.use");
    expect(saved).not.toContain("desktop.control");
  });

  it("says what the screen also needs, and brings it along", () => {
    const view = render(<Harness start={[]} />);
    fireEvent.click(view.getByTestId("permission-desktopScreen-view"));
    expect(
      within(view.getByTestId("permission-row-desktopScreen")).getByText(/Also needs/),
    ).toBeTruthy();
    expect(view.getByTestId("permission-chip-settings").textContent).toContain("Change");
  });

  it("warns about powerful levels and not about read-only ones", () => {
    const view = render(<Harness start={["daemon.read", "workspace.read"]} />);
    expect(view.queryByTestId("permission-danger")).toBeNull();
    fireEvent.click(view.getByTestId("permission-workspace-edit"));
    expect(view.getByTestId("permission-danger")).toBeTruthy();
  });

  it("applies a preset and follows edits to Custom", () => {
    const view = render(<Harness start={[]} />);
    expect(
      view.getByText("Nothing yet. Choose at least one thing this device may do."),
    ).toBeTruthy();
    fireEvent.click(view.getByTestId("permission-preset-collaborator"));
    expect(view.getByTestId("permission-chip-workspace").textContent).toContain("View");
    expect(view.getByText("Reads projects, chats and files. Changes nothing.")).toBeTruthy();
    fireEvent.click(view.getByTestId("permission-workspace-manage"));
    expect(view.getByText("Your own mix of the choices below.")).toBeTruthy();
  });

  it("is read-only without onChange", () => {
    const view = render(<PermissionPicker held={["daemon.read", "workspace.read"]} />);
    expect(view.queryByTestId("permission-presets")).toBeNull();
    expect(view.queryByTestId("permission-workspace-levels")).toBeNull();
    expect(within(view.getByTestId("permission-row-workspace")).getByText("View")).toBeTruthy();
  });

  it("shows devices paired under the old names as their own mix", () => {
    // The former Viewer and Collaborator grants keep their permissions.
    expect(presetOf(["daemon.read", "workspace.read"])).toBe("custom");
    expect(presetOf(["daemon.read", "workspace.read", "workspace.write"])).toBe("custom");
  });

  it("names the presets by what they hold", () => {
    expect(presetOf(["workspace.read"])).toBe("collaborator");
    expect(presetOf([...FULL_ACCESS_PERMISSIONS])).toBe("full");
    // A computer that grants less still has a Full access.
    expect(presetOf(["daemon.read", "workspace.read"], ["daemon.read", "workspace.read"])).toBe(
      "full",
    );
  });
});
