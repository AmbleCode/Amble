/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShellConfirmCard } from "./confirm-card";
import { visibleCommand } from "./visible-command";

// jsdom lays nothing out, so the test reports the sizes a device would.
const scroll = vi.hoisted(() => ({ props: {} as Record<string, (...args: never[]) => void> }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  ScrollView: (props: { children?: ReactNode } & typeof scroll.props) => {
    scroll.props = props;
    return <div>{props.children as ReactNode}</div>;
  },
}));
vi.mock("react-native-unistyles", () => ({ StyleSheet: { create: () => ({}) } }));
vi.mock("@/components/ui/press-highlight", () => ({
  PressHighlight: (props: {
    children?: ReactNode;
    testID: string;
    disabled?: boolean;
    onPress: () => void;
  }) => (
    <button
      type="button"
      data-testid={props.testID}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  ),
}));

afterEach(cleanup);

const LONG = Array.from({ length: 30 }, (_, index) => `echo ${index}`).join("\n");

function setup(command: string) {
  const onRun = vi.fn();
  render(<ShellConfirmCard command={command} onRun={onRun} onSendAsMessage={vi.fn()} />);
  const measure = (viewport: number, content: number) =>
    act(() => {
      scroll.props.onLayout!({ nativeEvent: { layout: { height: viewport } } } as never);
      (scroll.props.onContentSizeChange as (w: number, h: number) => void)(300, content);
    });
  const scrollTo = (y: number) =>
    act(() => {
      scroll.props.onScroll!({
        nativeEvent: {
          contentOffset: { y },
          layoutMeasurement: { height: 240 },
          contentSize: { height: 600 },
        },
      } as never);
    });
  const pressRun = () => fireEvent.click(screen.getByTestId("chat-shell-run"));
  return { onRun, measure, scrollTo, pressRun };
}

describe("ShellConfirmCard", () => {
  it("shows every line of the command", () => {
    setup(LONG);
    expect(document.body.textContent).toContain("echo 0");
    expect(document.body.textContent).toContain("echo 29");
  });

  it("does not run before the command has been measured", () => {
    const card = setup("ls");
    card.pressRun();
    expect(card.onRun).not.toHaveBeenCalled();
  });

  it("runs a command that fits", () => {
    const card = setup("ls");
    card.measure(20, 20);
    card.pressRun();
    expect(card.onRun).toHaveBeenCalledOnce();
  });

  it("runs a longer command only after it was scrolled to the end", () => {
    const card = setup(LONG);
    card.measure(240, 600);
    card.scrollTo(100);
    card.pressRun();
    expect(card.onRun).not.toHaveBeenCalled();
    expect(screen.queryByTestId("chat-shell-scroll-hint")).not.toBeNull();
    card.scrollTo(360);
    card.pressRun();
    expect(card.onRun).toHaveBeenCalledOnce();
  });
});

describe("visibleCommand", () => {
  it.each([
    ["echo \u202egnp.exe", "echo ⟨U+202E⟩gnp.exe"],
    ["ls\u200b -a", "ls⟨U+200B⟩ -a"],
    ["rm x\recho ok", "rm x⟨U+000D⟩echo ok"],
    ["a\u{e0041}b", "a⟨U+E0041⟩b"],
  ])("spells out what would not be seen in %j", (command, shown) => {
    expect(visibleCommand(command)).toBe(shown);
  });

  it("leaves ordinary text, tabs and line breaks alone", () => {
    expect(visibleCommand("printf 'é 世界'\t\r\nls")).toBe("printf 'é 世界'\t\nls");
  });
});
