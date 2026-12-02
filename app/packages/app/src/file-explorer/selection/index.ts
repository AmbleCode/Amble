import { useState } from "react";

export interface SelectionModifiers {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

export interface FileSelection {
  paths: ReadonlySet<string>;
  anchor: string | null;
  active: boolean;
  selectMode: boolean;
}

export function emptyFileSelection(): FileSelection {
  return { paths: new Set(), anchor: null, active: false, selectMode: false };
}

export function selectFile(
  selection: FileSelection,
  path: string,
  visiblePaths: readonly string[],
  modifiers: SelectionModifiers,
): FileSelection {
  const additive = Boolean(modifiers.ctrlKey || modifiers.metaKey);
  const anchorIndex = selection.anchor ? visiblePaths.indexOf(selection.anchor) : -1;
  const targetIndex = visiblePaths.indexOf(path);
  if (modifiers.shiftKey && anchorIndex >= 0 && targetIndex >= 0) {
    const range = visiblePaths.slice(
      Math.min(anchorIndex, targetIndex),
      Math.max(anchorIndex, targetIndex) + 1,
    );
    return {
      ...selection,
      paths: new Set(additive ? [...selection.paths, ...range] : range),
      active: true,
    };
  }
  const active = additive || Boolean(modifiers.shiftKey) || selection.selectMode;
  const paths = new Set(active ? selection.paths : []);
  if (active && paths.has(path)) paths.delete(path);
  else paths.add(path);
  return { ...selection, paths, anchor: path, active };
}

/** Selection belongs to the mounted Files view, never to a different host or root. */
export function useFileSelection(scope: string, visiblePaths: readonly string[]) {
  const [state, setState] = useState(() => ({ scope, selection: emptyFileSelection() }));
  let selection = state.selection;
  if (state.scope !== scope) {
    selection = emptyFileSelection();
    setState({ scope, selection });
  } else {
    const visible = new Set(visiblePaths);
    const paths = new Set([...selection.paths].filter((path) => visible.has(path)));
    const anchor = selection.anchor && visible.has(selection.anchor) ? selection.anchor : null;
    // Prune removed/hidden/collapsed entries so reopening a folder cannot revive a stale choice.
    if (paths.size !== selection.paths.size || anchor !== selection.anchor) {
      selection = { ...selection, paths, anchor };
      setState({ scope, selection });
    }
  }
  return {
    ...selection,
    select(path: string, modifiers: SelectionModifiers): boolean {
      const next = selectFile(selection, path, visiblePaths, modifiers);
      setState({ scope, selection: next });
      return next.active;
    },
    clear() {
      setState({ scope, selection: emptyFileSelection() });
    },
    toggleMode() {
      setState({
        scope,
        selection: selection.active
          ? emptyFileSelection()
          : { ...emptyFileSelection(), active: true, selectMode: true },
      });
    },
  };
}
