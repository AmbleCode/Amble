import type { KeyboardToolModifier } from "./types";

export interface KeyboardToolKey {
  key: string;
  code: string;
  label: string;
  name?: string;
}
export const MODIFIERS: readonly KeyboardToolModifier[] = ["Control", "Alt", "Shift", "Meta"];
export const MODIFIER_LABELS: Record<KeyboardToolModifier, string> = {
  Control: "Ctrl",
  Alt: "Alt",
  Shift: "Shift",
  Meta: "Meta",
};
export const MODIFIER_KEYS: Record<KeyboardToolModifier, KeyboardToolKey> = {
  Control: { key: "Control", code: "ControlLeft", label: "Ctrl" },
  Alt: { key: "Alt", code: "AltLeft", label: "Alt" },
  Shift: { key: "Shift", code: "ShiftLeft", label: "Shift" },
  Meta: { key: "Meta", code: "MetaLeft", label: "Meta" },
};
export const BASIC_KEYS: readonly KeyboardToolKey[] = [
  { key: "Escape", code: "Escape", label: "Esc", name: "Escape" },
  { key: "Tab", code: "Tab", label: "Tab" },
  { key: "Enter", code: "Enter", label: "Enter" },
  { key: "Backspace", code: "Backspace", label: "Backspace" },
  { key: "ArrowLeft", code: "ArrowLeft", label: "←", name: "Left arrow" },
  { key: "ArrowUp", code: "ArrowUp", label: "↑", name: "Up arrow" },
  { key: "ArrowDown", code: "ArrowDown", label: "↓", name: "Down arrow" },
  { key: "ArrowRight", code: "ArrowRight", label: "→", name: "Right arrow" },
  { key: "Home", code: "Home", label: "Home" },
  { key: "End", code: "End", label: "End" },
  { key: "Delete", code: "Delete", label: "Delete" },
];
export const FUNCTION_KEYS: readonly KeyboardToolKey[] = Array.from({ length: 12 }, (_, index) => {
  const key = `F${index + 1}`;
  return { key, code: key, label: key };
});
export const EDITING_KEYS = [
  { key: "a", code: "KeyA", label: "Select all" },
  { key: "c", code: "KeyC", label: "Copy" },
  { key: "x", code: "KeyX", label: "Cut" },
  { key: "v", code: "KeyV", label: "Paste host clipboard" },
  { key: "z", code: "KeyZ", label: "Undo" },
] as const;
