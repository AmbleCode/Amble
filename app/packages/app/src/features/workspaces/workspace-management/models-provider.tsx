import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { WorkspaceBoardHostModelsProvider } from "@/features/work-tracking/workspace-board";
import { WorkspaceEnvironmentsHostModelsProvider } from "@/features/workspaces/workspace-environments";

interface PresentationOwner {
  current: symbol | null;
  claim(id: symbol): void;
  deactivate(id: symbol): void;
  release(id: symbol): void;
}
const PresentationContext = createContext<PresentationOwner | null>(null);

/** Keep hidden controls mounted until another surface needs the same models.
 * Inactive adapters must not detach the active surface's ports or navigation scope.
 */
export function WorkspaceToolsPresentation({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const owner = useContext(PresentationContext);
  const [id] = useState(() => Symbol("workspace-tools-presentation"));
  const claim = owner?.claim;
  const release = owner?.release;
  const deactivate = owner?.deactivate;
  useLayoutEffect(() => {
    if (active) claim?.(id);
    else deactivate?.(id);
  }, [active, claim, deactivate, id]);
  useLayoutEffect(() => () => release?.(id), [release, id]);
  return !owner || owner.current === id ? children : null;
}

/** One model/journal authority shared by Settings and contextual workspace routes.
 * Keep this above the root PortalProvider so native sheets inherit the same owner.
 */
export function WorkspaceToolsModelsProvider({ children }: { children: ReactNode }) {
  // The latest active surface presents the shared models. Remember displaced
  // active claimants so dismissing an overlay restores the pane beneath it even
  // when its focus flag never changed. With no active claimant, retain the last
  // surface's DOM so a simple hide/resume keeps its input state.
  const [ownership, setOwnership] = useState<{
    current: symbol | null;
    active: readonly symbol[];
  }>({ current: null, active: [] });
  const claim = useCallback((id: symbol) => {
    setOwnership((previous) => {
      if (previous.current === id && previous.active.at(-1) === id) return previous;
      return { current: id, active: [...previous.active.filter((value) => value !== id), id] };
    });
  }, []);
  const deactivate = useCallback((id: symbol) => {
    setOwnership((previous) => {
      const active = previous.active.filter((value) => value !== id);
      if (active.length === previous.active.length) return previous;
      return {
        active,
        current: previous.current === id ? (active.at(-1) ?? id) : previous.current,
      };
    });
  }, []);
  const release = useCallback((id: symbol) => {
    setOwnership((previous) => {
      const active = previous.active.filter((value) => value !== id);
      const current = previous.current === id ? (active.at(-1) ?? null) : previous.current;
      return current === previous.current && active.length === previous.active.length
        ? previous
        : { active, current };
    });
  }, []);
  const current = ownership.current;
  const presentation = useMemo(
    () => ({ current, claim, deactivate, release }),
    [current, claim, deactivate, release],
  );
  return (
    <PresentationContext value={presentation}>
      <WorkspaceEnvironmentsHostModelsProvider>
        <WorkspaceBoardHostModelsProvider>{children}</WorkspaceBoardHostModelsProvider>
      </WorkspaceEnvironmentsHostModelsProvider>
    </PresentationContext>
  );
}
