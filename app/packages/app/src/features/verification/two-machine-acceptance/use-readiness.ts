import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { resolveAppVersion } from "@/utils/app-version";
import {
  buildTwoMachinePreflight,
  generateTwoMachineReportId,
  type MachinePreflight,
  type TwoMachineReport,
} from "./model";
import { inspectMachine, machineReadGuard, type ReadinessSource } from "./readiness";
import { mergeReadinessReport } from "./presentation";

const source: ReadinessSource = {
  snapshot: (serverId) => getHostRuntimeStore().getSnapshot(serverId),
  serverInfo: (serverId) => useSessionStore.getState().sessions[serverId]?.serverInfo ?? undefined,
};
function matchesPair(report: TwoMachineReport | null, aId: string, bId: string): boolean {
  return report?.machines[0].hostId === aId && report.machines[1].hostId === bId;
}

export function useTwoMachineReadiness(aId: string, bId: string) {
  const [savedReport, setReport] = useState<TwoMachineReport | null>(null);
  const [inspected, setInspected] = useState<Partial<Record<"A" | "B", MachinePreflight>>>({});
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [stopped, setStopped] = useState(false);
  const activeRead = useRef<AbortController | null>(null);
  const run = useCallback(() => {
    activeRead.current?.abort();
    setReport((current) => (matchesPair(current, aId, bId) ? current : null));
    setInspected({});
    setMessage("");
    setStopped(false);
    if (!aId || !bId || aId === bId) {
      setRunning(false);
      return;
    }
    const controller = new AbortController();
    activeRead.current = controller;
    setRunning(true);
    const read = async (id: string, alias: "A" | "B") => {
      const guard = machineReadGuard(source, id);
      const machine = await inspectMachine(source, id, alias, controller.signal);
      if (!controller.signal.aborted) setInspected((current) => ({ ...current, [alias]: machine }));
      return { machine, guard };
    };
    void Promise.all([read(aId, "A"), read(bId, "B")]).then(
      (observations) => {
        if (controller.signal.aborted) return undefined;
        const freshReport = buildTwoMachinePreflight({
          reportId: generateTwoMachineReportId(),
          recordedAt: new Date().toISOString(),
          machines: observations.map(({ machine, guard }) =>
            guard(machine),
          ) as TwoMachineReport["machines"],
          controllerAppVersion: resolveAppVersion(),
        });
        setReport((previous) => mergeReadinessReport(previous, freshReport));
        setRunning(false);
        return undefined;
      },
      () => {
        if (controller.signal.aborted) return;
        controller.abort();
        setRunning(false);
        setMessage(
          "Could not complete the check. Reconnect both computers and check again. (READINESS_UNAVAILABLE)",
        );
      },
    );
  }, [aId, bId]);
  useEffect(() => {
    run();
    return () => {
      activeRead.current?.abort();
    };
  }, [run]);
  const stop = useCallback(() => {
    activeRead.current?.abort();
    setRunning(false);
    setStopped(true);
    setInspected({});
    setMessage("Check stopped. Pending read results were discarded.");
  }, []);
  const report = matchesPair(savedReport, aId, bId) ? savedReport : null;
  const reportId = report?.reportId;
  // This also rejects responses after selecting another pair and returning to this one.
  const updateReport = useCallback<Dispatch<SetStateAction<TwoMachineReport | null>>>(
    (update) => {
      setReport((current) => {
        if (!matchesPair(current, aId, bId) || current?.reportId !== reportId) return current;
        return typeof update === "function" ? update(current) : update;
      });
    },
    [aId, bId, reportId],
  );
  return { report, inspected, running, stopped, message, setMessage, run, stop, updateReport };
}
