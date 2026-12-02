import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";

export type AddonManageState =
  | { kind: "idle" }
  | { kind: "busy"; action: "toggle" | "remove" }
  | { kind: "failed"; message: string };

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || "Amble could not change this add-on. Try again.";
}

/**
 * Turn an installed add-on on or off, or remove it, on the selected computer. This hook only
 * asks and reports; the host owns enablement and removal. Removal asks for confirmation first.
 */
export function useAddonManage({
  serverId,
  id,
  name,
  onChanged,
}: {
  serverId?: string;
  id: string;
  name: string;
  onChanged?: () => void;
}): {
  supported: boolean;
  state: AddonManageState;
  setEnabled(enabled: boolean): void;
  remove(): void;
} {
  const hostId = serverId?.trim() ?? "";
  const client = useHostRuntimeClient(hostId);
  const connected = useHostRuntimeIsConnected(hostId);
  const supported = Boolean(hostId) && connected && client !== null;
  const [state, setState] = useState<AddonManageState>({ kind: "idle" });
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setState({ kind: "idle" });
    return () => {
      generation.current += 1;
    };
  }, [hostId, id]);
  const notify = useRef(onChanged);
  notify.current = onChanged;
  const busy = state.kind === "busy";

  const run = useCallback((action: "toggle" | "remove", work: () => Promise<unknown>) => {
    const current = ++generation.current;
    setState({ kind: "busy", action });
    work().then(
      () => {
        if (current !== generation.current) return undefined;
        setState({ kind: "idle" });
        notify.current?.();
        return undefined;
      },
      (error: unknown) => {
        if (current === generation.current) {
          setState({ kind: "failed", message: failureMessage(error) });
        }
        return undefined;
      },
    );
  }, []);

  const setEnabled = useCallback(
    (enabled: boolean) => {
      if (!supported || !client || busy) return;
      run("toggle", () => (enabled ? client.enablePlugin(id) : client.disablePlugin(id)));
    },
    [busy, client, id, run, supported],
  );
  const remove = useCallback(() => {
    if (!supported || !client || busy) return;
    run("remove", async () => {
      const confirmed = await confirmDialog({
        title: `Remove ${name}?`,
        message:
          "Amble removes this add-on from this computer. You can install it again from the Marketplace.",
        confirmLabel: "Remove",
        destructive: true,
      });
      if (confirmed) await client.removePlugin(id);
    });
  }, [busy, client, id, name, run, supported]);
  return useMemo(
    () => ({ supported, state, setEnabled, remove }),
    [remove, setEnabled, state, supported],
  );
}
