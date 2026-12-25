// Component-browser scenarios; actual SPA/host and installed-device evidence are separate.
import React, { useMemo, useState } from "react";
import { act, cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { Text, View } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Button } from "@/components/ui/button";
import { i18n } from "@/i18n/i18next";
import type { Theme } from "@/styles/theme";
import { buildNumberedDiffHunks } from "@/utils/diff-layout";
import {
  buildReviewDraftKey,
  ReviewCommentSheet,
  useInlineReviewController,
  InlineReviewEditor,
  useReviewDraftComments,
  useReviewDraftStore,
  resetReviewDraftStore,
} from "@/review";
import { buildStructuredReviewSnapshot } from "../index";
import { ReplacementSuggestionSheet, StructuredReviewProgress } from "./index";

const appearance = vi.hoisted(() => ({ mode: "light", width: 390, instance: 0 }));
const CAPTURES = "../../../../../../../output/structured-review/browser-current";
// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
// The public review entry also exports agent feedback. These scenarios do not
// mount that workflow or a host/router; its own unit and SPA gates cover sending.
vi.mock("@/review/feedback/use-feedback", () => ({ useReviewFeedback: vi.fn() }));
vi.mock("@/review/feedback/surface", () => ({ ReviewFeedbackAction: () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
// The app draws the compact sheet through a native Gorhom modal, which the browser stub renders as
// nothing. At compact widths only that device registration is replaced: the header, body and footer
// are the shipped sheet content in a plain section; wide layouts keep the real desktop sheet.
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/adaptive-modal-sheet")>();
  return {
    ...real,
    AdaptiveModalSheet: (props: {
      visible: boolean;
      header?: { title: string; subtitle?: React.ReactNode };
      children?: React.ReactNode;
      footer?: React.ReactNode;
      onClose?: () => void;
      testID?: string;
    }) =>
      appearance.width >= 700
        ? React.createElement(real.AdaptiveModalSheet, props as never)
        : React.createElement(
            "section",
            { "data-testid": props.testID, hidden: !props.visible },
            React.createElement("h1", null, props.header?.title),
            React.createElement("div", null, props.header?.subtitle),
            React.createElement("button", {
              type: "button",
              "aria-label": "Close",
              onClick: props.onClose,
            }),
            props.children,
            props.footer,
          ),
  };
});
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => appearance.width < 700,
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...actual,
    StyleSheet: {
      ...actual.StyleSheet,
      create: (factory: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key: string) => factory(theme())[key] })
          : factory,
    },
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: appearance.width < 700 ? "xs" : "lg" },
    }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: Record<string, unknown>) =>
        React.createElement(Component, {
          ...props,
          ...(typeof uniProps === "function" ? uniProps(theme()) : {}),
        }),
  };
});

const file = {
  path: "src/a-very-long-project-folder/a-long-reviewed-component-name.ts",
  contentRevision: "b".repeat(64),
  isNew: false,
  isDeleted: false,
  additions: 1,
  deletions: 1,
  hunks: [
    {
      oldStart: 1,
      oldCount: 2,
      newStart: 1,
      newCount: 2,
      lines: [
        { type: "header" as const, content: "@@ -1,2 +1,2 @@" },
        { type: "remove" as const, content: "before();" },
        { type: "add" as const, content: "  after();  " },
        { type: "context" as const, content: "done();" },
      ],
    },
  ],
};
const target = buildNumberedDiffHunks(file)[0]!.lines[2]!.newCell!;

function ReviewFixture() {
  const [revision, setRevision] = useState("a".repeat(64));
  const [workspace, setWorkspace] = useState("one");
  const [visible, setVisible] = useState(true);
  const [available, setAvailable] = useState(true);
  const key = buildReviewDraftKey({
    serverId: "test-host",
    workspaceId: workspace,
    cwd: "/project",
    mode: "base",
    baseRef: "main",
    ignoreWhitespace: false,
  });
  const snapshot = useMemo(
    () =>
      buildStructuredReviewSnapshot({
        available,
        scope: {
          serverId: "test-host",
          workspaceId: workspace,
          cwd: "/project",
          mode: "base",
          baseRef: "main",
        },
        context: { branch: "feature", revision },
        files: [file],
      }),
    [revision, workspace, available],
  );
  const actions = useInlineReviewController({
    reviewDraftKey: key,
    presentation: `browser-fixture-${appearance.instance}`,
    structuredSnapshot: snapshot,
  });
  const comments = useReviewDraftComments(key);
  const records = useReviewDraftStore((store) =>
    snapshot ? store.progress?.[snapshot.scopeKey] : undefined,
  );
  const mark = useReviewDraftStore((store) => store.setFileReviewed);
  return (
    <View testID="structured-review-fixture" style={{ minHeight: 500 }}>
      <Button onPress={() => actions.onStartComment(target)}>Add review comment</Button>
      <Button onPress={() => setRevision("c".repeat(64))}>Change revision</Button>
      <Button onPress={() => setWorkspace((current) => (current === "one" ? "two" : "one"))}>
        Switch workspace
      </Button>
      <Button onPress={() => setVisible((current) => !current)}>Toggle review visibility</Button>
      <Button onPress={() => setAvailable(false)}>Old peer or denied</Button>
      <Text testID="fixture-comment-count">{comments.length}</Text>
      {visible && actions.editor ? (
        <InlineReviewEditor
          key={key}
          body={actions.editor.body}
          onChangeBody={actions.onChangeEditorBody}
          onCancel={actions.onCancelEditor}
          onSave={actions.onSaveEditor}
          onSuggest={actions.onSuggestEditor}
          canSuggest={actions.canSuggestEditor}
          testID="fixture-inline-editor"
        />
      ) : null}
      <ReviewCommentSheet
        enabled={visible}
        editor={actions.sheetEditor}
        reviewActions={actions}
        onChangeBody={actions.onChangeEditorBody}
      />
      <ReplacementSuggestionSheet
        key={`${key}:${actions.suggestionEditor?.commentId ?? "new"}`}
        enabled={visible}
        editor={actions.suggestionEditor}
        snapshot={snapshot}
        onChangeBody={actions.onChangeEditorBody}
        onChangeReplacement={actions.onChangeReplacement}
        onChangeEndLine={actions.onChangeSuggestionEndLine}
        onSave={actions.onSaveSuggestion}
        onCancel={actions.onCancelEditor}
      />
      <StructuredReviewProgress
        key={key}
        enabled={visible}
        snapshot={snapshot}
        records={records}
        comments={comments}
        onMark={(filePath, reviewed) => mark({ snapshot, filePath, reviewed })}
        onEdit={actions.onEditSuggestion}
        onDelete={actions.onDeleteComment}
      />
    </View>
  );
}

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  appearance.instance += 1;
});

