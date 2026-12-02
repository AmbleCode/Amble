import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { copyReaderText, type CopyDeps, type CopyOutcome } from "./copy";

const FEEDBACK_MS = 2000;

/**
 * Copy with truthful, self-clearing feedback. A newer copy, or unmounting, cancels the
 * older request's feedback, so a late result never reports for the wrong action.
 */
export function useCopyAction(deps?: CopyDeps & { feedbackMs?: number }, identity?: unknown) {
  const [feedback, setFeedback] = useState<{
    identity: unknown;
    outcome: CopyOutcome | null;
    pending: boolean;
  }>({ identity, outcome: null, pending: false });
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useLayoutEffect(() => {
    generation.current += 1;
    clearTimer();
    setFeedback((current) =>
      Object.is(current.identity, identity) ? current : { identity, outcome: null, pending: false },
    );
    return () => {
      generation.current += 1;
      clearTimer();
    };
  }, [identity, clearTimer]);

  const copy = useCallback(
    async (text: string): Promise<CopyOutcome | null> => {
      if (!Object.is(identityRef.current, identity)) return null;
      const request = ++generation.current;
      clearTimer();
      setFeedback({ identity, pending: true, outcome: null });
      const result = await copyReaderText(text, depsRef.current);
      if (request !== generation.current || !Object.is(identityRef.current, identity)) return null;
      setFeedback({ identity, pending: false, outcome: result });
      timer.current = setTimeout(() => {
        if (request === generation.current && Object.is(identityRef.current, identity))
          setFeedback({ identity, pending: false, outcome: null });
      }, depsRef.current?.feedbackMs ?? FEEDBACK_MS);
      return result;
    },
    [identity, clearTimer],
  );

  const current = Object.is(feedback.identity, identity);
  return { copy, outcome: current ? feedback.outcome : null, pending: current && feedback.pending };
}
