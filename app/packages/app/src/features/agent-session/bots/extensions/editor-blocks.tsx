import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { Block } from "../upstream/editor/slash-commands";
import {
  ChordsExtensionSlot,
  type ChordsExtensionScope,
  type ChordsExtensionSlotProps,
} from "./slot";
type Action = Parameters<Extract<ChordsExtensionSlotProps, { slot: "editor-blocks" }>["render"]>[0];
function BlockRegistration({
  action,
  entries,
  insertion,
}: {
  action: Action;
  entries: Map<string, Block>;
  insertion: { current: (markdown: string) => void };
}) {
  useLayoutEffect(() => {
    const entry: Block = {
      title: action.contribution.label,
      description: `${action.contribution.description} (${JSON.parse(action.key)[1]}: /${action.contribution.command})`,
      run: (editor, range) => {
        insertion.current = (markdown) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, markdown, { contentType: "markdown" })
            .run();
        };
        action.activate();
      },
    };
    entries.set(action.key, entry);
    return () => {
      entries.delete(action.key);
    };
  }, [action, entries, insertion]);
  return null;
}
export function useChordsEditorAdapter(validateMarkdown: (markdown: string) => void) {
  const validate = useRef(validateMarkdown);
  validate.current = validateMarkdown;
  const entries = useRef(new Map<string, Block>());
  const insertion = useRef<(markdown: string) => void>(() => undefined);
  const insertMarkdown = useCallback((markdown: string) => {
    validate.current(markdown);
    insertion.current(markdown);
  }, []);
  const getBlocks = useCallback(() => [...entries.current.values()], []);
  const render = useCallback(
    (action: Action) => (
      <BlockRegistration action={action} entries={entries.current} insertion={insertion} />
    ),
    [],
  );
  return useMemo(
    () => ({ insertMarkdown, getBlocks, render }),
    [insertMarkdown, getBlocks, render],
  );
}
export function ChordsEditorBlocks({
  scope,
  adapter,
}: {
  scope?: ChordsExtensionScope;
  adapter: ReturnType<typeof useChordsEditorAdapter>;
}) {
  if (!scope) return null;
  return (
    <ChordsExtensionSlot
      {...scope}
      slot="editor-blocks"
      insertMarkdown={adapter.insertMarkdown}
      render={adapter.render}
    />
  );
}
