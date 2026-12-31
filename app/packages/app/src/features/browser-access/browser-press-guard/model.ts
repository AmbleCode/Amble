export type BrowserPressLevel = "ask" | "every" | "never";
export type BrowserPressKind = "spend" | "send" | "delete" | "script" | "press";

export interface BrowserPressAllowance {
  site: string;
  kind: BrowserPressKind;
  at: number;
}

export interface BrowserPressGuardSettings {
  level: BrowserPressLevel;
  /** Absent from a computer too old to skip the question in Bypass or Full Access. */
  askUnattended?: boolean;
  /** Absent from a computer too old to let an agent answer for its subagents. */
  parentAnswers?: boolean;
  always: BrowserPressAllowance[];
}

export type BrowserPressGuardChange =
  | { level: BrowserPressLevel }
  | { askUnattended: boolean }
  | { parentAnswers: boolean }
  | { forget: { site: string; kind: BrowserPressKind } };
