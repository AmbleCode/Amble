import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "@testing-library/react";
import React, { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageServiceResult } from "@getpaseo/protocol/language-services";
import { darkHighlightColors } from "@getpaseo/highlight/themes";
import { i18n } from "@/i18n/i18next";
import { createPaneFocusContextValue, PaneFocusProvider } from "@/panels/pane-context";
import { FileEditorModel } from "../editor/model";
import { FileEditorView } from "../editor/view.web";
import { LanguageSession, type LanguageServiceSend } from "./session";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(cleanup);

const CONTENT = 'import { greet } from "./lib";\nconst total: number = greet("a");\ngreet("b").\n';
const focus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
const SERVER = {
  name: "typescript-language-server",
  executable: "/usr/local/bin/typescript-language-server",
  source: "computer",
};

/** Answers as the host did for this file with a real typescript-language-server. */
function fakeHost() {
  let allowed = false;
  return vi.fn<LanguageServiceSend>(async ({ action }): Promise<LanguageServiceResult> => {
    if (action === "allow") allowed = true;
    if (!allowed) return { state: "ask", server: SERVER, basic: true };
    const ready = { state: "ready", server: SERVER };
    if (action === "diagnostics")
      return {
        ...ready,
        diagnostics: [
          {
            from: { line: 1, character: 6 },
            to: { line: 1, character: 11 },
            severity: "error",
            message: "Type 'string' is not assignable to type 'number'.",
            source: "typescript",
          },
        ],
      };
    if (action === "completion")
      return {
        ...ready,
        completions: [
          { label: "charAt", kind: "method", insertText: ".charAt", start: 10 },
          { label: "concat", kind: "method", insertText: ".concat", start: 10 },
        ],
      };
    if (action === "references")
      return {
        ...ready,
        locations: [
          { path: "src/main.ts", line: 1, character: 22, preview: 'const total = greet("a");' },
          { path: "src/lib.ts", line: 0, character: 16, preview: "export function greet()" },
        ],
        outside: 1,
      };
    return { ...ready, locations: [] };
  });
}

function Editor({ model, session }: { model: FileEditorModel; session: LanguageSession }) {
  const status = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return (
    <div style={{ display: "flex", width: 760, height: 420, background: "#181818" }}>
      <FileEditorView
        model={model}
        filename="src/main.ts"
        location={{ path: "src/main.ts" }}
        navigationRevision={0}
        vimEnabled={false}
        theme={{
          colorScheme: "dark",
          background: "#181818",
          foreground: "#eeeeee",
          cursor: "#ffffff",
          foregroundMuted: "#999999",
          border: "#333333",
          selection: "#264f78",
          monoFont: "monospace",
          codeFontSize: 14,
          syntax: darkHighlightColors,
        }}
        onCursorChange={() => undefined}
        onVimModeChange={() => undefined}
        onReady={() => undefined}
        language={{ session, status, dismissed: false, dismiss: () => undefined }}
        hostLabel="Studio PC"
      />
    </div>
  );
}

describe("language features in the source editor", () => {
  it("asks first, then shows problems, completions and references", async () => {
    await vi.waitFor(() => expect(i18n.isInitialized).toBe(true));
    const file = {
      readText: async () => CONTENT,
      writeText: async () => undefined,
      watch: () => () => undefined,
    } as unknown as ConstructorParameters<typeof FileEditorModel>[0]["file"];
    const model = new FileEditorModel({ file });
    model.open();
    await vi.waitFor(() => expect(model.getSnapshot().status).toBe("clean"));
    const send = fakeHost();
    const session = new LanguageSession({ send, cwd: "/p", path: "src/main.ts" });
    await session.refresh();
    const view = render(
      <PaneFocusProvider value={focus}>
        <Editor model={model} session={session} />
      </PaneFocusProvider>,
    );

    await expect.element(page.getByTestId("language-allow")).toBeVisible();
    await userEvent.click(page.getByTestId("language-allow"));

    await vi.waitFor(
      () => expect(view.container.querySelector(".cm-lintRange-error")).not.toBeNull(),
      { timeout: 5_000 },
    );
    await userEvent.hover(view.container.querySelector(".cm-lintRange-error")!);
    await expect.element(page.getByText(/is not assignable/)).toBeVisible();

    const lines = view.container.querySelectorAll<HTMLElement>(".cm-line");
    await userEvent.click(lines[2]!);
    await userEvent.keyboard("{End}");
    await userEvent.keyboard("c");
    await vi.waitFor(
      () => expect(view.container.querySelector(".cm-tooltip-autocomplete")).not.toBeNull(),
      { timeout: 5_000 },
    );
    // The completion list ignores keys for its first moments, so a stray Enter cannot accept.
    await new Promise((resolve) => setTimeout(resolve, 150));
    await userEvent.keyboard("{Enter}");
    expect(model.getSnapshot().content).toContain('greet("b").charAt');

    await userEvent.keyboard("{Shift>}{F12}{/Shift}");
    await expect.element(page.getByTestId("language-results")).toBeVisible();
  });
});
