export type BrowserPressLevel = "ask" | "every" | "never";
export type BrowserPressKind = "spend" | "send" | "delete" | "script" | "press";

export interface BrowserPressAllowance {
  site: string;
  kind: BrowserPressKind;
  at: number;
}

export interface BrowserPressGuardSettings {
  level: BrowserPressLevel;
  always: BrowserPressAllowance[];
}

export type BrowserPressGuardChange =
  | { level: BrowserPressLevel }
  | { forget: { site: string; kind: BrowserPressKind } };
