import { CliToolCommandSchema } from "@getpaseo/protocol/connected-cli-agents";

export interface CliToolDraft {
  name: string;
  command: string;
}
interface FormState extends CliToolDraft {
  pending: boolean;
  nameError: boolean;
  commandError: boolean;
  saveError: boolean;
}

export function openCliToolForm(
  initial: CliToolDraft,
  save: (draft: CliToolDraft) => Promise<void>,
) {
  let state: FormState = {
    ...initial,
    pending: false,
    nameError: false,
    commandError: false,
    saveError: false,
  };
  let closed = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<FormState>) => {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setName: (name: string) => {
      if (!state.pending) publish({ name, nameError: false, saveError: false });
    },
    setCommand: (command: string) => {
      if (!state.pending) publish({ command, commandError: false, saveError: false });
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
    activate: () => {
      closed = false;
    },
    async submit(): Promise<boolean> {
      if (closed || state.pending) return false;
      const name = state.name.trim();
      const command = CliToolCommandSchema.safeParse(state.command);
      const nameError = !name || name.length > 80;
      publish({ nameError, commandError: !command.success, saveError: false });
      if (nameError || !command.success) return false;
      publish({ pending: true });
      try {
        await save({ name, command: command.data });
        return !closed;
      } catch {
        publish({ saveError: true });
        return false;
      } finally {
        publish({ pending: false });
      }
    },
  };
}
