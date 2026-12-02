import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EbookChapter, EbookModel } from "../model";
import type { LayoutDocument } from "./render";
import { requireLayoutActive } from "./activity";
export type LayoutState =
  | { status: "loading" }
  | { status: "ready"; document: LayoutDocument }
  | { status: "failed"; code: string; message: string };
const LOADING: LayoutState = { status: "loading" };
function failure(error: unknown): LayoutState {
  return {
    status: "failed",
    code: error instanceof Error && "code" in error ? String(error.code) : "EPUB_LAYOUT_FAILED",
    message:
      error instanceof Error && "code" in error
        ? error.message
        : "The book layout could not be prepared.",
  };
}
export function useChapterLayout(
  model: EbookModel,
  chapter: EbookChapter,
  enabled = true,
): { state: LayoutState; retry(): void } {
  const [attempt, setAttempt] = useState(0);
  const scope = useMemo(
    () => ({ model, chapter, attempt, enabled }),
    [model, chapter, attempt, enabled],
  );
  const latest = useRef(scope);
  latest.current = scope;
  const [answer, setAnswer] = useState<{ scope: typeof scope; state: LayoutState }>();
  useEffect(() => {
    const controller = new AbortController();
    if (!scope.enabled) return () => controller.abort();
    const activity = {
      signal: controller.signal,
      isActive: () => latest.current === scope && scope.enabled,
    };
    async function prepare() {
      try {
        const { layoutChapter } = await import("./render");
        requireLayoutActive(activity);
        const document = await layoutChapter(scope.model, scope.chapter, activity);
        requireLayoutActive(activity);
        setAnswer({ scope, state: { status: "ready", document } });
      } catch (error) {
        if (!controller.signal.aborted && latest.current === scope)
          setAnswer({ scope, state: failure(error) });
      }
    }
    void prepare();
    return () => controller.abort();
  }, [scope]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const same =
    answer?.scope.model === model &&
    answer.scope.chapter === chapter &&
    answer.scope.attempt === attempt;
  return { state: answer?.scope === scope || (!enabled && same) ? answer!.state : LOADING, retry };
}
