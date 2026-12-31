import { useCallback, useEffect, useState, type RefObject } from "react";
import { forceLinting } from "@codemirror/lint";
import type { Compartment } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { useOptionalPaneContext } from "@/panels/pane-context";
import type { FileEditorModel } from "../editor/model";
import type { LanguageResults } from "./bar";
import {
  languageExtensions,
  offsetAt,
  positionAt,
  type LanguageNavigation,
} from "./extensions.web";
import type { useLanguageSession } from "./use-language";

/** Attaches a language session to the editor and drives its bar. */
export function useLanguageEditor({
  viewRef,
  compartment,
  language,
  model,
}: {
  viewRef: RefObject<EditorView | null>;
  compartment: Compartment;
  language: ReturnType<typeof useLanguageSession> | undefined;
  model: FileEditorModel;
}) {
  const pane = useOptionalPaneContext();
  const openFile = pane?.openFileInWorkspace;
  const session = language?.session ?? null;
  const [results, setResults] = useState<LanguageResults | null>(null);
  // Which features are attached; a change of state alone does not re-create them.
  const attached = session?.answers("diagnostics") ?? false;
  const full = session?.answers("completion") ?? false;

  const reveal = useCallback(
    (path: string, line: number, character: number, own: boolean) => {
      const view = viewRef.current;
      if (own && view) {
        const anchor = offsetAt(view.state.doc, { line, character });
        view.dispatch({ selection: { anchor }, scrollIntoView: true });
        view.focus();
        return;
      }
      openFile?.({
        location: { path, lineStart: line + 1, columnStart: character + 1 },
        disposition: "preferred",
      });
    },
    [openFile, viewRef],
  );

  const navigate = useCallback(
    async (kind: LanguageNavigation, view: EditorView) => {
      if (!session) return;
      const { doc } = view.state;
      const { lineSeparator } = model.getSnapshot();
      const result = await session.query(
        kind,
        doc.sliceString(0, undefined, lineSeparator),
        positionAt(doc, view.state.selection.main.head),
      );
      if (!result?.locations || view.state.doc !== doc) return;
      const items = result.locations;
      const outside = result.outside ?? 0;
      if (kind === "definition" && items.length === 1 && outside === 0) {
        setResults(null);
        const [only] = items;
        reveal(only!.path, only!.line, only!.character, isOwnFile(only!.path, pane));
        return;
      }
      setResults({ items, outside });
    },
    [model, pane, reveal, session],
  );

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !session) return;
    view.dispatch({
      effects: compartment.reconfigure(
        attached
          ? languageExtensions({
              session,
              text: (doc) => doc.sliceString(0, undefined, model.getSnapshot().lineSeparator),
              navigate: (kind, target) => void navigate(kind, target),
            })
          : [],
      ),
    });
    if (attached) forceLinting(view);
    return () => {
      // The view is gone already when the editor itself unmounts.
      if (view.dom.isConnected) view.dispatch({ effects: compartment.reconfigure([]) });
    };
  }, [attached, compartment, full, model, navigate, session, viewRef]);

  useEffect(() => setResults(null), [session]);

  return {
    results,
    onAllow: () => void session?.allow(),
    onForget: () => void session?.forget(),
    onRetry: () => void session?.refresh(),
    onNavigate: (kind: LanguageNavigation) => {
      if (viewRef.current) void navigate(kind, viewRef.current);
    },
    onOpen: (item: LanguageResults["items"][number]) =>
      reveal(item.path, item.line, item.character, isOwnFile(item.path, pane)),
    onCloseResults: () => setResults(null),
  };
}

function isOwnFile(path: string, pane: ReturnType<typeof useOptionalPaneContext>): boolean {
  const target = pane?.target;
  return target?.kind === "file" && target.path.replace(/\\/g, "/") === path;
}
