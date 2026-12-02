export type IdePhase =
  | "checking"
  | "available"
  | "confirming"
  | "downloading"
  | "verifying"
  | "installed"
  | "starting"
  | "running"
  | "stopping"
  | "removing"
  | "unsupported"
  | "failed";

export interface IdeSnapshot {
  id: "vscodium";
  version: string;
  phase: IdePhase;
  installed: boolean;
  downloadedBytes: number;
  downloadBytes: number | null;
  code?: string;
}

export type IdeAction = "get" | "install" | "cancel" | "open" | "stop" | "remove";
export interface IdeRuntime {
  open(engineNode: string, folder: string, onExit: (error?: Error) => void): Promise<void>;
  stop(): Promise<void>;
}