function renderFixture() {
  return render(
    <GestureHandlerRootView style={{ height: 900 }}>
      <BottomSheetModalProvider>
        <ReviewFixture />
      </BottomSheetModalProvider>
    </GestureHandlerRootView>,
  );
}
afterEach(() => {
  cleanup();
  resetReviewDraftStore();
  document.body.style.backgroundColor = "";
});

describe.each(["light", "dark"])("structured review %s", (mode) => {
  it.each([390, 1180])(
    "keeps replacement text, explicit progress and stale artifacts reachable at %i",
    async (width) => {
      appearance.mode = mode;
      appearance.width = width;
      await page.viewport(width, 900);
      const themes = await import("@/styles/theme");
      document.body.style.backgroundColor = (
        mode === "dark" ? themes.darkTheme : themes.lightTheme
      ).colors.surface1;
      renderFixture();
      await page.getByRole("button", { name: "Add review comment", exact: true }).click();
      await page.getByTestId("review-suggest-replacement").click();
      await page.getByTestId("replacement-suggestion-code").fill("  replacement();\n");
      await page.getByTestId("replacement-suggestion-end-line").fill("bad");
      await expect.element(page.getByTestId("replacement-suggestion-save")).toBeDisabled();
      await page.getByTestId("replacement-suggestion-end-line").fill("2");
      await page.getByTestId("replacement-suggestion-note").fill("Keep this draft note");
      await page.getByTestId("replacement-suggestion-sheet").screenshot({
        path: `${CAPTURES}/structured-review-${mode}-${width}-suggestion.png`,
      });
      await page.getByTestId("replacement-suggestion-save").click();
      await expect.element(page.getByTestId("fixture-comment-count")).toHaveTextContent("1");
      await page.getByTestId("structured-review-open").click();
      await page.getByTestId(`structured-review-mark-${file.path}`).click();
      await expect
        .element(page.getByRole("button", { name: `Reviewed ${file.path}`, exact: true }))
        .toBeVisible();
      await page.getByTestId("structured-review-progress-sheet").screenshot({
        path: `${CAPTURES}/structured-review-${mode}-${width}-progress.png`,
      });
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await page.getByRole("button", { name: "Change revision", exact: true }).click();
      await expect.element(page.getByTestId("structured-review-stale-count")).toBeVisible();
      await expect
        .element(page.getByTestId("structured-review-open"))
        .toHaveTextContent("Reviewed 0 of 1 files");
      await page.getByTestId("structured-review-open").click();
      await expect.element(page.getByText("Outdated suggestion", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit suggestion", exact: true }).click();
      await expect
        .element(page.getByTestId("replacement-suggestion-code"))
        .toHaveValue("  replacement();\n");
      await page
        .getByTestId("replacement-suggestion-sheet")
        .screenshot({ path: `${CAPTURES}/structured-review-${mode}-${width}-stale.png` });
    },
  );
});

it("retains an unfinished replacement through hidden views and workspace returns, with old-peer denial", async () => {
  appearance.mode = "dark";
  appearance.width = 1180;
  await page.viewport(1180, 900);
  const view = renderFixture();
  await page.getByRole("button", { name: "Add review comment", exact: true }).click();
  await page.getByTestId("review-suggest-replacement").click();
  await page.getByTestId("replacement-suggestion-code").fill("unfinished replacement");
  // Host navigation is driven outside the modal so the retained editor stays owned by its draft.
  await act(async () => {
    view.getByText("Toggle review visibility").click();
  });
  await act(async () => {
    view.getByText("Switch workspace").click();
  });
  await act(async () => {
    view.getByText("Switch workspace").click();
  });
  await act(async () => {
    view.getByText("Toggle review visibility").click();
  });
  await expect
    .element(page.getByTestId("replacement-suggestion-code"))
    .toHaveValue("unfinished replacement");
  await act(async () => {
    view.getByText("Old peer or denied").click();
  });
  await expect
    .element(page.getByTestId("replacement-suggestion-status"))
    .toHaveTextContent("Revision unavailable");
  await expect.element(page.getByTestId("replacement-suggestion-save")).toBeDisabled();
});
