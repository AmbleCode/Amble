import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { VOICE_PREVIEW_SAMPLE } from "./preview-plan";
import { TEST_MESSAGE_MAX_LENGTH, useVoiceTestMessageStore } from "./test-message";

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Styles | ((theme: Theme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(darkTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
// The real sheet needs the app's overlay and bottom-sheet providers. This stand-in keeps the
// header, body and footer slots, so the editor's own behavior runs in a real browser; the sheet's
// desktop-dialog / phone-sheet switch and its Escape handling belong to AdaptiveModalSheet.
vi.mock("@/components/adaptive-modal-sheet", async () => ({
  FULL_SHEET_SNAP_POINTS: ["92%"],
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  ...Object.fromEntries(
    [
      "InlineHeaderView",
      "SheetBackground",
      "SheetBottomInset",
      "SheetDragArea",
      "SheetFooter",
      "SheetHandle",
      "SheetHeaderIconButton",
      "SheetHeaderMenuButton",
      "SheetHeaderView",
    ].map((name) => [name, () => null]),
  ),
  AdaptiveTextInput: (await import("@/components/adaptive-text-input")).AdaptiveTextInput,
  AdaptiveModalSheet: (props: {
    header?: { title: string };
    footer?: ReactNode;
    children: ReactNode;
    testID?: string;
  }) => (
    <div role="dialog" aria-label={props.header?.title} data-testid={props.testID}>
      <h2>{props.header?.title}</h2>
      {props.children}
      <div>{props.footer}</div>
    </div>
  ),
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  useVoiceTestMessageStore.setState({ message: null });
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

async function mountRow(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(width, 800);
  const { darkTheme } = await import("@/styles/theme");
  const { ChangeTestMessageRow } = await import("./change-test-message-row");
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.background;
  container = document.createElement("div");
  container.style.cssText = `padding:20px;max-width:${width}px;box-sizing:border-box;color:${darkTheme.colors.foreground}`;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<ChangeTestMessageRow />));
}

const changeButton = () => page.getByRole("button", { name: "Change Test Message" });
const input = () => page.getByTestId("voice-test-message-input");
const save = () => page.getByTestId("voice-test-message-save");

async function openEditor() {
  await changeButton().click();
  await expect.element(input()).toBeVisible();
}

for (const width of [1100, 390]) {
  test(`edits, saves, cancels and resets the test message at ${width}px`, async () => {
    await mountRow(width);
    await expect.element(page.getByText(VOICE_PREVIEW_SAMPLE)).toBeVisible();

    await openEditor();
    // Prefilled with the current message, focused, nothing to save yet.
    expect((input().element() as HTMLTextAreaElement).value).toBe(VOICE_PREVIEW_SAMPLE);
    await expect.poll(() => document.activeElement === input().element()).toBe(true);
    await expect.element(save()).toBeDisabled();
    if (width === 390) await page.screenshot({ path: "voice-test-message-390.png" });
    else await page.screenshot({ path: "voice-test-message-1100.png" });

    // Edit, then Cancel discards.
    await input().fill("Draft that is cancelled");
    await expect.element(save()).toBeEnabled();
    await page.getByTestId("voice-test-message-cancel").click();
    expect(useVoiceTestMessageStore.getState().message).toBeNull();
    await expect.element(changeButton()).toHaveFocus();

    // Edit and Save; the row shows the trimmed message.
    await openEditor();
    await input().fill("  Testing one two three  ");
    await save().click();
    expect(useVoiceTestMessageStore.getState().message).toBe("Testing one two three");
    await expect.element(page.getByText("Testing one two three")).toBeVisible();
    await expect.element(changeButton()).toHaveFocus();

    // Reset to default.
    await openEditor();
    await page.getByTestId("voice-test-message-reset").click();
    expect(useVoiceTestMessageStore.getState().message).toBeNull();
    await expect.element(page.getByText(VOICE_PREVIEW_SAMPLE)).toBeVisible();
  });
}

test("Enter adds a line and Ctrl+Enter saves", async () => {
  await mountRow(1100);
  await openEditor();
  await input().fill("First line");
  await userEvent.keyboard("{Enter}Second line");
  expect((input().element() as HTMLTextAreaElement).value).toBe("First line\nSecond line");
  expect(useVoiceTestMessageStore.getState().message).toBeNull();
  await userEvent.keyboard("{Control>}{Enter}{/Control}");
  expect(useVoiceTestMessageStore.getState().message).toBe("First line\nSecond line");
  await expect.element(input()).not.toBeInTheDocument();
});

test("a blank message saves as the default", async () => {
  useVoiceTestMessageStore.setState({ message: "Custom" });
  await mountRow(1100);
  await openEditor();
  await input().fill("   ");
  await save().click();
  expect(useVoiceTestMessageStore.getState().message).toBeNull();
  await expect.element(page.getByText(VOICE_PREVIEW_SAMPLE)).toBeVisible();
});

test("shows a counter, and refuses a message over the cap", async () => {
  await mountRow(390);
  await openEditor();
  const counter = page.getByTestId("voice-test-message-counter");
  await input().fill("hello");
  await expect.element(counter).toHaveTextContent(`5 / ${TEST_MESSAGE_MAX_LENGTH}`);
  await input().fill("a".repeat(TEST_MESSAGE_MAX_LENGTH + 1));
  await expect
    .element(page.getByTestId("voice-test-message-note"))
    .toHaveTextContent(`Keep it to ${TEST_MESSAGE_MAX_LENGTH} characters or fewer.`);
  await expect.element(save()).toBeDisabled();
  await input().fill("a".repeat(TEST_MESSAGE_MAX_LENGTH));
  await expect.element(save()).toBeEnabled();
});

test("a background update to the saved message does not rewrite the draft", async () => {
  await mountRow(1100);
  await openEditor();
  await input().fill("My unsaved draft");
  await act(async () => useVoiceTestMessageStore.setState({ message: "Changed elsewhere" }));
  expect((input().element() as HTMLTextAreaElement).value).toBe("My unsaved draft");
});
