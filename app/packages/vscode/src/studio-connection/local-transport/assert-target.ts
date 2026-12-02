import { bridgeError } from "../wire";
/** Validate the immutable selected home and exact IPC listen/socket before any proof or factory. */
export function assertLocalStudioTarget(
  selected: Readonly<{ home: string; listen: string; socketPath: string }>,
): void {
  if (
    !selected ||
    typeof selected.home !== "string" ||
    !selected.home.trim() ||
    typeof selected.listen !== "string" ||
    typeof selected.socketPath !== "string" ||
    !selected.socketPath.trim()
  )
    throw bridgeError("AMBLE_STUDIO_INVALID_TARGET");
  let target: string | null = null;
  if (selected.listen.startsWith("unix://") || selected.listen.startsWith("pipe://"))
    target = selected.listen.slice(7);
  else if (selected.listen.startsWith("\\\\.\\pipe\\")) target = selected.listen;
  if (!target || target !== selected.socketPath) throw bridgeError("AMBLE_STUDIO_INVALID_TARGET");
}
