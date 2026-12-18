import { useRpc } from "@amble/plugin/client";
import { useEffect, useMemo, useRef } from "react";
import {
  claimVideoAnalysis,
  completeVideoAnalysis,
  failVideoAnalysis,
  heartbeatVideoAnalysis,
  readCaptionAsset,
} from "../../shared/actions";
import type { AnalysisKind } from "../../shared/analysis";
import type { BrowserWindow } from "../dom";
import { randomId } from "../format";
import type { AssetUrls } from "../media";
import type { EditorStore } from "../state";
import { createDetector } from "./detect";
import { createAnalysisWorker, type AnalysisWorker } from "./worker";

const POLL_MS = 2_000;

const NAMES: Record<AnalysisKind, string> = {
  captions: "captions",
  silence: "silences",
  beats: "beats",
};

/**
 * Runs detection jobs started from workspace chat while this panel is open. Asking for work
 * while visible is also how the host knows a panel can run them. A job already running
 * carries on if the panel is hidden, and is reported as interrupted if the panel closes.
 */
export function useAnalysisRunner(input: {
  browser: BrowserWindow | null;
  assetUrls: AssetUrls | null;
  visible: boolean;
  /** Pinned to the shown video project; null until the first snapshot. */
  scope: { projectId: string; workspaceId: string; videoProjectId?: string } | null;
  store: EditorStore;
}): void {
  const { browser, assetUrls, visible, scope, store } = input;
  const claim = useRpc(claimVideoAnalysis);
  const heartbeat = useRpc(heartbeatVideoAnalysis);
  const complete = useRpc(completeVideoAnalysis);
  const fail = useRpc(failVideoAnalysis);
  const read = useRpc(readCaptionAsset);
  const rendererId = useMemo(() => randomId(), []);
  const calls = useRef({ claim, heartbeat, complete, fail, read });
  calls.current = { claim, heartbeat, complete, fail, read };
  const worker = useRef<AnalysisWorker | null>(null);

  useEffect(() => {
    if (!browser || !assetUrls || !scope) return;
    const created = createAnalysisWorker({
      rendererId,
      calls: {
        claim: (request) => calls.current.claim({ ...scope, ...request }),
        heartbeat: (request) => calls.current.heartbeat({ ...scope, ...request }),
        complete: (request) => calls.current.complete({ ...scope, ...request }),
        fail: (request) => calls.current.fail({ ...scope, ...request }),
      },
      detect: createDetector({
        source: { browser, resolve: (asset) => assetUrls.resolve(asset) },
        readCaption: (request) => calls.current.read({ ...scope, ...request }),
      }),
      announce: (kind, outcome) =>
        store.set({
          notice:
            outcome === "started"
              ? `Finding ${NAMES[kind]} for the workspace agent...`
              : outcome === "completed"
                ? `Finished finding ${NAMES[kind]} for the workspace agent.`
                : `Could not find ${NAMES[kind]} for the workspace agent.`,
        }),
    });
    worker.current = created;
    return () => {
      worker.current = null;
      created.dispose();
    };
  }, [assetUrls, browser, rendererId, scope, store]);

  useEffect(() => {
    if (!visible) return;
    void worker.current?.tick();
    const timer = setInterval(() => void worker.current?.tick(), POLL_MS);
    return () => clearInterval(timer);
  }, [visible]);
}
