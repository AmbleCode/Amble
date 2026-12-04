import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, expect, test, vi } from "vitest";
import { page as screen, userEvent } from "vitest/browser";
import { DocumentEditor } from "./document-editor.web";
import type { Page } from "./model";
import { BotsPageFrame } from "./page-frame";

vi.mock("react-i18next", () => {
  const translation = { t: (key: string) => key };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await screen.viewport(1000, 900);
  const container = document.createElement("div");
  Object.assign(container.style, { height: "100vh", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        {node}
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

const plan: Page = {
  id: "plan",
  spaceId: "notes",
  parentId: null,
  title: "Plan",
  content: "# Plan\n\nFirst step.",
  revision: 1,
  updatedAt: 1,
} as Page;

function editorProps(content = plan.content) {
  return {
    page: { ...plan, content },
    source: true,
    onChange: vi.fn(),
    onNotice: vi.fn(),
    onSave: vi.fn(),
    onPageLink: vi.fn(),
  };
}

test("the source editor passes edits on and saves with Ctrl+S", async () => {
  const props = editorProps();
  await mount(<DocumentEditor {...props} />);
  const input = screen.getByRole("textbox", { name: "Page content" });
  await expect.element(input).toHaveValue("# Plan\n\nFirst step.");
  await input.fill("# Plan\n\nSecond step.");
  await vi.waitFor(() => expect(props.onChange).toHaveBeenLastCalledWith("# Plan\n\nSecond step."));
  await input.click();
  await userEvent.keyboard("{Control>}s{/Control}");
  expect(props.onSave).toHaveBeenCalledTimes(1);
  expect(props.onNotice).not.toHaveBeenCalled();
});

test("the source editor refuses an edit past 100,000 characters and keeps the page", async () => {
  const props = editorProps();
  await mount(<DocumentEditor {...props} />);
  const input = screen.getByRole("textbox", { name: "Page content" });
  // The field caps typing; a paste that still overflows is refused with a notice.
  (input.element() as HTMLTextAreaElement).removeAttribute("maxlength");
  await input.fill("x".repeat(100_001));
  await vi.waitFor(() =>
    expect(props.onNotice).toHaveBeenCalledWith(
      "This edit exceeds 100,000 characters. (SONG_EDITOR_TOO_LARGE)",
    ),
  );
  expect(props.onChange).not.toHaveBeenCalledWith("x".repeat(100_001));
  await expect.element(input).toHaveValue("# Plan\n\nFirst step.");
});

test("a page frame has a Back button and a title over its content", async () => {
  const onBack = vi.fn();
  await mount(
    <BotsPageFrame title="Scheduled & activity" onBack={onBack} testID="frame">
      <span>Body</span>
    </BotsPageFrame>,
  );
  await expect.element(screen.getByRole("heading", { name: "Scheduled & activity" })).toBeVisible();
  await expect.element(screen.getByText("Body")).toBeVisible();
  await screen.getByTestId("song-page-back").click();
  expect(onBack).toHaveBeenCalledTimes(1);
});
