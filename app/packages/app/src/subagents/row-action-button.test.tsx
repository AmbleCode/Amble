/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { SubagentActionButton, type SubagentActionIcon } from "./row-action-button";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const captured = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
}));

vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/constants/platform", () => ({ isWeb: false, isNative: true }));
// The real button needs a tooltip provider and the theme; this fixture only exposes what the
// subagent row hands it: its handlers and the glyph it draws.
vi.mock("@/components/ui/pane-content-toolbar", () => ({
  ToolbarButton: (props: Record<string, unknown> & { children: React.ReactNode }) => {
    captured.props = props;
    return props.children;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  captured.props = null;
});

function mount(icon: SubagentActionIcon, visible = true) {
  act(() =>
    root.render(
      <SubagentActionButton
        accessibilityLabel={`${icon} child`}
        testID={`action-${icon}`}
        tooltipLabel={icon}
        icon={icon}
        visible={visible}
        onPress={vi.fn()}
      />,
    ),
  );
}

function call(name: string, event?: unknown) {
  const handler = captured.props?.[name] as ((event?: unknown) => void) | undefined;
  act(() => handler?.(event));
}

/** The color the glyph resolves to in a theme, through the same mapping the app applies. */
function glyphColor(theme: Theme) {
  const children = captured.props?.children as React.ReactElement<{
    uniProps: (theme: Theme) => { color: string };
  }>;
  return children.props.uniProps(theme).color;
}

describe.each(["archive", "close", "detach"] as const)("%s button on a subagent row", (icon) => {
  it("raises its glyph from muted to foreground in both themes while hovered", () => {
    mount(icon);
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foregroundMuted);
    expect(glyphColor(lightTheme)).toBe(lightTheme.colors.foregroundMuted);
    call("onHoverIn");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foreground);
    expect(glyphColor(lightTheme)).toBe(lightTheme.colors.foreground);
    call("onHoverOut");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foregroundMuted);
  });

  it("does the same while pressed and while keyboard focus is on it", () => {
    mount(icon);
    call("onPressIn");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foreground);
    call("onPressOut");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foregroundMuted);
    call("onFocus", { target: {} });
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foreground);
    call("onBlur");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foregroundMuted);
  });

  it("stays muted and disabled while the row cannot be acted on", () => {
    mount(icon, false);
    expect(captured.props?.disabled).toBe(true);
    call("onHoverIn");
    expect(glyphColor(darkTheme)).toBe(darkTheme.colors.foregroundMuted);
  });

  it("keeps its accessible name, test id and press handler on the shared toolbar button", () => {
    mount(icon);
    expect(captured.props).toMatchObject({
      label: `${icon} child`,
      testID: `action-${icon}`,
      tooltipSide: "top",
    });
  });
});
