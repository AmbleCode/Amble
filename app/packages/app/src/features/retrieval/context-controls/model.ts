export interface ContextControlInput {
  connected: boolean;
  writable: boolean;
  status?: string;
  archived: boolean;
  pendingPermission: boolean;
  commands: readonly { name: string; kind?: string }[];
}

/** Capability evidence comes from the current session's existing command cache. */
export function contextControlAvailability(input: ContextControlInput) {
  const blocked = contextBlocker(input);
  const nativeCompact = input.commands.some(
    (command) =>
      command.kind === "command" && (command.name === "compact" || command.name === "/compact"),
  );
  return {
    compact: blocked ?? compactBlocker(input, nativeCompact),
  };
}

function contextBlocker(input: ContextControlInput) {
  if (!input.writable) return "readOnly";
  if (!input.connected) return "offline";
  if (input.archived || !input.status || input.status === "closed") return "inactive";
  return null;
}
function compactBlocker(input: ContextControlInput, nativeCompact: boolean) {
  if (input.status !== "idle" || input.pendingPermission) return "busy";
  if (!nativeCompact) return "compactUnavailable";
  return null;
}
