// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export type TerminalRendererSelection = "native-grid" | "update-host";

export function resolveTerminalRendererSelection(input: {
  /** Null while the host has not said, such as during a disconnect. */
  supportsTerminalInputModeReplay: boolean | null;
}): TerminalRendererSelection {
  return input.supportsTerminalInputModeReplay === false ? "update-host" : "native-grid";
}
