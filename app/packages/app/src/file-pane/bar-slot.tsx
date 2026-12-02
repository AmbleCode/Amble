import { createContext, useContext, useEffect, useRef, useCallback, type ReactNode } from "react";

/**
 * A host-supplied control shown at the trailing end of every `FilePanelBar` rendered below
 * the provider. It lets a wrapper (for example the RTF Preview / Source switch) share one
 * bar with the source editor without adding props or branches to the editor path. Absent a
 * provider the bar renders exactly as before.
 *
 * The provider also learns whether any bar is mounted, so the wrapper can show a minimal
 * fallback control while the editor is still loading or has failed (no bar yet).
 */
const NodeContext = createContext<ReactNode>(null);
const AttachContext = createContext<(() => () => void) | null>(null);

export function FilePanelBarSlotProvider({
  node,
  onBarCountChange,
  children,
}: {
  node: ReactNode;
  /** Called with the number of mounted bars below this provider whenever it changes. */
  onBarCountChange?: (count: number) => void;
  children: ReactNode;
}) {
  const count = useRef(0);
  const notify = useRef(onBarCountChange);
  notify.current = onBarCountChange;
  const attach = useCallback(() => {
    count.current += 1;
    notify.current?.(count.current);
    return () => {
      count.current -= 1;
      notify.current?.(count.current);
    };
  }, []);
  return (
    <AttachContext.Provider value={attach}>
      <NodeContext.Provider value={node}>{children}</NodeContext.Provider>
    </AttachContext.Provider>
  );
}

/** The slot node for this bar; also registers the bar with the provider while mounted. */
export function useFilePanelBarSlot(): ReactNode {
  const attach = useContext(AttachContext);
  const node = useContext(NodeContext);
  useEffect(() => attach?.(), [attach]);
  return node;
}
