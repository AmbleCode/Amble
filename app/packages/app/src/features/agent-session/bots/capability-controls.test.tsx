/** @vitest-environment jsdom */
/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- Test fixtures. */
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { BotsPolicyControls, type BotsPolicyActions } from "./capability-controls";
import { emptyBotsPolicy, emptyDotsData, type DotsData } from "./model";

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./styles", () => ({ useChordsStyles: () => ({}) }));
vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SettingsRow: ({ label, children }: { label: string; children?: ReactNode }) => (
    <div>
      <span>{label}</span>
      {children}
    </div>
  ),
}));
vi.mock("./settings/pane-fields", () => ({
  PaneNote: ({ children }: { children: string }) => <span>{children}</span>,
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: (props: {
    accessibilityLabel: string;
    value: boolean;
    disabled?: boolean;
    onValueChange?(value: boolean): void;
  }) => (
    <input
      type="checkbox"
      aria-label={props.accessibilityLabel}
      checked={props.value}
      disabled={props.disabled}
      onChange={(event) => props.onValueChange?.(event.target.checked)}
    />
  ),
}));

afterEach(cleanup);

function harness(initial: DotsData, policyReady = true) {
  let data = initial;
  const actions: BotsPolicyActions = {
    policyReady,
    change: (update) => {
      data = update(data);
      return true;
    },
  };
  return { actions, read: () => data };
}

const base: DotsData = {
  ...emptyDotsData(),
  dots: [
    { id: "writer", name: "Writer", instructions: "", spaceId: null },
    { id: "editor", name: "Editor", instructions: "", spaceId: null },
  ],
};

describe("capability switches", () => {
  it("are off by default for Bots as a whole, under a Capabilities heading", () => {
    const { actions } = harness(base);
    const view = render(<BotsPolicyControls data={base} actions={actions} />);
    expect(view.getByText("Capabilities")).toBeTruthy();
    for (const label of ["Public research", "Memories", "Connected apps", "Learning proposals"])
      expect((view.getByLabelText(`Bots ${label}`) as HTMLInputElement).checked).toBe(false);
    expect(view.getByText("Defaults for new bots. Each bot can be stricter.")).toBeTruthy();
  });

  it("turns a Bots-wide default on without touching any Bot", () => {
    const { actions, read } = harness(base);
    const view = render(<BotsPolicyControls data={base} actions={actions} />);
    fireEvent.click(view.getByLabelText("Bots Public research"));
    expect(read().policy).toEqual({ ...emptyBotsPolicy(), research: true });
    expect(read().dots).toEqual(base.dots);
  });

  it("changes only the one Bot's own ceiling, never the defaults or another Bot", () => {
    const { actions, read } = harness(base);
    const view = render(<BotsPolicyControls data={base} actions={actions} dot={base.dots[0]} />);
    expect(view.queryByText("Capabilities")).toBeNull();
    expect(
      view.getByText(
        "Applies to this bot's chats in its Spaces. Connected apps start with a new chat. Bots defaults also apply.",
      ),
    ).toBeTruthy();
    fireEvent.click(view.getByLabelText("Specialist Memories"));
    expect(read().dots[0]!.policy).toEqual({ ...emptyBotsPolicy(), memory: true });
    expect(read().dots[1]!.policy).toBeUndefined();
    expect(read().policy).toBeUndefined();
  });

  it("shows a Bot's saved choices", () => {
    const data: DotsData = {
      ...base,
      dots: [{ ...base.dots[0]!, policy: { ...emptyBotsPolicy(), connectedApps: true } }],
    };
    const { actions } = harness(data);
    const view = render(<BotsPolicyControls data={data} actions={actions} dot={data.dots[0]} />);
    expect((view.getByLabelText("Specialist Connected apps") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((view.getByLabelText("Specialist Memories") as HTMLInputElement).checked).toBe(false);
  });

  it("are disabled, keeping saved choices, until the chat handoff is ready", () => {
    const { actions } = harness(base, false);
    const view = render(<BotsPolicyControls data={base} actions={actions} />);
    for (const input of view.getAllByRole("checkbox"))
      expect((input as HTMLInputElement).disabled).toBe(true);
    expect(view.getByText("Not available yet. Choices are kept.")).toBeTruthy();
  });
});
