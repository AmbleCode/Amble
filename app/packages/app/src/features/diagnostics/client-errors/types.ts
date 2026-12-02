export type ClientErrorSource = "render" | "plugin" | "global" | "connection";

export interface ClientErrorEntry {
  id: number;
  at: string;
  source: ClientErrorSource;
  code: string | null;
  message: string;
  stack: string | null;
  hostServerId: string | null;
}
