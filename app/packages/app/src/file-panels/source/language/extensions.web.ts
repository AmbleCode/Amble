import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { linter, type Diagnostic } from "@codemirror/lint";
import type { Extension, Text } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap } from "@codemirror/view";
import type { LanguageSession } from "./session";

export type LanguageNavigation = "definition" | "references";

const COMPLETION_DELAY_MS = 150;
const DIAGNOSTIC_DELAY_MS = 1_000;

function positionAt(doc: Text, offset: number) {
  const line = doc.lineAt(offset);
  return { line: line.number - 1, character: offset - line.from };
}

function offsetAt(doc: Text, position: { line: number; character: number }): number {
  const line = doc.line(Math.min(position.line + 1, doc.lines));
  return Math.min(line.from + position.character, line.to);
}

export function languageExtensions(options: {
  session: LanguageSession;
  /** The buffer with its own line endings, as it is saved. */
  text(doc: Text): string;
  navigate(kind: LanguageNavigation, view: EditorView): void;
}): Extension {
  const { session, text, navigate } = options;

  async function complete(context: CompletionContext): Promise<CompletionResult | null> {
    const word = context.matchBefore(/[\w$]*/);
    const member = context.matchBefore(/(?:\.|->|::)[\w$]*/);
    if (!context.explicit && !member && (!word || word.from === word.to)) return null;
    let aborted = false;
    context.addEventListener("abort", () => (aborted = true));
    // Typing on cancels this; only a pause asks the host.
    await new Promise((resolve) => setTimeout(resolve, COMPLETION_DELAY_MS));
    if (aborted) return null;
    const { doc } = context.state;
    const position = positionAt(doc, context.pos);
    const result = await session.query("completion", text(doc), position);
    if (aborted || !result?.completions?.length) return null;
    const lineFrom = doc.lineAt(context.pos).from;
    const from = word?.from ?? context.pos;
    return {
      from,
      options: result.completions.map((item, index): Completion => {
        const start = item.start === undefined ? from : lineFrom + item.start;
        const insert = item.insertText ?? item.label;
        return {
          label: item.label,
          type: item.kind,
          detail: item.detail,
          // Keep the server's order among equally good matches.
          boost: -index / 100,
          apply: (view, _completion, _from, to) =>
            view.dispatch({
              changes: { from: start, to, insert },
              selection: { anchor: start + insert.length },
              userEvent: "input.complete",
            }),
        };
      }),
    };
  }

  const hover = hoverTooltip(async (view, pos) => {
    const { doc } = view.state;
    const result = await session.query("hover", text(doc), positionAt(doc, pos));
    if (!result?.hover || view.state.doc !== doc) return null;
    const content = result.hover;
    return {
      pos,
      create() {
        const dom = document.createElement("div");
        dom.textContent = content;
        dom.dataset.testid = "language-hover";
        dom.style.cssText =
          "max-width:560px;max-height:240px;overflow:auto;white-space:pre-wrap;padding:6px 8px";
        return { dom };
      },
    };
  });

  const lint = linter(
    async (view): Promise<Diagnostic[]> => {
      const { doc } = view.state;
      const result = await session.query("diagnostics", text(doc));
      return (result?.diagnostics ?? []).map((item) => {
        const from = offsetAt(doc, item.from);
        const severity = item.severity === "warning" || item.severity === "error";
        return {
          from,
          to: Math.max(from, offsetAt(doc, item.to)),
          severity: severity ? (item.severity as "warning" | "error") : "info",
          message: item.message,
          source: item.source,
        };
      });
    },
    { delay: DIAGNOSTIC_DELAY_MS },
  );

  return [
    autocompletion({ override: [complete] }),
    hover,
    lint,
    keymap.of([
      { key: "F12", run: (view) => (navigate("definition", view), true) },
      { key: "Shift-F12", run: (view) => (navigate("references", view), true) },
    ]),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) return false;
        if (!session.answers("definition")) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos === null) return false;
        view.dispatch({ selection: { anchor: pos } });
        navigate("definition", view);
        event.preventDefault();
        return true;
      },
    }),
  ];
}

export { positionAt, offsetAt };
