import { PreviewReportContextSchema } from "@getpaseo/protocol/preview-report-context";
import { buildAppBugReportArchive, formatAppBugReport } from "./archive";
import type {
  AppBugReport,
  ReportCapture,
  ReportDevice,
  ReportPorts,
  ReportState,
  ReportText,
} from "./types";

export const MAX_REPORT_TEXT = 4000;
export const MAX_REPORT_IMAGE = 1024 * 1024;

function checkedImage(bytes: Uint8Array): Uint8Array {
  if (
    bytes.length < 4 ||
    bytes.length > MAX_REPORT_IMAGE ||
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes[bytes.length - 2] !== 255 ||
    bytes[bytes.length - 1] !== 217
  )
    throw new Error("REPORT_IMAGE_INVALID");
  return Uint8Array.from(bytes);
}
function deviceFacts(device: ReportDevice): ReportDevice {
  const width = device.viewport.width;
  const height = device.viewport.height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 16384 ||
    height > 16384
  )
    throw new Error("REPORT_VIEWPORT_INVALID");
  return {
    platform: device.platform.slice(0, 40),
    ...(device.clientVersion ? { clientVersion: device.clientVersion.slice(0, 40) } : {}),
    viewport: { width, height },
    ...(device.clientWindow &&
    Number.isFinite(device.clientWindow.width) &&
    Number.isFinite(device.clientWindow.height) &&
    device.clientWindow.width >= 1 &&
    device.clientWindow.width <= 16384 &&
    device.clientWindow.height >= 1 &&
    device.clientWindow.height <= 16384
      ? {
          clientWindow: {
            width: Math.round(device.clientWindow.width),
            height: Math.round(device.clientWindow.height),
          },
        }
      : {}),
  };
}

/** One sheet, one existing rendered session. No persistence, account or host store. */
export function openAppBugReport(
  title: string,
  source: ReportCapture,
  device: ReportDevice,
  ports: ReportPorts,
  previousText?: ReportText,
) {
  const app = title.slice(0, 160);
  const facts = deviceFacts(device);
  let state: ReportState = {
    phase: "idle",
    steps: "",
    expected: "",
    actual: "",
    includeImage: true,
    includeDevice: true,
    pending: false,
    textRevision: 0,
    ...(previousText && (previousText.steps || previousText.expected || previousText.actual)
      ? {
          previousText: {
            steps: previousText.steps.slice(0, MAX_REPORT_TEXT),
            expected: previousText.expected.slice(0, MAX_REPORT_TEXT),
            actual: previousText.actual.slice(0, MAX_REPORT_TEXT),
          },
        }
      : {}),
  };
  const listeners = new Set<() => void>();
  let generation = 0;
  let disposed = false;
  const active = (current: number) => !disposed && generation === current && source.isActive();
  const publish = (patch: Partial<ReportState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  return {
    metadata: { app, device: facts },
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    activate() {
      disposed = false;
      generation++;
      publish({ pending: false, phase: "idle" });
    },
    dispose() {
      disposed = true;
      generation++;
      listeners.clear();
    },
    setText(field: keyof ReportText, text: string) {
      if (!disposed && !state.pending) {
        publish({ [field]: text.slice(0, MAX_REPORT_TEXT), result: undefined });
        ports.onTextChange?.({
          steps: state.steps,
          expected: state.expected,
          actual: state.actual,
        });
      }
    },
    restorePrevious() {
      if (
        disposed ||
        state.pending ||
        !state.previousText ||
        state.steps ||
        state.expected ||
        state.actual
      )
        return;
      const text = state.previousText;
      publish({
        ...text,
        previousText: undefined,
        textRevision: state.textRevision + 1,
        result: undefined,
      });
      ports.onTextChange?.(text);
    },
    select(field: "includeImage" | "includeDevice", selected: boolean) {
      if (!disposed && !state.pending) publish({ [field]: selected, result: undefined });
    },
    async capture() {
      if (disposed || state.pending || state.phase === "capturing") return;
      const current = ++generation;
      publish({
        phase: "capturing",
        image: undefined,
        context: undefined,
        error: undefined,
        result: undefined,
      });
      try {
        const before = PreviewReportContextSchema.safeParse(await source.context());
        if (!active(current)) return;
        if (!before.success) {
          publish({ phase: "idle", error: "unsupported" });
          return;
        }
        const image = checkedImage(await source.frame());
        if (!active(current)) return;
        const after = PreviewReportContextSchema.parse(await source.context());
        if (!active(current)) return;
        if (before.data.previewSession !== after.previewSession) {
          publish({ phase: "idle", error: "changed" });
          return;
        }
        publish({ phase: "ready", image, context: after });
      } catch {
        if (active(current)) publish({ phase: "idle", error: "capture" });
      }
    },
    async export(kind: "copy" | "zip") {
      if (disposed || state.phase !== "ready" || state.pending || !state.context) return;
      const current = generation;
      const snapshot = state;
      publish({ pending: true, error: undefined, result: undefined });
      try {
        const latest = PreviewReportContextSchema.parse(await source.context());
        if (!active(current)) return;
        if (latest.previewSession !== snapshot.context!.previewSession) {
          publish({ phase: "idle", image: undefined, context: undefined, error: "changed" });
          return;
        }
        const report: AppBugReport = {
          format: "amble-app-bug-report",
          version: 1,
          app,
          context: snapshot.context!,
          steps: snapshot.steps,
          expected: snapshot.expected,
          actual: snapshot.actual,
          ...(snapshot.includeDevice ? { device: facts } : {}),
          ...(snapshot.includeImage && snapshot.image
            ? { screenshot: { file: "app.jpg", byteLength: snapshot.image.length } as const }
            : {}),
        };
        const isActive = () => active(current);
        if (kind === "copy") await ports.copyText(formatAppBugReport(report), isActive);
        else {
          const bytes = buildAppBugReportArchive(report, snapshot.image);
          if (isActive())
            await ports.saveArchive(
              bytes,
              `amble-app-report-${snapshot.context!.previewSession}.zip`,
              isActive,
            );
        }
        if (isActive()) publish({ result: kind === "copy" ? "copied" : "exported" });
      } catch {
        if (active(current)) publish({ error: "export" });
      } finally {
        if (active(current)) publish({ pending: false });
      }
    },
  };
}
export type AppBugReportModel = ReturnType<typeof openAppBugReport>;
