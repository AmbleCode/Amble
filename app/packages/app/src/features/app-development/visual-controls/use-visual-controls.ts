import { useCallback, useEffect, useMemo, useState } from "react";
import { buildChangeSet, type BuildChangeSetOptions } from "./change-set";
import type {
  PreviewStyleTransport,
  VisualChangeSet,
  VisualControlId,
  VisualControlState,
  VisualTarget,
  VisualTokenSource,
} from "./types";

export interface UseVisualControlsOptions {
  target: VisualTarget;
  tokens: VisualTokenSource;
  transport: PreviewStyleTransport;
  initialState?: VisualControlState;
  buildOptions?: BuildChangeSetOptions;
}

export interface VisualControlsController {
  state: VisualControlState;
  changeSet: VisualChangeSet;
  /** Set one bounded option, or pass null to clear the control. */
  setControl: (id: VisualControlId, optionId: string | null) => void;
  reset: () => void;
}

/**
 * Owns the selected options, computes the reviewable change set, and mirrors it
 * to the live preview transport. The transport only touches the preview; the
 * change set is the source of truth for anything the user applies.
 */
export function useVisualControls({
  target,
  tokens,
  transport,
  initialState,
  buildOptions,
}: UseVisualControlsOptions): VisualControlsController {
  const [state, setState] = useState<VisualControlState>(initialState ?? {});

  const changeSet = useMemo(
    () => buildChangeSet(target, state, tokens, buildOptions),
    [target, state, tokens, buildOptions],
  );

  const declarations = changeSet.declarations;

  useEffect(() => {
    transport.apply(target, declarations);
  }, [transport, target, declarations]);

  useEffect(() => {
    return () => {
      transport.clear(target);
    };
  }, [transport, target]);

  const setControl = useCallback((id: VisualControlId, optionId: string | null) => {
    setState((previous) => {
      const next = { ...previous };
      if (optionId === null) delete next[id];
      else next[id] = optionId;
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setState({});
  }, []);

  return { state, changeSet, setControl, reset };
}
