import type { PreviewReportContext } from "@getpaseo/protocol/preview-report-context";

export interface ReportDevice {
  platform: string;
  clientVersion?: string;
  viewport: { width: number; height: number };
  clientWindow?: { width: number; height: number };
}
export interface ReportText {
  steps: string;
  expected: string;
  actual: string;
}
export interface AppBugReport extends ReportText {
  format: "amble-app-bug-report";
  version: 1;
  app: string;
  context: PreviewReportContext;
  device?: ReportDevice;
  screenshot?: { file: "app.jpg"; byteLength: number };
}
export interface ReportCapture {
  context(): Promise<unknown>;
  frame(): Promise<Uint8Array>;
  isActive(): boolean;
}
export interface ReportPorts {
  onTextChange?(text: ReportText): void;
  copyText(text: string, isActive: () => boolean): Promise<void>;
  saveArchive(bytes: Uint8Array, name: string, isActive: () => boolean): Promise<void>;
}
export interface ReportState extends ReportText {
  previousText?: ReportText;
  textRevision: number;
  phase: "idle" | "capturing" | "ready";
  context?: PreviewReportContext;
  image?: Uint8Array;
  includeImage: boolean;
  includeDevice: boolean;
  pending: boolean;
  error?: "unsupported" | "changed" | "capture" | "export";
  result?: "copied" | "exported";
}
