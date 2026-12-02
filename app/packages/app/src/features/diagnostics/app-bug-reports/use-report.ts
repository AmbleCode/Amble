import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { fromByteArray } from "base64-js";
import { openAppBugReport } from "./model";
import type { ReportCapture, ReportDevice, ReportPorts, ReportText } from "./types";

export function useAppBugReport(
  title: string,
  source: ReportCapture,
  device: ReportDevice,
  ports: ReportPorts,
  previousText?: ReportText,
) {
  const [model] = useState(() => openAppBugReport(title, source, device, ports, previousText));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  useEffect(() => {
    model.activate();
    void model.capture();
    return () => model.dispose();
  }, [model]);
  const imageUri = useMemo(
    () => (state.image ? `data:image/jpeg;base64,${fromByteArray(state.image)}` : undefined),
    [state.image],
  );
  return { model, state, imageUri };
}
