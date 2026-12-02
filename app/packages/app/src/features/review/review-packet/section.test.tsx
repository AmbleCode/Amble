/** @vitest-environment jsdom */
import {
  createElement,
  useCallback,
  useState,
  type ChangeEvent,
  type ReactNode,
  type ElementType,
} from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { ReviewSection } from "./section";

vi.mock("lucide-react-native", () => ({ ChevronDown: () => null, ChevronRight: () => null }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    trailing,
    onPress,
    accessibilityLabel,
    accessibilityState,
  }: {
    children: ReactNode;
    trailing?: ReactNode;
    onPress(): void;
    accessibilityLabel: string;
    accessibilityState: { expanded: boolean };
  }) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      aria-expanded={accessibilityState.expanded}
      onClick={onPress}
    >
      {children}
      {trailing}
    </button>
  ),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { lightTheme } = await import("@/styles/theme");
  return {
    withUnistyles: (Component: ElementType) => (props: object) => createElement(Component, props),
    StyleSheet: {
      ...StyleSheet,
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
  };
});
afterEach(cleanup);

function Draft() {
  const [text, setText] = useState("");
  const active = useRetainedPanelActive();
  const changeText = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);
  }, []);
  return (
    <>
      <label>
        Notes
        <input value={text} onChange={changeText} />
      </label>
      <span data-testid="draft-active">{String(active)}</span>
    </>
  );
}

function renderDraft() {
  return <Draft />;
}

it("keeps an unfinished draft through folding and inherits parent inactivity", () => {
  const section = (visible: boolean) => (
    <ReviewSection
      title="Screenshots & notes"
      summary="Optional"
      testID="additions"
      visible={visible}
      size="sm"
    >
      {renderDraft}
    </ReviewSection>
  );
  const view = render(section(true));
  fireEvent.click(view.getByRole("button", { name: "Screenshots & notes" }));
  fireEvent.change(view.getByRole("textbox", { name: "Notes" }), {
    target: { value: "Unfinished review" },
  });
  fireEvent.click(view.getByRole("button", { name: "Screenshots & notes" }));
  expect(view.queryByRole("textbox", { name: "Notes" })).toBeNull();
  expect(view.getByTestId("draft-active").textContent).toBe("false");
  fireEvent.click(view.getByRole("button", { name: "Screenshots & notes" }));
  const input = view.getByRole("textbox", { name: "Notes" });
  expect(input instanceof HTMLInputElement && input.value).toBe("Unfinished review");
  view.rerender(section(false));
  expect(view.queryByRole("textbox", { name: "Notes" })).toBeNull();
  expect(view.getByTestId("draft-active").textContent).toBe("false");
});

it("reveals new failure details without reopening a manually folded unchanged result", () => {
  const section = (attentionKey?: string) => (
    <ReviewSection
      title="Tests"
      summary="Failed"
      testID="tests"
      visible
      attentionKey={attentionKey}
      size="sm"
    >
      {renderDraft}
    </ReviewSection>
  );
  const view = render(section());
  expect(view.queryByRole("textbox", { name: "Notes" })).toBeNull();
  view.rerender(section("run-a:failed"));
  expect(view.getByRole("textbox", { name: "Notes" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Tests" }));
  view.rerender(section("run-a:failed"));
  expect(view.queryByRole("textbox", { name: "Notes" })).toBeNull();
  view.rerender(section("run-b:failed"));
  expect(view.getByRole("textbox", { name: "Notes" })).toBeTruthy();
});
