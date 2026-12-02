import { useEffect, useRef, type RefObject } from "react";
import { useAppVisible } from "@/hooks/use-app-visible";
import { usePanelVisible } from "@/components/settings/panel-visibility";

export const LAN_STATUS_REFRESH_MS = 15_000;

/** A connected computer that cannot answer needs different advice from this computer's own host. */
export function lanUnavailableMessage(remote: boolean, code: string): string {
  return remote
    ? `LAN settings unavailable. That computer could not send its network settings. Reconnect and try again, or change them there. (${code})`
    : `LAN settings unavailable. ${code}`;
}

/** Automatic reads are serialized; manual refresh may supersede a stalled read. */
export function useLanStatusRefresh<T>(options: {
  read(): Promise<T | undefined>;
  apply(next: T): void;
  onError(): void;
  onRetire(): void;
  generation: RefObject<number>;
  paused: boolean;
}) {
  const visible = usePanelVisible();
  const foreground = useAppVisible();
  const { read, generation } = options;
  const latest = useRef(options);
  const resume = useRef<(() => void) | undefined>(undefined);
  latest.current = options;
  useEffect(() => {
    let retired = false;
    let needsInitialRead = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      if (retired) return;
      if (!latest.current.paused) {
        needsInitialRead = false;
        const current = generation.current;
        try {
          const next = await read();
          if (!retired && current === generation.current && !latest.current.paused && next)
            latest.current.apply(next);
        } catch {
          if (!retired && current === generation.current && !latest.current.paused)
            latest.current.onError();
        }
      }
      if (!retired) timer = setTimeout(() => void refresh(), LAN_STATUS_REFRESH_MS);
    }
    resume.current = () => {
      if (!retired && visible && foreground && needsInitialRead && !latest.current.paused) {
        if (timer !== undefined) clearTimeout(timer);
        void refresh();
      }
    };
    if (visible && foreground) void refresh();
    return () => {
      retired = true;
      if (timer !== undefined) clearTimeout(timer);
      latest.current.onRetire();
    };
  }, [read, generation, visible, foreground]);
  useEffect(() => {
    if (!options.paused) resume.current?.();
  }, [options.paused]);
}
