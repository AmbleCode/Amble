import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { View } from "react-native";
import {
  getSavedScrollPlace,
  offsetForFallback,
  offsetForPlace,
  readScrollPlace,
  saveScrollPlace,
  type SidebarScrollPlace,
  type SidebarScrollRow,
} from "@/components/sidebar/sidebar-scroll-place";

/** How long the list has to hold still before its position is read, or given up on. */
const SCROLL_SETTLE_MS = 100;
const CONTENT_SETTLE_MS = 300;

interface Anchor {
  id: string;
  owners: readonly string[];
  view: View;
}

type RegisterAnchor = (anchor: Anchor) => () => void;

const RegisterContext = createContext<RegisterAnchor | null>(null);
const NO_OWNERS: readonly string[] = [];
const OwnersContext = createContext<readonly string[]>(NO_OWNERS);

/** Marks a row or header the list can return to. */
export function SidebarScrollAnchor({ id, children }: { id: string; children: ReactNode }) {
  const register = useContext(RegisterContext);
  const owners = useContext(OwnersContext);
  const ref = useRef<View>(null);
  useEffect(() => {
    const view = ref.current;
    if (!register || !view) return;
    return register({ id, owners, view });
  }, [id, owners, register]);
  return (
    <View ref={ref} collapsable={false}>
      {children}
    </View>
  );
}

/** Names the header its children sit under, which stands in for them once they are folded away. */
export function SidebarScrollOwner({ id, children }: { id: string; children: ReactNode }) {
  const outer = useContext(OwnersContext);
  const owners = useMemo(() => [id, ...outer], [id, outer]);
  return <OwnersContext.Provider value={owners}>{children}</OwnersContext.Provider>;
}

interface Box {
  y: number;
  height: number;
}

function measure(view: View | null): Promise<Box | null> {
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    view.measureInWindow((_x, y, _width, height) => resolve({ y, height }));
  });
}

interface ListLayout {
  rows: SidebarScrollRow[];
  offset: number;
  maxOffset: number;
}

/**
 * Keeps the list's place across a rebuild. It reads positions only once scrolling stops, so it
 * costs nothing per scroll frame and never sets state.
 */
export function useSidebarScrollPlace({
  viewportRef,
  contentRef,
  scrollTo,
}: {
  viewportRef: RefObject<View | null>;
  contentRef: RefObject<View | null>;
  scrollTo: (y: number) => void;
}) {
  const anchors = useRef(new Set<Anchor>());
  const pending = useRef<SidebarScrollPlace | null>(getSavedScrollPlace());
  // Where a restore left the list. Resting there is not a choice the person made, so it must not
  // replace a saved place this layout could only approximate.
  const restoredOffset = useRef<number | null>(null);
  const captureTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const restoreTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mounted = useRef(true);

  const register = useCallback<RegisterAnchor>((anchor) => {
    anchors.current.add(anchor);
    return () => {
      anchors.current.delete(anchor);
    };
  }, []);

  const readLayout = useCallback(async (): Promise<ListLayout | null> => {
    const list = [...anchors.current];
    const [viewport, content, ...boxes] = await Promise.all([
      measure(viewportRef.current),
      measure(contentRef.current),
      ...list.map((anchor) => measure(anchor.view)),
    ]);
    // A hidden or departing list measures as nothing.
    if (!mounted.current || !viewport?.height || !content?.height) return null;
    const rows: SidebarScrollRow[] = [];
    list.forEach(({ id, owners }, index) => {
      const box = boxes[index];
      if (box?.height) rows.push({ id, owners, top: box.y - content.y, height: box.height });
    });
    return {
      rows,
      offset: viewport.y - content.y,
      maxOffset: Math.max(0, content.height - viewport.height),
    };
  }, [contentRef, viewportRef]);

  const capture = useCallback(async () => {
    const layout = await readLayout();
    if (!layout) return;
    const restored = restoredOffset.current;
    if (restored !== null && Math.abs(layout.offset - restored) < 2) return;
    restoredOffset.current = null;
    saveScrollPlace(readScrollPlace(layout.rows, layout.offset));
  }, [readLayout]);

  const restore = useCallback(
    async (settled: boolean) => {
      const place = pending.current;
      if (!place) return;
      const layout = await readLayout();
      if (!layout || pending.current !== place) return;
      const exact = offsetForPlace(layout.rows, place);
      // Rows still arriving can put the place out of reach for a moment.
      if (!settled && (exact === null || exact > layout.maxOffset + 1)) return;
      const target = exact ?? offsetForFallback(layout.rows, place);
      pending.current = null;
      clearTimeout(restoreTimer.current);
      if (target === null) return;
      const offset = Math.min(target, layout.maxOffset);
      restoredOffset.current = offset;
      scrollTo(offset);
    },
    [readLayout, scrollTo],
  );

  const onContentLayout = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(restoreTimer.current);
    restoreTimer.current = setTimeout(() => void restore(true), CONTENT_SETTLE_MS);
    void restore(false);
  }, [restore]);

  const onScrolled = useCallback(() => {
    clearTimeout(captureTimer.current);
    captureTimer.current = setTimeout(() => void capture(), SCROLL_SETTLE_MS);
  }, [capture]);

  /** The person took hold of the list, so it is theirs to place. */
  const abandonRestore = useCallback(() => {
    pending.current = null;
    clearTimeout(restoreTimer.current);
  }, []);

  const forget = useCallback(() => {
    abandonRestore();
    clearTimeout(captureTimer.current);
    restoredOffset.current = null;
    saveScrollPlace(null);
  }, [abandonRestore]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(captureTimer.current);
      clearTimeout(restoreTimer.current);
    };
  }, []);

  return { register, onContentLayout, onScrolled, abandonRestore, forget };
}

export const SidebarScrollAnchorProvider = RegisterContext.Provider;
