import { normalizeStreamText } from "@getpaseo/protocol/remote-desktop";

export interface TextInputAdmission {
  hostId: string;
  sessionId: string | null;
  ready: boolean;
  control: boolean;
  textInput: boolean;
}

/** One explicit Type action waits for local editing to finish on the same live session. */
export function createCommittedTextAction() {
  let pending: (TextInputAdmission & { editCycle: number }) | null = null;
  return {
    begin(admission: TextInputAdmission, editCycle = 0): boolean {
      if (
        pending ||
        !admission.sessionId ||
        !admission.ready ||
        !admission.control ||
        !admission.textInput
      )
        return false;
      pending = { ...admission, editCycle };
      return true;
    },
    finish(
      raw: string,
      admission: TextInputAdmission,
      send: (text: string) => void,
      editCycle = 0,
    ): "queued" | "invalid" | "unavailable" {
      const original = pending;
      if (original && original.editCycle !== editCycle) return "unavailable";
      pending = null;
      if (
        !original ||
        original.hostId !== admission.hostId ||
        original.sessionId !== admission.sessionId ||
        !admission.ready ||
        !admission.control ||
        !admission.textInput
      )
        return "unavailable";
      const text = normalizeStreamText(raw);
      if (text === null) return "invalid";
      try {
        send(text);
        return "queued";
      } catch {
        return "unavailable";
      }
    },
    cancel() {
      pending = null;
    },
    get pending() {
      return pending !== null;
    },
  };
}
