import { useCallback, useRef, useState } from "react";
import type { OwnerLanState } from "@getpaseo/protocol/owner-lan";
import type { EditingTextInputHandle } from "@/components/ui/text-input";

interface Draft {
  enabled: boolean;
  choice: string;
  port: string;
}
type State = Pick<OwnerLanState, "saved" | "effective" | "locked">;

/** Status reads merge clean fields; only an accepted Save replaces the whole draft. */
export function useLanSettingsDraft<T extends State>(defaultPort: string) {
  const [state, setState] = useState<T | null>(null);
  const [draft, setDraft] = useState<Draft>({ enabled: false, choice: "", port: defaultPort });
  const current = useRef(draft);
  const baseline = useRef(draft);
  const portInput = useRef<EditingTextInputHandle>(null);
  const update = useCallback((patch: Partial<Draft>) => {
    current.current = { ...current.current, ...patch };
    setDraft(current.current);
  }, []);
  const merge = useCallback(
    (next: T, preserve: boolean) => {
      const config =
        next.locked && next.effective ? { enabled: true, ...next.effective } : next.saved;
      const saved: Draft = {
        enabled: config.enabled,
        choice: config.enabled ? JSON.stringify([config.interfaceName, config.address]) : "",
        port: config.enabled ? String(config.port ?? defaultPort) : defaultPort,
      };
      const previous = baseline.current;
      const edited = current.current;
      const merged: Draft = {
        enabled: preserve && edited.enabled !== previous.enabled ? edited.enabled : saved.enabled,
        choice: preserve && edited.choice !== previous.choice ? edited.choice : saved.choice,
        port: preserve && edited.port !== previous.port ? edited.port : saved.port,
      };
      baseline.current = saved;
      setState(next);
      update(merged);
      if (merged.port !== edited.port) portInput.current?.replaceText(merged.port);
    },
    [defaultPort, update],
  );
  const apply = useCallback((next: T) => merge(next, false), [merge]);
  const applyStatus = useCallback((next: T) => merge(next, true), [merge]);
  const toggle = useCallback(() => update({ enabled: !current.current.enabled }), [update]);
  const setChoice = useCallback((choice: string) => update({ choice }), [update]);
  const setPort = useCallback((port: string) => update({ port }), [update]);
  return { state, ...draft, portInput, apply, applyStatus, toggle, setChoice, setPort };
}
