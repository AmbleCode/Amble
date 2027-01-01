export type BrowserPressLevel = "ask" | "every" | "never";
export type BrowserPressKind = "spend" | "send" | "delete" | "script" | "press";

export type BrowserPressCardChoice = "script" | "send" | "upload" | "delete" | "keys";
export type BrowserPressFieldMode = "scripts" | "ask" | "off";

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
  /** Absent, with the three below, from a computer too old to choose each kind of card. */
  unasked?: BrowserPressCardChoice[];
  password?: BrowserPressFieldMode;
  code?: BrowserPressFieldMode;
  payments?: "ask" | "off";
  always: BrowserPressAllowance[];
}

export type BrowserPressGuardChange =
  | { level: BrowserPressLevel }
  | { askUnattended: boolean }
  | { parentAnswers: boolean }
  | { card: BrowserPressCardChoice; ask: boolean }
  | { field: "password" | "code"; mode: BrowserPressFieldMode }
  | { payments: "ask" | "off" }
  | { askAll: boolean }
  | { forget: { site: string; kind: BrowserPressKind } };
